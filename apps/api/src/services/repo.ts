// 資料表列 ↔ 共用型別的轉換，以及常用的讀取
import {
  currentTerm,
  recode,
  termEnded,
  type Course,
  type DayOff,
  type Loan,
  type IgnoredIssue,
  type Room,
  type Settings,
  type Student,
  type Subject,
  type Teacher,
  type Term,
} from '@sched/shared'
import { exec, json, q, type Db, type Row } from '../db/pool'
import { badRequest, conflict } from '../lib/errors'
import { sandboxToday } from '../lib/time'
import type { Sandbox } from './sandbox'

export const DEFAULT_SETTINGS: Settings = {
  sort: 'enroll',
  sortCustomCont: true,
  idleMinutes: 15,
  autoAssign: true,
  regradeGap: true,
  wishTerm: '',
  wishStart: '',
  wishEnd: '',
  wishOpen: true,
  openDecisions: {},
  openSubjects: {},
  slotsAt: {},
  planSize: 13,
}

/** 日期時間欄位只取到分鐘 */
const minute = (v: unknown) => (v ? String(v).slice(0, 16) : null)

export const toRoom = (r: Row): Room => ({
  id: r.id as string,
  name: r.name as string,
  cap: r.cap as number,
  bld: r.bld as string,
  eq: json(r.equipment, []),
  open: r.open_hours as string,
  st: r.status as Room['st'],
})

export const toTeacher = (r: Row): Teacher => ({
  id: r.id as string,
  name: r.name as string,
  title: r.title as string,
  type: r.type as Teacher['type'],
  base: r.base_hours as number,
  max: r.max_hours as number,
  online: !!r.online,
  extra: r.extra_hours as number,
  lv: json(r.levels, []),
  wishes: json(r.wishes, null),
  others: json(r.others, []),
  wishAt: minute(r.wish_at),
  last: json(r.last_wishes, null),
  hist: json(r.history, []),
  active: !!r.active,
})

export const toStudent = (r: Row): Student => ({
  id: r.id as string,
  zh: r.zh as string,
  en: r.en as string,
  nat: r.nat as string,
  special: r.special as string,
  enroll: r.enroll as string,
  notes: json(r.notes, []),
  hist: json(r.history, []),
  entry: r.entry as string,
  active: !!r.active,
  term: r.term_id as string,
  level: r.level as string,
  code: r.slot_code as string,
  type: r.type as Student['type'],
  gap: r.gap as number,
  forced: json(r.forced, null),
  tests: json(r.tests, { listen: 0, read: 0, total: 0 }),
  hours: r.hours as number,
  att: r.attendance as number,
  sug: r.suggested as string,
  judge: r.judge as Student['judge'],
  judgeBy: r.judged_by as string,
  judgeAt: minute(r.judged_at),
  judgeWhy: r.judge_reason as string,
  renew: r.renew as string,
  prefs: json(r.prefs, []),
})

export const toTerm = (r: Row): Term => ({
  id: r.id as string,
  program: r.program as Term['program'],
  year: r.year as number,
  start: String(r.start_date).slice(0, 10),
  end: String(r.end_date).slice(0, 10),
  weeks: r.weeks as number,
  from: (r.from_term as string) ?? null,
  en: r.name_en as string,
  groups: json(r.class_groups, []),
})

export async function loadTerms(db: Db, sbx: string) {
  return (await q(db, 'SELECT * FROM terms WHERE sandbox_id = ? ORDER BY start_date, end_date, id', [sbx])).map(toTerm)
}
export async function loadLoans(db: Db, sbx: string): Promise<Loan[]> {
  const rows = await q(db, 'SELECT * FROM room_loans WHERE sandbox_id = ? ORDER BY start_date, from_hour, id', [sbx])
  return rows.map((r) => ({
    id: r.id as number,
    room: r.room_id as string,
    start: String(r.start_date).slice(0, 10),
    end: String(r.end_date).slice(0, 10),
    from: r.from_hour as number,
    to: r.to_hour as number,
    who: r.borrower as string,
    why: r.reason as string,
  }))
}
export async function loadHolidays(db: Db, sbx: string): Promise<DayOff[]> {
  const rows = await q(db, 'SELECT * FROM holidays WHERE sandbox_id = ? ORDER BY start_date, id', [sbx])
  return rows.map((r) => ({
    id: Number(r.id),
    start: String(r.start_date).slice(0, 10),
    end: String(r.end_date).slice(0, 10),
    name: r.name as string,
    en: r.name_en as string,
  }))
}
export const insertHolidays = (db: Db, sbx: string, list: Omit<DayOff, 'id'>[]) =>
  list.length
    ? exec(db, 'INSERT INTO holidays (sandbox_id, start_date, end_date, name, name_en) VALUES ?', [
        list.map((h) => [sbx, h.start, h.end, h.name, h.en]),
      ])
    : Promise.resolve(null)
/** 前端帶 ?term=… 指定季別；沒帶就是本季，不存在就回 400 */
export async function pickTerm(db: Db, sbx: Sandbox, raw: unknown) {
  const terms = await loadTerms(db, sbx.id)
  if (raw === undefined || raw === '') return currentTerm(terms, sandboxToday(sbx))
  const t = terms.find((x) => x.id === raw)
  if (!t) throw badRequest('找不到這個季別')
  return t
}

/** 已結束的季別只能查看，寫入前都要先過這一關 */
export function assertOpen(terms: Term[], id: string, sbx: Sandbox) {
  const t = terms.find((x) => x.id === id)
  if (!t) throw badRequest('找不到這個季別')
  if (termEnded(terms, t, sandboxToday(sbx))) throw conflict(`${t.id}已結束，只能查看`)
  return t
}
/** 要寫入的季別：沒帶就是本季，已結束就擋下 */
export async function pickOpenTerm(db: Db, sbx: Sandbox, raw: unknown) {
  const t = await pickTerm(db, sbx, raw)
  return assertOpen(await loadTerms(db, sbx.id), t.id, sbx)
}

export async function loadRooms(db: Db, sbx: string) {
  return (await q(db, 'SELECT * FROM rooms WHERE sandbox_id = ? ORDER BY id', [sbx])).map(toRoom)
}
/** 課程名稱清單（含停用的），依管理者排的順序 */
export async function loadSubjects(db: Db, sbx: string): Promise<Subject[]> {
  const rows = await q(db, 'SELECT * FROM subjects WHERE sandbox_id = ? ORDER BY kind, position, id', [sbx])
  return rows.map((r) => ({
    id: r.id as string,
    name: r.name as string,
    en: r.name_en as string,
    kind: r.kind as Subject['kind'],
    active: !!r.active,
  }))
}
export async function loadTeachers(db: Db, sbx: string) {
  return (await q(db, 'SELECT * FROM teachers WHERE sandbox_id = ? ORDER BY id', [sbx])).map(toTeacher)
}
const STUDENT_SELECT = `SELECT s.*, e.term_id, e.level, e.slot_code, e.type, e.gap, e.forced, e.tests, e.hours, e.attendance,
    e.suggested, e.judge, e.judged_by, e.judged_at, e.judge_reason, e.renew, e.prefs
  FROM enrollments e JOIN students s ON s.sandbox_id = e.sandbox_id AND s.id = e.student_id`

/** 某一季報名的學生 */
export async function loadStudents(db: Db, sbx: string, term: string) {
  return (await q(db, `${STUDENT_SELECT} WHERE e.sandbox_id = ? AND e.term_id = ? ORDER BY s.id`, [sbx, term])).map(
    toStudent,
  )
}
/** 各季有幾位學生；遊學團依團別分開算 */
export async function loadHeadcount(db: Db, sbx: string) {
  const rows = await q<{ term: string; g: string; n: number }>(
    db,
    `SELECT e.term_id AS term, IF(t.program = 'tour', s.special, '') AS g, COUNT(*) AS n
     FROM enrollments e
     JOIN terms t ON t.sandbox_id = e.sandbox_id AND t.id = e.term_id
     JOIN students s ON s.sandbox_id = e.sandbox_id AND s.id = e.student_id
     WHERE e.sandbox_id = ? GROUP BY e.term_id, g`,
    [sbx],
  )
  return rows.map((r) => ({ term: r.term, group: r.g, n: Number(r.n) }))
}
export async function loadStudent(db: Db, sbx: string, term: string, id: string) {
  const [r] = await q(db, `${STUDENT_SELECT} WHERE e.sandbox_id = ? AND e.term_id = ? AND e.student_id = ?`, [
    sbx,
    term,
    id,
  ])
  return r ? toStudent(r) : null
}

/** 讀取全部季別的課程（含上課日、學生名單），並重新計算班別代碼 */
export async function loadCourses(db: Db, sbx: string): Promise<Course[]> {
  const rows = await q(db, 'SELECT * FROM courses WHERE sandbox_id = ? ORDER BY id', [sbx])
  const dayRows = await q<{ course_id: string; day: number }>(
    db,
    'SELECT course_id, day FROM course_days WHERE sandbox_id = ? ORDER BY course_id, day',
    [sbx],
  )
  const links = await q<{ course_id: string; student_id: string }>(
    db,
    'SELECT course_id, student_id FROM course_students WHERE sandbox_id = ? ORDER BY course_id, position, student_id',
    [sbx],
  )
  const group = <T extends { course_id: string }, V>(list: T[], val: (x: T) => V) => {
    const m = new Map<string, V[]>()
    for (const x of list) {
      const a = m.get(x.course_id)
      if (a) a.push(val(x))
      else m.set(x.course_id, [val(x)])
    }
    return m
  }
  const days = group(dayRows, (x) => x.day)
  const students = group(links, (x) => x.student_id)
  return recode(
    rows.map((r) => ({
      id: r.id as string,
      term: r.term as string,
      type: r.type as Course['type'],
      name: r.name as string,
      level: r.level as string,
      days: days.get(r.id as string) ?? [],
      start: r.start_hour as number,
      dur: r.duration as number,
      teacher: (r.teacher_id as string) ?? '',
      room: (r.room_id as string) ?? '',
      cap: r.cap as number,
      students: students.get(r.id as string) ?? [],
      repeat: {
        rule: r.repeat_rule as Course['repeat']['rule'],
        from: r.repeat_from ? String(r.repeat_from).slice(0, 10) : null,
        until: r.repeat_until ? String(r.repeat_until).slice(0, 10) : null,
        count: (r.repeat_count as number) ?? null,
      },
      status: r.status as Course['status'],
    })),
  )
}

export async function loadIgnored(db: Db, sbx: string): Promise<IgnoredIssue[]> {
  return (
    await q(
      db,
      'SELECT issue_key, label, ignored_by, ignored_at FROM ignored_issues WHERE sandbox_id = ? ORDER BY ignored_at DESC, issue_key',
      [sbx],
    )
  ).map((r) => ({
    key: r.issue_key as string,
    label: r.label as string,
    by: r.ignored_by as string,
    at: String(r.ignored_at).slice(0, 16),
  }))
}

/** 分班小組成員 */
export async function loadPlacers(db: Db, sbx: string) {
  return (
    await q<{ name: string }>(
      db,
      "SELECT name FROM users WHERE sandbox_id = ? AND FIND_IN_SET('placer', roles) > 0 AND status = '啟用' ORDER BY id",
      [sbx],
    )
  ).map((r) => r.name)
}

export async function loadSettings(db: Db, sbx: string): Promise<Settings> {
  const rows = await q<{ k: string; v: unknown }>(db, 'SELECT k, v FROM settings WHERE sandbox_id = ?', [sbx])
  const saved = Object.fromEntries(rows.filter((r) => r.k in DEFAULT_SETTINGS).map((r) => [r.k, json(r.v, null)]))
  return { ...DEFAULT_SETTINGS, ...saved } as Settings
}

/** 產生下一個流水號，例如 C020、T013、S1150401 */
export async function nextId(
  db: Db,
  table: 'courses' | 'teachers' | 'students' | 'subjects',
  sbx: string,
  prefix: string,
  width: number,
) {
  const rows = await q<{ id: string }>(
    db,
    `SELECT id FROM ${table} WHERE sandbox_id = ? AND id LIKE ? ORDER BY CHAR_LENGTH(id) DESC, id DESC LIMIT 1 FOR UPDATE`,
    [sbx, prefix + '%'],
  )
  const n = rows[0] ? parseInt(rows[0].id.slice(prefix.length), 10) + 1 : 1
  return prefix + String(n).padStart(width, '0')
}
