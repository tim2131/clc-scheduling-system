// 站內通知：寫入與讀取（每一則只屬於一位學生或一位老師）
import type { Notice } from '@sched/shared'
import { exec, q, type Db, type Row } from '../db/pool'
import { localNow } from '../lib/time'

export type Target = 'student' | 'teacher'

export async function notify(
  db: Db,
  sbx: string,
  type: Target,
  ids: string[],
  n: { kind: string; title: string; body?: string; sender?: string },
) {
  const uniq = [...new Set(ids)].filter(Boolean)
  if (!uniq.length) return
  const at = localNow()
  await exec(
    db,
    'INSERT INTO notices (sandbox_id, target_type, target_id, kind, title, body, sender, created_at) VALUES ?',
    [
      uniq.map((id) => [
        sbx,
        type,
        id,
        n.kind.slice(0, 16),
        n.title.slice(0, 64),
        (n.body ?? '').slice(0, 300),
        (n.sender ?? '').slice(0, 16),
        at,
      ]),
    ],
  )
}

const toNotice = (r: Row): Notice => ({
  id: Number(r.id),
  kind: r.kind as string,
  title: r.title as string,
  body: r.body as string,
  sender: r.sender as string,
  createdAt: String(r.created_at).slice(0, 16),
  read: !!r.read_at,
})

export async function loadNotices(db: Db, sbx: string, type: Target, id: string) {
  return (
    await q(
      db,
      'SELECT * FROM notices WHERE sandbox_id = ? AND target_type = ? AND target_id = ? ORDER BY created_at DESC, id DESC LIMIT 30',
      [sbx, type, id],
    )
  ).map(toNotice)
}

export async function markRead(db: Db, sbx: string, type: Target, id: string) {
  await exec(
    db,
    'UPDATE notices SET read_at = ? WHERE sandbox_id = ? AND target_type = ? AND target_id = ? AND read_at IS NULL',
    [localNow(), sbx, type, id],
  )
}
