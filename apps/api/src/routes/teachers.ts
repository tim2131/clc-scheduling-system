import { Router, type Request } from 'express'
import {
  teacherPatchSchema,
  teacherRemindSchema,
  teacherSchema,
  wishBatchSchema,
  wishCollectSchema,
  wishSchema,
  wishStatus,
  wishTarget,
} from '@sched/shared'
import { exec, pool, q, tx } from '../db/pool'
import { audit } from '../lib/audit'
import { conflict, forbidden, notFound } from '../lib/errors'
import { sandboxNow, sandboxToday } from '../lib/time'
import { requireRole } from '../middleware/auth'
import { body, param } from '../middleware/validate'
import { notify } from '../services/notices'
import { assertWishNames } from '../services/subjects'
import { loadSettings, loadTeachers, loadTerms, nextId, toTeacher } from '../services/repo'

const COLS: Record<string, [string, boolean]> = {
  name: ['name', false],
  title: ['title', false],
  type: ['type', false],
  base: ['base_hours', false],
  max: ['max_hours', false],
  online: ['online', false],
  lv: ['levels', true],
  wishes: ['wishes', true],
  others: ['others', true],
  wishAt: ['wish_at', false],
  last: ['last_wishes', true],
  active: ['active', false],
}
const val = (k: string, v: unknown) =>
  COLS[k]![1] ? (v === null ? null : JSON.stringify(v)) : typeof v === 'boolean' ? (v ? 1 : 0) : v

async function update(sbx: string, id: string, patch: Record<string, unknown>) {
  const keys = Object.keys(patch).filter((k) => k in COLS)
  if (!keys.length) return
  const r = await exec(
    pool,
    `UPDATE teachers SET ${keys.map((k) => `${COLS[k]![0]} = ?`).join(', ')} WHERE sandbox_id = ? AND id = ?`,
    [...keys.map((k) => val(k, patch[k])), sbx, id],
  )
  if (!r.affectedRows) throw notFound('找不到這位教師')
}

const one = async (sbx: string, id: string) =>
  toTeacher((await q(pool, 'SELECT * FROM teachers WHERE sandbox_id = ? AND id = ?', [sbx, id]))[0]!)

export const teachersRouter = Router()

/** 目前收集哪一季的志願、狀態與截止日 */
async function collect(req: Request) {
  const sbx = req.sandbox!
  const [terms, settings] = [await loadTerms(pool, sbx.id), await loadSettings(pool, sbx.id)]
  const today = sandboxToday(sbx)
  const target = wishTarget(terms, today).id
  return { target, status: wishStatus(settings, target, today), wishEnd: settings.wishEnd }
}

/** 老師送出自己的開課志願與可授課級數（收集期間才能修改） */
teachersRouter.put('/me/wishes', requireRole('teacher'), async (req, res) => {
  const tid = req.user!.teacherId
  const sbx = req.sandbox!.id
  if (!tid) throw forbidden('此帳號未連結教師資料')
  const st = (await collect(req)).status
  if (st !== '收集中')
    throw conflict(st === '已截止' ? '志願收集已截止，如需修改請聯絡排課老師' : `志願收集${st}，開放後會通知你填寫`)
  const v = body(req, wishSchema)
  await assertWishNames(pool, sbx, [{ id: tid, wishes: v.wishes }])
  await update(sbx, tid, { ...v, wishAt: sandboxNow(req.sandbox!), last: null })
  await audit(req, '更新', '個人開課志願與可授課級數')
  res.json({ teacher: await one(sbx, tid) })
})

/** 志願序收集：設定期間、提前截止、重新開放。換季後第一次設定，所有老師都要重新確認志願 */
teachersRouter.patch('/teachers/wish-collect', requireRole('admin'), async (req, res) => {
  const v = body(req, wishCollectSchema)
  const sbx = req.sandbox!.id
  const { target, status } = await collect(req)
  if (v.open && v.end < sandboxToday(req.sandbox!)) throw conflict('請先把截止日期改到今天之後')
  const fresh = status === '尚未設定'
  await tx(async (conn) => {
    await exec(conn, 'INSERT INTO settings (sandbox_id, k, v) VALUES ? ON DUPLICATE KEY UPDATE v = VALUES(v)', [
      Object.entries({ wishTerm: target, wishStart: v.start, wishEnd: v.end, wishOpen: v.open }).map(([k, x]) => [
        sbx,
        k,
        JSON.stringify(x),
      ]),
    ])
    if (fresh)
      for (const t of await loadTeachers(conn, sbx)) {
        if (!t.wishes) continue
        await exec(
          conn,
          "UPDATE teachers SET last_wishes = ?, wishes = NULL, others = '[]', wish_at = NULL WHERE sandbox_id = ? AND id = ?",
          [JSON.stringify({ wishes: t.wishes, others: t.others }), sbx, t.id],
        )
      }
    const range = `${v.start.replaceAll('-', '/')} – ${v.end.replaceAll('-', '/')}`
    await audit(req, '系統設定', v.open ? `${target}志願收集期間：${range}` : `${target}志願收集已截止`, conn)
  })
  res.json({ settings: await loadSettings(pool, sbx), teachers: await loadTeachers(pool, sbx) })
})

/** 志願序批次編輯：有改到的老師一次存；原本的送出時間保留 */
teachersRouter.put('/teachers/wishes', requireRole('admin'), async (req, res) => {
  const { rows } = body(req, wishBatchSchema)
  const sbx = req.sandbox!.id
  await assertWishNames(pool, sbx, rows)
  await tx(async (conn) => {
    for (const r of rows) {
      const none = !r.wishes?.length && !r.others.length
      const u = await exec(
        conn,
        'UPDATE teachers SET wishes = ?, others = ?, wish_at = IF(?, NULL, wish_at), last_wishes = IF(?, last_wishes, NULL) WHERE sandbox_id = ? AND id = ?',
        [
          none ? null : JSON.stringify(r.wishes ?? []),
          JSON.stringify(none ? [] : r.others),
          none ? 1 : 0,
          none ? 1 : 0,
          sbx,
          r.id,
        ],
      )
      if (!u.affectedRows) throw notFound(`找不到教師 ${r.id}`)
    }
    await audit(req, '修改', `志願序批次編輯（${rows.length} 位老師）`, conn)
  })
  res.json({ teachers: await loadTeachers(pool, sbx) })
})

/** 一鍵提醒填寫開課志願：老師在老師端的通知看得到 */
teachersRouter.post('/teachers/remind', requireRole('admin'), async (req, res) => {
  const { ids } = body(req, teacherRemindSchema)
  const sbx = req.sandbox!.id
  const list = await q<{ id: string; name: string }>(
    pool,
    'SELECT id, name FROM teachers WHERE sandbox_id = ? AND id IN (?) AND active = 1',
    [sbx, ids],
  )
  const { target, status, wishEnd } = await collect(req)
  if (status !== '收集中') throw conflict(`志願收集${status}，要在收集期間才能提醒`)
  await notify(
    pool,
    req.sandbox!,
    'teacher',
    list.map((t) => t.id),
    {
      kind: '提醒',
      title: `請填寫${target}開課志願`,
      body: `請到「開課志願與可授課級數」選擇第一到第五志願的課程，並勾選可授課級數，${wishEnd.replaceAll('-', '/')} 截止。`,
      sender: req.user!.name,
    },
  )
  await audit(req, '通知', `提醒 ${list.length} 位老師填寫開課志願：${list.map((t) => t.name).join('、')}`)
  res.json({ count: list.length })
})

teachersRouter.post('/teachers', requireRole('admin'), async (req, res) => {
  const v = body(req, teacherSchema)
  const sbx = req.sandbox!.id
  await assertWishNames(pool, sbx, [v])
  const id = await tx(async (conn) => {
    const id = await nextId(conn, 'teachers', sbx, 'T', 3)
    await exec(
      conn,
      `INSERT INTO teachers (sandbox_id, id, name, title, type, base_hours, max_hours, online, extra_hours, levels, wishes, others, history, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, '[]', ?)`,
      [
        sbx,
        id,
        v.name,
        v.title,
        v.type,
        v.base,
        v.max,
        v.online ? 1 : 0,
        JSON.stringify(v.lv),
        v.wishes ? JSON.stringify(v.wishes) : null,
        JSON.stringify(v.others),
        v.active ? 1 : 0,
      ],
    )
    await audit(req, '新增', `教師 ${v.name}`, conn)
    return id
  })
  res.status(201).json({ teacher: await one(sbx, id), teachers: await loadTeachers(pool, sbx) })
})

teachersRouter.patch('/teachers/:id', requireRole('admin'), async (req, res) => {
  const id = param(req, 'id')
  const v = body(req, teacherPatchSchema)
  const sbx = req.sandbox!.id
  await assertWishNames(pool, sbx, [{ id, wishes: v.wishes }])
  await update(sbx, id, v.wishes ? { ...v, last: null } : v)
  const t = await one(sbx, id)
  const what =
    v.active === false
      ? '停用教師'
      : v.active === true && Object.keys(v).length === 1
        ? '啟用教師'
        : v.wishes !== undefined && Object.keys(v).length <= 3
          ? '代填開課志願'
          : '修改教師資料'
  await audit(req, '修改', `${what}：${t.name}`)
  res.json({ teacher: t })
})
