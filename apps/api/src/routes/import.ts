// Excel 批次匯入：學生、教師、教室、測驗成績（檔案在前端解析、檢查格式，這裡再驗證一次並寫入）
import { Router } from 'express'
import { importSchemas, scoreLevel, type ImportKind } from '@sched/shared'
import { exec, pool, q, tx, type Db } from '../db/pool'
import { audit } from '../lib/audit'
import { conflict, notFound } from '../lib/errors'
import { requireRole } from '../middleware/auth'
import { body } from '../middleware/validate'
import { loadRooms, loadStudents, loadTeachers, pickTerm } from '../services/repo'
import { insertStudent } from '../services/students'

export const importRouter = Router()
importRouter.use(requireRole('admin'))

const LABEL: Record<ImportKind, string> = {
  students: '學生基本資料',
  teachers: '教師基本資料',
  rooms: '教室基本資料',
  scores: '學生測驗成績',
}

/** 編號已存在就整批不匯入，避免只匯進一半 */
async function assertNew(db: Db, table: 'students' | 'teachers' | 'rooms', sbx: string, ids: string[]) {
  if (new Set(ids).size !== ids.length) throw conflict('檔案裡有重複的編號')
  if (!ids.length) return
  const rows = await q<{ id: string }>(db, `SELECT id FROM ${table} WHERE sandbox_id = ? AND id IN (?)`, [sbx, ids])
  if (rows.length)
    throw conflict(
      `編號已存在：${rows
        .slice(0, 5)
        .map((r) => r.id)
        .join('、')}`,
    )
}

importRouter.post('/:kind', async (req, res) => {
  const kind = req.params.kind as ImportKind
  if (!Object.hasOwn(importSchemas, kind)) throw notFound('沒有這種匯入類型')
  const sbx = req.sandbox!.id
  const term = await pickTerm(pool, sbx, req.query.term)
  let count = 0
  await tx(async (conn) => {
    if (kind === 'students') {
      const { rows } = body(req, importSchemas.students)
      await assertNew(
        conn,
        'students',
        sbx,
        rows.flatMap((r) => r.id ?? []),
      )
      for (const r of rows) await insertStudent(conn, sbx, term, r)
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
      `${LABEL[kind]} ${count} 筆${kind === 'students' || kind === 'scores' ? `・${term.id}` : ''}`,
      conn,
    )
  })
  const [students, teachers, rooms] = await Promise.all([
    loadStudents(pool, sbx, term.id),
    loadTeachers(pool, sbx),
    loadRooms(pool, sbx),
  ])
  res.status(201).json({ count, students, teachers, rooms })
})
