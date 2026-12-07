import { Router } from 'express'
import type { Bootstrap } from '@sched/shared'
import { pool } from '../db/pool'
import { loadCourses, loadRooms, loadSettings, loadStudents, loadTeachers } from '../services/repo'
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
  const { username, name, role, teacherId, mustChangePassword } = req.user!
  const data: Bootstrap = {
    me: { username, name, role, teacherId, mustChangePassword },
    courses,
    teachers,
    students,
    rooms,
    settings,
    requests,
    sandbox: { id: sbx.slice(0, 6), expiresAt: sandboxExpiresAt(req.sandbox!.lastSeenAt) },
  }
  res.json(data)
})
