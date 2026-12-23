// 寫入前確認引用的教師、教室、學生都存在於同一個沙盒
import { q, type Db } from '../db/pool'
import { badRequest } from '../lib/errors'

async function existing(db: Db, table: 'teachers' | 'rooms' | 'students', sbx: string, ids: string[]) {
  if (!ids.length) return new Set<string>()
  const rows = await q<{ id: string }>(db, `SELECT id FROM ${table} WHERE sandbox_id = ? AND id IN (?)`, [sbx, ids])
  return new Set(rows.map((r) => r.id))
}

export async function assertRefs(
  db: Db,
  sbx: string,
  refs: { teachers?: string[]; rooms?: string[]; students?: string[] },
) {
  const check = async (table: 'teachers' | 'rooms' | 'students', ids: string[] | undefined, label: string) => {
    const uniq = [...new Set(ids ?? [])]
    const found = await existing(db, table, sbx, uniq)
    const missing = uniq.filter((x) => !found.has(x))
    if (missing.length) throw badRequest(`找不到${label}：${missing.slice(0, 5).join('、')}`)
  }
  await check('teachers', refs.teachers, '教師')
  await check('rooms', refs.rooms, '教室')
  await check('students', refs.students, '學生')
}

/** 學生必須報名了這一季，才能排進這一季的班 */
export async function assertEnrolled(db: Db, sbx: string, term: string, students: string[]) {
  const uniq = [...new Set(students)]
  if (!uniq.length) return
  const rows = await q<{ id: string }>(
    db,
    'SELECT student_id AS id FROM enrollments WHERE sandbox_id = ? AND term_id = ? AND student_id IN (?)',
    [sbx, term, uniq],
  )
  const found = new Set(rows.map((r) => r.id))
  const missing = uniq.filter((x) => !found.has(x))
  if (missing.length) throw badRequest(`這些學生沒有報名${term}：${missing.slice(0, 5).join('、')}`)
}
