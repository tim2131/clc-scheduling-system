// 資料表列 ↔ 共用型別的轉換，以及常用的讀取
import { recode, type Course, type Room, type Settings, type Student, type Teacher } from '@sched/shared'
import { json, q, type Db, type Row } from '../db/pool'

export const DEFAULT_SETTINGS: Settings = {
  sort: 'enroll',
  sortCustomCont: true,
  idleMinutes: 15,
  nextTermPublished: false,
}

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
  extra: r.extra_hours as number,
  lv: json(r.levels, []),
  wishes: json(r.wishes, null),
  others: json(r.others, []),
  avail: json(r.avail, []),
  hist: json(r.history, []),
  active: !!r.active,
})

export const toStudent = (r: Row): Student => ({
  id: r.id as string,
  zh: r.zh as string,
  en: r.en as string,
  nat: r.nat as string,
  level: r.level as string,
  sec: r.sec as number,
  code: r.pref_code as string,
  type: r.type as Student['type'],
  gap: r.gap as number,
  special: r.special as string,
  enroll: r.enroll as string,
  pref: r.pref as string,
  forced: json(r.forced, null),
  notes: json(r.notes, []),
  tests: json(r.tests, { listen: 0, read: 0, total: 0 }),
  hours: r.hours as number,
  att: r.attendance as number,
  hist: json(r.history, []),
  judge: r.judge as string,
  sug: r.sug as string,
  active: !!r.active,
  entry: r.entry as string,
  renew: r.renew as string,
})

export async function loadRooms(db: Db, sbx: string) {
  return (await q(db, 'SELECT * FROM rooms WHERE sandbox_id = ? ORDER BY id', [sbx])).map(toRoom)
}
export async function loadTeachers(db: Db, sbx: string) {
  return (await q(db, 'SELECT * FROM teachers WHERE sandbox_id = ? ORDER BY id', [sbx])).map(toTeacher)
}
export async function loadStudents(db: Db, sbx: string) {
  return (await q(db, 'SELECT * FROM students WHERE sandbox_id = ? ORDER BY id', [sbx])).map(toStudent)
}

/** 讀取全部課程（含學生名單），並重新計算班別代碼 */
export async function loadCourses(db: Db, sbx: string): Promise<Course[]> {
  const rows = await q(db, 'SELECT * FROM courses WHERE sandbox_id = ? ORDER BY id', [sbx])
  const links = await q<{ course_id: string; student_id: string }>(
    db,
    'SELECT course_id, student_id FROM course_students WHERE sandbox_id = ? ORDER BY course_id, position, student_id',
    [sbx],
  )
  const byCourse = new Map<string, string[]>()
  for (const l of links) {
    const a = byCourse.get(l.course_id)
    if (a) a.push(l.student_id)
    else byCourse.set(l.course_id, [l.student_id])
  }
  return recode(
    rows.map((r) => ({
      id: r.id as string,
      term: r.term as string,
      type: r.type as Course['type'],
      name: r.name as string,
      level: r.level as string,
      day: r.day as number,
      start: r.start_hour as number,
      dur: r.duration as number,
      teacher: r.teacher_id as string,
      room: r.room_id as string,
      cap: r.cap as number,
      students: byCourse.get(r.id as string) ?? [],
      repeat: r.repeat_text as string,
      status: r.status as Course['status'],
    })),
  )
}

export async function loadSettings(db: Db, sbx: string): Promise<Settings> {
  const rows = await q<{ k: string; v: unknown }>(db, 'SELECT k, v FROM settings WHERE sandbox_id = ?', [sbx])
  const out: Settings = { ...DEFAULT_SETTINGS }
  for (const r of rows) out[r.k] = json(r.v, null)
  return out
}

/** 產生下一個流水號，例如 C020、T013、S1150401 */
export async function nextId(
  db: Db,
  table: 'courses' | 'teachers' | 'students',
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
