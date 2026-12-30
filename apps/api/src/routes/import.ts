// Excel 批次匯入：學生、教師、教室、測驗成績（檔案在前端解析、檢查格式，這裡再驗證一次並寫入）
import { Router } from 'express'
import { courseTime, DEFAULT_REPEAT, importSchemas, scoreLevel, subjectKind, type ImportKind } from '@sched/shared'
import { exec, pool, q, tx, type Db } from '../db/pool'
import { audit } from '../lib/audit'
import { conflict, notFound } from '../lib/errors'
import { sandboxNow } from '../lib/time'
import { requireRole } from '../middleware/auth'
import { body } from '../middleware/validate'
import { insertCourses } from '../services/courses'
import { assertRefs } from '../services/refs'
import {
  loadCourses,
  loadRooms,
  loadSettings,
  loadStudents,
  loadSubjects,
  loadTeachers,
  pickOpenTerm,
} from '../services/repo'
import { insertStudent } from '../services/students'
import { addMissing } from '../services/subjects'

export const importRouter = Router()
importRouter.use(requireRole('admin'))

const LABEL: Record<ImportKind, string> = {
  students: '學生基本資料',
  teachers: '教師基本資料',
  rooms: '教室基本資料',
  scores: '學生測驗成績',
  courses: '開課總表',
  renew: '續讀調查結果',
  slots: '學生時段意願',
}

/** 編號已存在就整批不匯入，避免只匯進一半 */
async function assertNew(db: Db, table: 'students' | 'teachers' | 'rooms', sbx: string, ids: string[], hint = '') {
  if (new Set(ids).size !== ids.length) throw conflict('檔案裡有重複的編號')
  if (!ids.length) return
  const rows = await q<{ id: string }>(db, `SELECT id FROM ${table} WHERE sandbox_id = ? AND id IN (?)`, [sbx, ids])
  if (rows.length)
    throw conflict(
      `編號已存在：${rows
        .slice(0, 5)
        .map((r) => r.id)
        .join('、')}${hint}`,
    )
}

importRouter.post('/:kind', async (req, res) => {
  const kind = req.params.kind as ImportKind
  if (!Object.hasOwn(importSchemas, kind)) throw notFound('沒有這種匯入類型')
  const sbx = req.sandbox!.id
  const term = await pickOpenTerm(pool, req.sandbox!, req.query.term)
  let count = 0
  let detail = ''
  await tx(async (conn) => {
    if (kind === 'students') {
      const { rows } = body(req, importSchemas.students)
      await assertNew(
        conn,
        'students',
        sbx,
        rows.flatMap((r) => r.id ?? []),
        '。舊生請改用「續讀調查結果」匯入',
      )
      for (const r of rows) await insertStudent(conn, req.sandbox!, term, r)
      count = rows.length
    } else if (kind === 'teachers') {
      const { rows } = body(req, importSchemas.teachers)
      await assertNew(
        conn,
        'teachers',
        sbx,
        rows.map((r) => r.id),
      )
      await exec(
        conn,
        `INSERT INTO teachers (sandbox_id, id, name, title, type, base_hours, max_hours, levels, wishes, others, history) VALUES ?`,
        [
          rows.map((r) => [
            sbx,
            r.id,
            r.name,
            r.type + '講師',
            r.type,
            r.base,
            r.base * 2,
            JSON.stringify(r.lv),
            null,
            '[]',
            '[]',
          ]),
        ],
      )
      count = rows.length
    } else if (kind === 'rooms') {
      const { rows } = body(req, importSchemas.rooms)
      await assertNew(
        conn,
        'rooms',
        sbx,
        rows.map((r) => r.id),
      )
      await exec(conn, 'INSERT INTO rooms (sandbox_id, id, name, cap, bld, equipment, open_hours, status) VALUES ?', [
        rows.map((r) => [sbx, r.id, r.name, r.cap, r.bld, '["投影機","白板"]', '週一至週五 08:00–18:00', '正常']),
      ])
      count = rows.length
    } else if (kind === 'renew') {
      // 舊生：用學號對到這一季的報名資料，只更新續讀意願和時段志願序，其他資料不動
      const { rows } = body(req, importSchemas.renew)
      if (rows.some((r, i) => rows.findIndex((x) => x.id === r.id) !== i)) throw conflict('檔案裡有重複的學號')
      const here = new Set((await loadStudents(conn, sbx, term.id)).map((s) => s.id))
      const miss = rows.find((r) => !here.has(r.id))
      if (miss) throw notFound(`${term.id}查無學號 ${miss.id}`)
      // 內容一樣的學生一次更新，不用一位一位寫
      const groups = new Map<string, string[]>()
      for (const r of rows) {
        const key = JSON.stringify([r.renew, r.renew === '不續讀' ? [] : r.prefs])
        groups.set(key, [...(groups.get(key) ?? []), r.id])
      }
      for (const [key, ids] of groups) {
        const [renew, prefs] = JSON.parse(key) as [string, string[]]
        await exec(
          conn,
          'UPDATE enrollments SET renew = ?, prefs = ? WHERE sandbox_id = ? AND term_id = ? AND student_id IN (?)',
          [renew, prefs.length ? JSON.stringify(prefs) : null, sbx, term.id, ids],
        )
      }
      count = rows.length
      const n = (k: string) => rows.filter((r) => r.renew === k).length
      detail = `：確定續讀 ${n('確定續讀')}、不續讀 ${n('不續讀')}、未回覆 ${n('未回覆')}`
    } else if (kind === 'slots') {
      // 新生、舊生都可以：用學號對到這一季的報名資料，只更新想上的時段
      const { rows } = body(req, importSchemas.slots)
      if (rows.some((r, i) => rows.findIndex((x) => x.id === r.id) !== i)) throw conflict('檔案裡有重複的學號')
      const here = new Set((await loadStudents(conn, sbx, term.id)).map((s) => s.id))
      const miss = rows.find((r) => !here.has(r.id))
      if (miss) throw notFound(`${term.id}查無學號 ${miss.id}`)
      for (const code of new Set(rows.map((r) => r.code)))
        await exec(
          conn,
          'UPDATE enrollments SET slot_code = ? WHERE sandbox_id = ? AND term_id = ? AND student_id IN (?)',
          [code, sbx, term.id, rows.filter((r) => r.code === code).map((r) => r.id)],
        )
      const at = { ...(await loadSettings(conn, sbx)).slotsAt, [term.id]: sandboxNow(req.sandbox!).slice(0, 16) }
      await exec(
        conn,
        'INSERT INTO settings (sandbox_id, k, v) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)',
        [sbx, 'slotsAt', JSON.stringify(at)],
      )
      count = rows.length
    } else if (kind === 'courses') {
      // 清單沒有的課程名稱先加進去；有上課時間的列建立成草稿，排好學生再發布
      const { rows } = body(req, importSchemas.courses)
      const plans = rows.flatMap((r) => (r.plan ? [{ ...r.plan, name: r.name, type: r.type }] : []))
      await assertRefs(conn, sbx, {
        teachers: plans.flatMap((p) => p.teacher ?? []),
        rooms: plans.map((p) => p.room),
      })
      const added = await addMissing(
        conn,
        sbx,
        rows.map((r) => ({ kind: subjectKind(r.type, term.program), name: r.name })),
      )
      await insertCourses(
        conn,
        sbx,
        plans.map((p) => ({
          ...p,
          teacher: p.teacher ?? '',
          term: term.id,
          students: [],
          repeat: DEFAULT_REPEAT,
          status: '草稿' as const,
        })),
      )
      count = rows.length
      detail = `：建立 ${plans.length} 門課程、新增 ${added.length} 個課程名稱`
      if (plans[0]) detail += `（${plans[0].name} ${courseTime(plans[0])}${plans.length > 1 ? '等' : ''}）`
    } else {
      const { rows } = body(req, importSchemas.scores)
      for (const r of rows) {
        // 依綜合成績換算系統建議級數；已經判定過的不會被改掉
        const u = await exec(
          conn,
          `UPDATE enrollments SET tests = ?, suggested = ?, judge = IF(judge = '尚未判定', '待判定', judge)
           WHERE sandbox_id = ? AND term_id = ? AND student_id = ?`,
          [JSON.stringify({ listen: r.listen, read: r.read, total: r.total }), scoreLevel(r.total), sbx, term.id, r.id],
        )
        if (!u.affectedRows) throw notFound(`${term.id}查無學號 ${r.id}`)
      }
      count = rows.length
    }
    await audit(
      req,
      '匯入',
      `${LABEL[kind]} ${count} 筆${['students', 'scores', 'courses', 'renew', 'slots'].includes(kind) ? `・${term.id}` : ''}${detail}`,
      conn,
    )
  })
  const [students, teachers, rooms, courses, subjects, settings] = await Promise.all([
    loadStudents(pool, sbx, term.id),
    loadTeachers(pool, sbx),
    loadRooms(pool, sbx),
    loadCourses(pool, sbx),
    loadSubjects(pool, sbx),
    loadSettings(pool, sbx),
  ])
  res.status(201).json({ count, students, teachers, rooms, courses, subjects, settings })
})
