// 課程名稱：管理者統一新增、修改、停用、排序；沒有用過的才能刪除
import { Router } from 'express'
import { SUBJECT_KINDS, subjectOrderSchema, subjectPatchSchema, subjectSchema, type Subject } from '@sched/shared'
import { exec, pool, tx, type Db } from '../db/pool'
import { audit } from '../lib/audit'
import { conflict, notFound } from '../lib/errors'
import { requireRole } from '../middleware/auth'
import { body, param } from '../middleware/validate'
import { loadCourses, loadSubjects, loadTeachers, nextId } from '../services/repo'
import { renameEverywhere, usage } from '../services/subjects'

export const subjectsRouter = Router()
subjectsRouter.use(requireRole('admin'))

async function find(db: Db, sbx: string, id: string) {
  const all = await loadSubjects(db, sbx)
  const s = all.find((x) => x.id === id)
  if (!s) throw notFound('找不到這個課程名稱，可能已經刪除')
  return { all, s }
}
function assertUnique(all: Subject[], kind: Subject['kind'], name: string, self?: string) {
  const had = all.find((x) => x.kind === kind && x.name === name && x.id !== self)
  if (had) throw conflict(`${SUBJECT_KINDS[kind]}已經有「${name}」${had.active ? '' : '（目前停用，可以直接啟用）'}`)
}

subjectsRouter.post('/', async (req, res) => {
  const v = body(req, subjectSchema)
  const sbx = req.sandbox!.id
  await tx(async (conn) => {
    const all = await loadSubjects(conn, sbx)
    assertUnique(all, v.kind, v.name)
    await exec(conn, 'INSERT INTO subjects (sandbox_id, id, name, name_en, kind, position) VALUES (?, ?, ?, ?, ?, ?)', [
      sbx,
      await nextId(conn, 'subjects', sbx, 'N', 3),
      v.name,
      v.en,
      v.kind,
      all.filter((s) => s.kind === v.kind).length,
    ])
    await audit(req, '新增', `課程名稱 ${v.name}（${SUBJECT_KINDS[v.kind]}）`, conn)
  })
  res.status(201).json({ subjects: await loadSubjects(pool, sbx) })
})

/** 調整順序：排課與志願的選單都照這個順序 */
subjectsRouter.put('/order', async (req, res) => {
  const { ids } = body(req, subjectOrderSchema)
  const sbx = req.sandbox!.id
  await tx(async (conn) => {
    const all = await loadSubjects(conn, sbx)
    const list = ids.map((id) => all.find((s) => s.id === id))
    const kind = list[0]?.kind
    if (!kind || list.some((s) => s?.kind !== kind) || new Set(ids).size !== all.filter((s) => s.kind === kind).length)
      throw conflict('課程名稱有變動，請重新整理後再調整順序')
    for (const [i, id] of ids.entries())
      await exec(conn, 'UPDATE subjects SET position = ? WHERE sandbox_id = ? AND id = ?', [i, sbx, id])
    await audit(req, '修改', `${SUBJECT_KINDS[kind]}的課程名稱順序`, conn)
  })
  res.json({ subjects: await loadSubjects(pool, sbx) })
})

/** 改名稱、英文名稱、啟用或停用 */
subjectsRouter.patch('/:id', async (req, res) => {
  const id = param(req, 'id')
  const v = body(req, subjectPatchSchema)
  const sbx = req.sandbox!.id
  const moved = await tx(async (conn) => {
    const { all, s } = await find(conn, sbx, id)
    const next = { ...s, ...v }
    if (next.name !== s.name) assertUnique(all, s.kind, next.name, id)
    await exec(conn, 'UPDATE subjects SET name = ?, name_en = ?, active = ? WHERE sandbox_id = ? AND id = ?', [
      next.name,
      next.en,
      next.active ? 1 : 0,
      sbx,
      id,
    ])
    const r = next.name === s.name ? null : await renameEverywhere(conn, sbx, s, next.name)
    await audit(
      req,
      '修改',
      r
        ? `課程名稱 ${s.name} → ${next.name}（同步更新 ${r.courses} 門課程、${r.teachers} 位老師的志願）`
        : next.active !== s.active
          ? `課程名稱 ${s.name} 狀態 → ${next.active ? '啟用' : '停用'}`
          : `課程名稱 ${s.name}`,
      conn,
    )
    return r
  })
  res.json({
    subjects: await loadSubjects(pool, sbx),
    moved,
    ...(moved ? { courses: await loadCourses(pool, sbx), teachers: await loadTeachers(pool, sbx) } : {}),
  })
})

subjectsRouter.delete('/:id', async (req, res) => {
  const id = param(req, 'id')
  const sbx = req.sandbox!.id
  await tx(async (conn) => {
    const { s } = await find(conn, sbx, id)
    const u = await usage(conn, sbx, s)
    if (u.courses || u.wishes)
      throw conflict(
        `「${s.name}」已經有${[u.courses && ` ${u.courses} 門課程`, u.wishes && ` ${u.wishes} 位老師的志願`].filter(Boolean).join('、')}在使用，請改用停用`,
      )
    await exec(conn, 'DELETE FROM subjects WHERE sandbox_id = ? AND id = ?', [sbx, id])
    await audit(req, '刪除', `課程名稱 ${s.name}`, conn)
  })
  res.json({ subjects: await loadSubjects(pool, sbx) })
})
