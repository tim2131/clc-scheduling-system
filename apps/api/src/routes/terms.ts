// 季別行事曆：日期有調整時由管理者修改，行事曆、重複課程、衝堂檢查都跟著更新
import { Router } from 'express'
import { termsPatchSchema } from '@sched/shared'
import { exec, pool, tx } from '../db/pool'
import { audit } from '../lib/audit'
import { badRequest } from '../lib/errors'
import { requireRole } from '../middleware/auth'
import { body } from '../middleware/validate'
import { loadTerms } from '../services/repo'

export const termsRouter = Router()

termsRouter.patch('/', requireRole('admin'), async (req, res) => {
  const { terms } = body(req, termsPatchSchema)
  const sbx = req.sandbox!.id
  await tx(async (conn) => {
    const known = new Map((await loadTerms(conn, sbx)).map((t) => [t.id, t]))
    const changed: string[] = []
    for (const t of terms) {
      const old = known.get(t.id)
      if (!old) throw badRequest(`找不到季別：${t.id}`)
      if (old.start === t.start && old.end === t.end && old.weeks === t.weeks) continue
      await exec(conn, 'UPDATE terms SET start_date = ?, end_date = ?, weeks = ? WHERE sandbox_id = ? AND id = ?', [
        t.start,
        t.end,
        t.weeks,
        sbx,
        t.id,
      ])
      changed.push(`${t.id} ${t.start.replaceAll('-', '/')}–${t.end.replaceAll('-', '/')}`)
    }
    if (changed.length) await audit(req, '系統設定', `季別行事曆：${changed.join('、')}`, conn)
  })
  res.json({ terms: await loadTerms(pool, sbx) })
})
