// 站內通知：寫入與讀取（每一則只屬於一位學生或一位老師）
import type { Notice } from '@sched/shared'
import { exec, q, type Db, type Row } from '../db/pool'
import { sandboxNow } from '../lib/time'
import type { Sandbox } from './sandbox'

export type Target = 'student' | 'teacher'

export async function notify(
  db: Db,
  sbx: Sandbox,
  type: Target,
  ids: string[],
  n: { kind: string; title: string; body?: string; sender?: string; ref?: string },
) {
  const uniq = [...new Set(ids)].filter(Boolean)
  if (!uniq.length) return
  const at = sandboxNow(sbx)
  await exec(
    db,
    'INSERT INTO notices (sandbox_id, target_type, target_id, kind, title, body, sender, ref, created_at) VALUES ?',
    [
      uniq.map((id) => [
        sbx.id,
        type,
        id,
        n.kind.slice(0, 16),
        n.title.slice(0, 64),
        (n.body ?? '').slice(0, 300),
        (n.sender ?? '').slice(0, 16),
        n.ref ?? null,
        at,
      ]),
    ],
  )
}

/** 事情改了或取消：收回先前發出去的通知 */
export const recall = (db: Db, sbx: string, ref: string) =>
  exec(db, 'DELETE FROM notices WHERE sandbox_id = ? AND ref = ?', [sbx, ref])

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

export async function markRead(db: Db, sbx: Sandbox, type: Target, id: string) {
  await exec(
    db,
    'UPDATE notices SET read_at = ? WHERE sandbox_id = ? AND target_type = ? AND target_id = ? AND read_at IS NULL',
    [sandboxNow(sbx), sbx.id, type, id],
  )
}
