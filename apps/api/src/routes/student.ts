// 學生端：只能讀自己的課表與分班結果、提出／撤回調整時段申請
import { Router } from 'express'
import { SLOT_CODES, studentRequestSchema, TERM, type StudentHome } from '@sched/shared'
import { exec, pool, q } from '../db/pool'
import { audit } from '../lib/audit'
import { badRequest, conflict, forbidden, notFound } from '../lib/errors'
import { localNow } from '../lib/time'
import { requireRole } from '../middleware/auth'
import { body } from '../middleware/validate'
import { loadCourses, loadRooms, loadTeachers, toStudent } from '../services/repo'
import { loadNotices, markRead } from '../services/notices'
import { loadStudentRequests } from '../services/requests'

export const studentRouter = Router()
studentRouter.use(requireRole('student'))

const myId = (req: Parameters<Parameters<typeof studentRouter.get>[1]>[0]) => {
  const id = req.user!.studentId
  if (!id) throw forbidden('這個帳號沒有對應的學生資料')
  return id
}

async function home(sbx: string, id: string): Promise<StudentHome> {
  const [row] = await q(pool, 'SELECT * FROM students WHERE sandbox_id = ? AND id = ?', [sbx, id])
  if (!row) throw notFound('找不到你的學生資料，請聯絡教務單位')
  const s = toStudent(row)
  const [courses, teachers, rooms, requests, notices] = await Promise.all([
    loadCourses(pool, sbx),
    loadTeachers(pool, sbx),
    loadRooms(pool, sbx),
    loadStudentRequests(pool, sbx, id),
    loadNotices(pool, sbx, 'student', id),
  ])
  const tName = new Map(teachers.map((t) => [t.id, t.name]))
  const rName = new Map(rooms.map((r) => [r.id, r.name]))
  return {
    student: {
      id: s.id,
      zh: s.zh,
      en: s.en,
      nat: s.nat,
      special: s.special,
      level: s.level,
      type: s.type,
      code: s.code,
      forced: s.forced,
    },
    term: TERM,
    // 只回傳自己有修的課；草稿（尚未發布）的課不給學生看
    courses: courses
      .filter((c) => c.status === '正常' && c.students.includes(id))
      .sort((a, b) => a.day - b.day || a.start - b.start)
      .map((c) => ({
        id: c.id,
        code: c.code,
        name: c.name,
        type: c.type,
        level: c.level,
        day: c.day,
        start: c.start,
        dur: c.dur,
        room: c.room,
        roomName: rName.get(c.room) ?? c.room,
        teacher: tName.get(c.teacher) ?? '',
      })),
    requests,
    notices,
  }
}

studentRouter.get('/', async (req, res) => {
  res.json(await home(req.sandbox!.id, myId(req)))
})

/** 打開學生端後把通知標為已讀 */
studentRouter.post('/notices/read', async (req, res) => {
  const sbx = req.sandbox!.id
  const id = myId(req)
  await markRead(pool, sbx, 'student', id)
  res.json(await home(sbx, id))
})

studentRouter.post('/requests', async (req, res) => {
  const v = body(req, studentRequestSchema)
  const sbx = req.sandbox!.id
  const id = myId(req)
  const [s] = await q(pool, 'SELECT pref_code FROM students WHERE sandbox_id = ? AND id = ?', [sbx, id])
  if (!s) throw notFound('找不到你的學生資料，請聯絡教務單位')
  if (s.pref_code === v.want) throw badRequest('這就是你目前的時段，請選擇其他時段')
  const [{ n }] = await q<{ n: number }>(
    pool,
    "SELECT COUNT(*) AS n FROM student_requests WHERE sandbox_id = ? AND student_id = ? AND status = '待審核'",
    [sbx, id],
  )
  if (n > 0) throw conflict('你已經有一筆待審核的申請，請等承辦人員回覆，或先撤回原本的申請')
  await exec(
    pool,
    'INSERT INTO student_requests (sandbox_id, student_id, from_code, want_code, reason, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [sbx, id, s.pref_code, v.want, v.reason, '待審核', localNow()],
  )
  await audit(req, '申請', `學生 ${id} 申請調整時段 → ${SLOT_CODES[v.want]}`)
  res.status(201).json(await home(sbx, id))
})

studentRouter.delete('/requests/:rid', async (req, res) => {
  const rid = Number(req.params.rid)
  if (!Number.isInteger(rid) || rid <= 0) throw badRequest('申請編號不正確')
  const sbx = req.sandbox!.id
  const id = myId(req)
  const r = await exec(
    pool,
    "DELETE FROM student_requests WHERE sandbox_id = ? AND id = ? AND student_id = ? AND status = '待審核'",
    [sbx, rid, id],
  )
  if (!r.affectedRows) throw notFound('找不到可以撤回的申請（可能已經審核完成）')
  await audit(req, '申請', `學生 ${id} 撤回調整時段申請`)
  res.json(await home(sbx, id))
})
