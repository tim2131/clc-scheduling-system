// 提醒的「請忽略」與「恢復提醒」
import { Router } from 'express'
import { ignoreSchema, restoreSchema } from '@sched/shared'
import { exec, pool } from '../db/pool'
import { audit } from '../lib/audit'
import { sandboxNow } from '../lib/time'
import { requireRole } from '../middleware/auth'
import { body } from '../middleware/validate'
import { loadIgnored } from '../services/repo'

export const ignoredRouter = Router()
ignoredRouter.use(requireRole('admin'))

ignoredRouter.post('/', async (req, res) => {
  const { items } = body(req, ignoreSchema)
  const sbx = req.sandbox!.id
  const at = sandboxNow(req.sandbox!)
  const uniq = [...new Map(items.map((x) => [x.key, x])).values()]
  await exec(
    pool,
    `INSERT INTO ignored_issues (sandbox_id, issue_key, label, ignored_by, ignored_at) VALUES ?
     ON DUPLICATE KEY UPDATE label = VALUES(label), ignored_by = VALUES(ignored_by), ignored_at = VALUES(ignored_at)`,
    [uniq.map((x) => [sbx, x.key, x.label, req.user!.name.slice(0, 16), at])],
  )
  await audit(req, '修改', `忽略提醒${uniq.length > 1 ? ` ${uniq.length} 則` : ''}：${uniq[0]!.label}`)
  res.json({ ignored: await loadIgnored(pool, sbx) })
})

ignoredRouter.delete('/', async (req, res) => {
  const { keys } = body(req, restoreSchema)
  const sbx = req.sandbox!.id
  const r = keys
    ? keys.length
      ? await exec(pool, 'DELETE FROM ignored_issues WHERE sandbox_id = ? AND issue_key IN (?)', [sbx, keys])
      : { affectedRows: 0 }
    : await exec(pool, 'DELETE FROM ignored_issues WHERE sandbox_id = ?', [sbx])
  if (r.affectedRows) await audit(req, '修改', `恢復提醒 ${r.affectedRows} 則`)
  res.json({ ignored: await loadIgnored(pool, sbx) })
})
