// 課程名稱：排課與開課志願只能用清單裡的名稱；改名時，用到這個名稱的資料一起更新
import { programOf, SUBJECT_KINDS, subjectKind, type CourseType, type Subject, type SubjectKind } from '@sched/shared'
import { exec, q, type Db } from '../db/pool'
import { badRequest } from '../lib/errors'
import { loadSubjects, loadTeachers, loadTerms } from './repo'

/** 這幾門課的名稱都要在清單裡；編輯舊課程時，原本的名稱（可能已停用）可以沿用 */
export async function assertCourseNames(
  db: Db,
  sbx: string,
  courses: { type: CourseType; name: string; term: string }[],
  keep: string[] = [],
) {
  const list = courses.filter((c) => !keep.includes(c.name))
  if (!list.length) return
  const [subjects, terms] = await Promise.all([loadSubjects(db, sbx), loadTerms(db, sbx)])
  for (const c of list) {
    const kind = subjectKind(c.type, terms.find((t) => t.id === c.term)?.program ?? 'reg')
    if (!subjects.some((s) => s.active && s.kind === kind && s.name === c.name))
      throw badRequest(`「${c.name}」不在${SUBJECT_KINDS[kind]}的名稱清單裡，請先到「系統設定 › 課程名稱」新增`)
  }
}

/** 第一到第五志願只能選語言課程、選修課程；老師原本選的（可能已停用）可以保留 */
export async function assertWishNames(db: Db, sbx: string, rows: { id?: string; wishes?: string[] | null }[]) {
  if (!rows.some((r) => r.wishes?.length)) return
  const [subjects, teachers] = await Promise.all([loadSubjects(db, sbx), loadTeachers(db, sbx)])
  const ok = new Set(subjects.filter((s) => s.active && s.kind !== 'tour').map((s) => s.name))
  for (const r of rows) {
    const t = teachers.find((x) => x.id === r.id)
    const had = [...(t?.wishes ?? []), ...(t?.last?.wishes ?? [])]
    const bad = r.wishes?.find((w) => !ok.has(w) && !had.includes(w))
    if (bad) throw badRequest(`「${bad}」不在課程名稱清單裡，請重新選擇`)
  }
}

/** 哪些課程用到這個名稱：小班課程再依季別分成語言課程、遊學團 */
async function usingCourses(db: Db, sbx: string, s: Subject) {
  const rows = await q<{ id: string; type: CourseType; program: 'reg' | 'tour' }>(
    db,
    `SELECT c.id, c.type, t.program FROM courses c JOIN terms t ON t.sandbox_id = c.sandbox_id AND t.id = c.term
     WHERE c.sandbox_id = ? AND c.name = ?`,
    [sbx, s.name],
  )
  return rows.filter((r) => subjectKind(r.type, r.program) === s.kind).map((r) => r.id)
}

/** 有沒有人在用：課程幾門、幾位老師的志願 */
export async function usage(db: Db, sbx: string, s: Subject) {
  const wishes = s.kind === 'tour' ? 0 : (await loadTeachers(db, sbx)).filter((t) => t.wishes?.includes(s.name)).length
  return { courses: (await usingCourses(db, sbx, s)).length, wishes }
}

/** 改名：已經排好的課、老師的志願與授課紀錄一起換成新名稱 */
export async function renameEverywhere(db: Db, sbx: string, s: Subject, name: string) {
  const ids = await usingCourses(db, sbx, s)
  const terms = await loadTerms(db, sbx)
  const isTour = (term: string) => programOf(terms, term) === 'tour'
  if (ids.length) await exec(db, 'UPDATE courses SET name = ? WHERE sandbox_id = ? AND id IN (?)', [name, sbx, ids])
  let teachers = 0
  for (const t of await loadTeachers(db, sbx)) {
    const inWish = s.kind !== 'tour' && !!t.wishes?.includes(s.name)
    const inLast = s.kind !== 'tour' && !!t.last?.wishes.includes(s.name)
    const inHist = t.hist.some((h) => h[1] === s.name && isTour(h[0]) === (s.kind === 'tour'))
    // 「其他志願」剛好寫了新名稱：清單已經有了，拿掉避免重複
    const others = inWish ? t.others.filter((o) => o !== name) : t.others
    if (!inWish && !inHist && !inLast) continue
    const last = inLast ? { ...t.last!, wishes: t.last!.wishes.map((w) => (w === s.name ? name : w)) } : t.last
    const wishes = inWish ? t.wishes!.map((w) => (w === s.name ? name : w)) : t.wishes
    const hist = t.hist.map((h) =>
      h[1] === s.name && isTour(h[0]) === (s.kind === 'tour') ? ([h[0], name, h[2]] as const) : h,
    )
    await exec(
      db,
      'UPDATE teachers SET wishes = ?, others = ?, history = ?, last_wishes = ? WHERE sandbox_id = ? AND id = ?',
      [
        wishes ? JSON.stringify(wishes) : null,
        JSON.stringify(others),
        JSON.stringify(hist),
        last ? JSON.stringify(last) : null,
        sbx,
        t.id,
      ],
    )
    if (inWish) teachers++
  }
  return { courses: ids.length, teachers }
}

/** 匯入時：清單沒有的名稱加進去，停用的改回啟用；回傳新增了哪些 */
export async function addMissing(db: Db, sbx: string, rows: { kind: SubjectKind; name: string }[]) {
  const all = await loadSubjects(db, sbx)
  const pos = new Map<SubjectKind, number>()
  for (const s of all) pos.set(s.kind, (pos.get(s.kind) ?? 0) + 1)
  let next = Math.max(0, ...all.map((s) => parseInt(s.id.slice(1), 10))) + 1
  const seen = new Set<string>()
  const add: unknown[][] = []
  const names: string[] = []
  const on: string[] = []
  for (const r of rows) {
    const key = r.kind + '|' + r.name
    if (seen.has(key)) continue
    seen.add(key)
    const had = all.find((s) => s.kind === r.kind && s.name === r.name)
    if (had) {
      if (!had.active) on.push(had.id)
      continue
    }
    const at = pos.get(r.kind) ?? 0
    pos.set(r.kind, at + 1)
    add.push([sbx, 'N' + String(next++).padStart(3, '0'), r.name, '', r.kind, at])
    names.push(r.name)
  }
  if (add.length) await exec(db, 'INSERT INTO subjects (sandbox_id, id, name, name_en, kind, position) VALUES ?', [add])
  if (on.length) await exec(db, 'UPDATE subjects SET active = 1 WHERE sandbox_id = ? AND id IN (?)', [sbx, on])
  return names
}
