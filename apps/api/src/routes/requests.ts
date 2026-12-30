// 管理者審核學生的調整時段申請；同意時寫入學生這一季的編號時段與「必排時段＋理由」
import { Router } from 'express'
import {
  courseTime,
  findTransferCourse,
  hl2,
  hs,
  requestDecideSchema,
  SLOT_CODES,
  slotStart,
  slotTag,
} from '@sched/shared'
import { exec, pool, q, tx } from '../db/pool'
import { audit } from '../lib/audit'
import { badRequest, conflict, notFound } from '../lib/errors'
import { sandboxNow } from '../lib/time'
import { requireRole } from '../middleware/auth'
import { body } from '../middleware/validate'
import { loadCourses, loadStudent, loadStudents, pickOpenTerm, pickTerm } from '../services/repo'
import { notify } from '../services/notices'
import { loadRequests } from '../services/requests'

export const requestsRouter = Router()
requestsRouter.use(requireRole('admin'))

requestsRouter.post('/:rid/decide', async (req, res) => {
  const rid = Number(req.params.rid)
  if (!Number.isInteger(rid) || rid <= 0) throw badRequest('申請編號不正確')
  const v = body(req, requestDecideSchema)
  const sbx = req.sandbox!.id
  await tx(async (conn) => {
    const [r] = await q(conn, 'SELECT * FROM student_requests WHERE sandbox_id = ? AND id = ? FOR UPDATE', [sbx, rid])
    if (!r) throw notFound('找不到這筆申請')
    if (r.status !== '待審核') throw conflict('這筆申請已經審核過了')
    const want = r.want_code as string
    const label = `${slotTag(want)} ${SLOT_CODES[want] ?? ''}`
    const term = (await pickOpenTerm(conn, req.sandbox!, r.term_id)).id
    let moved = ''
    if (v.approve) {
      // 有同級、同時段、還有名額的班就直接轉班；沒有的話先標記必排，排課時再安排
      const st = await loadStudent(conn, sbx, term, r.student_id as string)
      const courses = await loadCourses(conn, sbx)
      const target = st ? findTransferCourse(courses, st, want, term) : null
      if (target) {
        const old = courses.filter(
          (c) => c.term === term && c.type !== '選修' && c.students.includes(r.student_id as string),
        )
        if (old.length)
          await exec(conn, 'DELETE FROM course_students WHERE sandbox_id = ? AND student_id = ? AND course_id IN (?)', [
            sbx,
            r.student_id,
            old.map((c) => c.id),
          ])
        await exec(
          conn,
          'INSERT INTO course_students (sandbox_id, course_id, student_id, position) VALUES (?, ?, ?, ?)',
          [sbx, target.id, r.student_id, target.students.length],
        )
        moved = `${target.code}（${courseTime(target)}・${target.room} 教室）`
      }
      // 編號時段改成申請的時段，並標記「必排」，之後重新排課也會照這個時段安排
      const from = slotStart(want)
      await exec(
        conn,
        'UPDATE enrollments SET slot_code = ?, forced = ? WHERE sandbox_id = ? AND term_id = ? AND student_id = ?',
        [
          want,
          JSON.stringify({
            slot: `${hl2(from).slice(0, 2)} ${hs(from)}–${hs(from + 2)}`,
            why: ('學生申請：' + String(r.reason)).slice(0, 100),
          }),
          sbx,
          term,
          r.student_id,
        ],
      )
    }
    const reply =
      v.reply ||
      (v.approve
        ? moved
          ? `已同意，幫你轉到 ${moved}，請依新的課表上課。`
          : `已同意調整到 ${label}，目前這個時段還沒有開班，下一次排課會優先安排你。`
        : '這個時段目前已額滿，暫時無法調整。')
    await exec(conn, 'UPDATE student_requests SET status = ?, reply = ?, decided_at = ?, decided_by = ? WHERE id = ?', [
      v.approve ? '已同意' : '未同意',
      reply,
      sandboxNow(req.sandbox!),
      req.user!.name.slice(0, 16),
      rid,
    ])
    await notify(conn, req.sandbox!, 'student', [r.student_id as string], {
      kind: '申請',
      title: `調整時段申請${v.approve ? '已同意' : '未同意'}：${label}`,
      body: reply,
      sender: req.user!.name,
    })
    await audit(
      req,
      '審核',
      `學生 ${r.student_id} 調整時段 → ${label}：${v.approve ? '同意' + (moved ? '，轉入 ' + moved.split('（')[0] : '') : '未同意'}`,
      conn,
    )
  })
  const term = (await pickTerm(pool, req.sandbox!, req.query.term)).id
  const [requests, students, courses] = await Promise.all([
    loadRequests(pool, sbx),
    loadStudents(pool, sbx, term),
    loadCourses(pool, sbx),
  ])
  res.json({ requests, students, courses })
})
