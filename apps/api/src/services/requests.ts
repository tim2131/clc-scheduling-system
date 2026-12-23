// 學生調整時段申請：讀取、轉換
import type { StudentRequest } from '@sched/shared'
import { q, type Db, type Row } from '../db/pool'

export const toRequest = (r: Row): StudentRequest => ({
  id: Number(r.id),
  student: r.student_id as string,
  term: r.term_id as string,
  zh: (r.zh as string) ?? '',
  en: (r.en as string) ?? '',
  from: r.from_code as string,
  want: r.want_code as string,
  reason: r.reason as string,
  status: r.status as StudentRequest['status'],
  reply: r.reply as string,
  createdAt: String(r.created_at).slice(0, 16),
  decidedAt: r.decided_at ? String(r.decided_at).slice(0, 16) : null,
  decidedBy: r.decided_by as string,
})

const SELECT = `SELECT r.*, s.zh, s.en FROM student_requests r
  JOIN students s ON s.sandbox_id = r.sandbox_id AND s.id = r.student_id`

/** 全部申請（管理者）：待審核在前，其餘依時間新到舊 */
export async function loadRequests(db: Db, sbx: string) {
  return (
    await q(
      db,
      `${SELECT} WHERE r.sandbox_id = ? ORDER BY r.status = '待審核' DESC, r.created_at DESC, r.id DESC LIMIT 200`,
      [sbx],
    )
  ).map(toRequest)
}

/** 某位學生自己的申請 */
export async function loadStudentRequests(db: Db, sbx: string, studentId: string) {
  return (
    await q(
      db,
      `${SELECT} WHERE r.sandbox_id = ? AND r.student_id = ? ORDER BY r.created_at DESC, r.id DESC LIMIT 50`,
      [sbx, studentId],
    )
  ).map(toRequest)
}
