import { Router } from 'express'
import type { Bootstrap } from '@sched/shared'
import { pool } from '../db/pool'
import { loadCourses, loadRooms, loadSettings, loadStudents, loadTeachers } from '../services/repo'
import { loadNotices, markRead } from '../services/notices'
import { loadRequests } from '../services/requests'
import { sandboxExpiresAt } from '../services/sandbox'

export const bootstrapRouter = Router()

/** 登入後一次取回畫面需要的全部資料；衍生數值（衝突、時數…）由前端用共用規則計算 */
bootstrapRouter.get('/bootstrap', async (req, res) => {
  const sbx = req.sandbox!.id
  const [courses, teachers, students, rooms, settings, requests] = await Promise.all([
    loadCourses(pool, sbx),
    loadTeachers(pool, sbx),
    loadStudents(pool, sbx),
    loadRooms(pool, sbx),
    loadSettings(pool, sbx),
    req.user!.role === 'admin' ? loadRequests(pool, sbx) : Promise.resolve([]),
  ])
  const notices = req.user!.teacherId ? await loadNotices(pool, sbx, 'teacher', req.user!.teacherId) : []
  const { username, name, role, teacherId, mustChangePassword } = req.user!
  const data: Bootstrap = {
    me: { username, name, role, teacherId, mustChangePassword },
    courses,
    teachers,
    students,
    rooms,
    settings,
    requests,
    notices,
    sandbox: { id: sbx.slice(0, 6), expiresAt: sandboxExpiresAt(req.sandbox!.lastSeenAt) },
  }
  res.json(data)
})

/** 老師打開通知後標為已讀 */
bootstrapRouter.post('/notices/read', async (req, res) => {
  const sbx = req.sandbox!.id
  if (req.user!.teacherId) await markRead(pool, sbx, 'teacher', req.user!.teacherId)
  res.json({ notices: req.user!.teacherId ? await loadNotices(pool, sbx, 'teacher', req.user!.teacherId) : [] })
})
