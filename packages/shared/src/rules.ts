// 排課規則：純函式，前端即時顯示、後端寫入前驗證都用同一份
import { DAYS, LEVELS, SLOTS } from './constants'
import type { Conflict, Course, ForcedSlot, Room, Student, Teacher } from './types'

type Slotted = Pick<Course, 'day' | 'start' | 'dur'>

/** 開始整點落在第幾時段（1–4） */
export const slotOf = (h: number) => (h < 10 ? 1 : h < 12 ? 2 : h < 15 ? 3 : 4)

export const slotName = (n: number) => {
  const [a, b] = SLOTS[n - 1]!
  return `時段${n}（${String(a).padStart(2, '0')}:00–${b}:00）`
}

/** 上午:08:00 */
export const hl = (h: number) =>
  (h < 12 ? '上午' : h === 12 ? '中午' : '下午') + ':' + String(h > 12 ? h - 12 : h).padStart(2, '0') + ':00'
/** 上午08:00 */
export const hl2 = (h: number) =>
  (h < 12 ? '上午' : h === 12 ? '中午' : '下午') + String(h > 12 ? h - 12 : h).padStart(2, '0') + ':00'
/** 08:00 */
export const hs = (h: number) => String(h).padStart(2, '0') + ':00'

export const timeLabel = (c: Slotted) =>
  `每${DAYS[c.day - 1]}${hl(c.start).replace(':', '')}-${hl(c.start + c.dur).replace(':', '')}`

export const overlap = (a: Slotted, b: Slotted) =>
  a.day === b.day && a.start < b.start + b.dur && b.start < a.start + a.dur

/** 課程編號，例如 A101 */
export const courseNo = (lv: string, slot: number, sec?: number) =>
  lv && lv !== '—' ? `${lv}${slot}0${sec || 1}` : '—'

/**
 * 重新編碼：同學期、同星期、同時段、同級數 → 平行班，以 -1、-2 區分。
 * 回傳新陣列，不改動傳入的物件。
 */
export function recode<T extends Omit<Course, 'slot' | 'sec' | 'grp' | 'code'>>(
  list: T[],
): (T & Pick<Course, 'slot' | 'sec' | 'grp' | 'code'>)[] {
  const groups = new Map<string, T[]>()
  for (const c of list) {
    const k = [c.term, c.day, slotOf(c.start), c.type === '選修' ? '選修' : c.level].join('|')
    const g = groups.get(k)
    if (g) g.push(c)
    else groups.set(k, [c])
  }
  const out = new Map<string, T & Pick<Course, 'slot' | 'sec' | 'grp' | 'code'>>()
  for (const [k, l] of groups) {
    const sorted = [...l].sort((a, b) => (a.id < b.id ? -1 : 1))
    sorted.forEach((c, i) => {
      const slot = slotOf(c.start)
      out.set(c.id, {
        ...c,
        slot,
        sec: i + 1,
        grp: sorted.length > 1 ? k : null,
        code: (c.type === '選修' ? '選修' : c.level + slot) + (sorted.length > 1 ? '-' + (i + 1) : ''),
      })
    })
  }
  return list.map((c) => out.get(c.id)!)
}

/** 同學期內，教室／教師／學生三種重複 */
export function conflicts(list: Course[]): Conflict[] {
  const out: Conflict[] = []
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i]!
      const b = list[j]!
      if (a.term !== b.term || !overlap(a, b)) continue
      if (a.room === b.room) out.push({ a, b, kind: '教室重複' })
      if (a.teacher === b.teacher) out.push({ a, b, kind: '教師重複' })
      const shared = a.students.filter((x) => b.students.includes(x))
      if (shared.length) out.push({ a, b, kind: '學生重複', who: shared })
    }
  return out
}

/** 有衝突的課程 id 集合 */
export const conflictIds = (list: Course[]) => {
  const s = new Set<string>()
  for (const x of conflicts(list)) {
    s.add(x.a.id)
    s.add(x.b.id)
  }
  return s
}

/** 教師本週時數（含系統外的時數） */
export const teacherHours = (t: Pick<Teacher, 'id' | 'extra'>, courses: Course[]) =>
  t.extra + courses.filter((c) => c.teacher === t.id).reduce((a, c) => a + c.dur, 0)

export type TeacherState = {
  label: '上限警示' | '接近上限' | '正常'
  color: string
  bg: string
  key: 'over' | 'near' | 'ok'
}
export function teacherState(hours: number, base: number): TeacherState {
  if (hours > base) return { label: '上限警示', color: '#b83a2e', bg: '#fbe6e3', key: 'over' }
  if (hours >= base - 1) return { label: '接近上限', color: '#b7770f', bg: '#f8eedc', key: 'near' }
  return { label: '正常', color: '#28737d', bg: '#e3efee', key: 'ok' }
}

/** 行事曆色塊熱度：選修 el；人數比 <50% g、<85% o、其餘 r */
export function heat(c: Pick<Course, 'type' | 'students' | 'cap'>): 'el' | 'g' | 'o' | 'r' {
  if (c.type === '選修') return 'el'
  const r = c.students.length / c.cap
  return r < 0.5 ? 'g' : r < 0.85 ? 'o' : 'r'
}

/** 學生數超過教室容納 */
export const overCap = (c: Pick<Course, 'type' | 'students'>, room?: Pick<Room, 'cap'>) =>
  c.type !== '選修' && !!room && c.students.length > room.cap

/** 移動／調整時段後會撞到的課（訊息清單，空陣列表示沒問題） */
export function moveConflicts(
  c: Course,
  day: number,
  start: number,
  dur: number,
  courses: Course[],
  teacherName: (id: string) => string = (id) => id,
): string[] {
  return courses
    .filter(
      (x) => x.id !== c.id && x.term === c.term && x.day === day && x.start < start + dur && start < x.start + x.dur,
    )
    .flatMap((x) => {
      const r: string[] = []
      if (x.teacher === c.teacher) r.push(`教師 ${teacherName(c.teacher)} 已有 ${x.code}`)
      if (x.room === c.room) r.push(`教室 ${c.room} 已被 ${x.code} 使用`)
      const st = c.students.filter((id) => x.students.includes(id))
      if (st.length) r.push(`${st.length} 位學生已在 ${x.code} 上課`)
      return r
    })
}

/** 學生的「必排時段」是否與課程時間相符 */
export function forcedOk(forced: ForcedSlot | null, start: number) {
  if (!forced) return true
  const f = forced.slot
  if (f.startsWith('上午')) return start < 12 && (!f.includes('08:00–10:00') || start < 10)
  if (f.startsWith('下午')) return start >= 13 && start < 15
  return true
}

/** 教師在某時段是否有空（依可上課時段表） */
export const teacherAvailable = (t: Pick<Teacher, 'avail'>, day: number, start: number, dur: number) =>
  Array.from({ length: dur }, (_, i) => `${day}-${start + i}`).every((k) => t.avail.includes(k))

/** 學期第幾週（以週一為一週開始） */
export function weekNo(date: Date, termStart: Date) {
  const ms = date.getTime() - termStart.getTime()
  return Math.floor(ms / (7 * 864e5)) + 1
}

/* ---------- 自動分配下一季 ---------- */

/** 一季升一級（H 級為最高） */
export const nextLevel = (l: string) =>
  (LEVELS as readonly string[]).includes(l)
    ? LEVELS[Math.min(LEVELS.length - 1, LEVELS.indexOf(l as (typeof LEVELS)[number]) + 1)]!
    : l
/** 下一季班別代碼：升一級、保留時段與平行班序號 */
export const nextCode = (c: Pick<Course, 'level' | 'slot' | 'grp' | 'sec'>) =>
  nextLevel(c.level) + c.slot + (c.grp ? '-' + c.sec : '')

export type NextTermScope = 'structure' | 'teacher' | 'students'
export type StudentPlanStatus = '自動分配' | '待確認續讀' | '不續讀' | '建議重新分級' | '待確認' | '送智慧分班'
export interface NextTermPlan {
  map: { src: Course; code: string; level: string; teacher: string | null }[]
  stu: { s: Student; to: string; st: StudentPlanStatus; why: string }[]
}

/** 依本季課程與學生狀態，產生下一季班別對照與學生分配預覽 */
export function planNextTerm(courses: Course[], students: Student[], term: string, scope: NextTermScope): NextTermPlan {
  const src = courses.filter((c) => c.term === term && c.type !== '選修')
  const map = src.map((c) => ({
    src: c,
    code: nextCode(c),
    level: nextLevel(c.level),
    teacher: scope === 'structure' ? null : c.teacher,
  }))
  const stu = students
    .filter((s) => s.active)
    .map((s): NextTermPlan['stu'][number] => {
      const c = src.find((x) => x.students.includes(s.id))
      if (s.type === 'cont') {
        const to = c ? nextCode(c) : nextLevel(s.level) + s.sec
        if (s.renew === '確定續讀')
          return { s, to, st: '自動分配', why: `確定續讀・${s.level}級 → ${nextLevel(s.level)}級（保留原時段）` }
        if (s.renew === '未回覆') return { s, to, st: '待確認續讀', why: '尚未回覆是否續讀，確認後才自動分配' }
        return { s, to: '—', st: '不續讀', why: '學生表示不續讀' }
      }
      if (s.type === 'ret') {
        const re = s.gap >= 2
        return {
          s,
          to: re ? s.level + s.sec : nextLevel(s.level) + s.sec,
          st: re ? '建議重新分級' : '待確認',
          why: `最近 ${s.hist[0] ? s.hist[0][0] : '—'} ${s.level}級，空 ${s.gap} 季` + (re ? '，暫不升級' : '，升一級'),
        }
      }
      if (c)
        return {
          s,
          to: nextCode(c),
          st: '待確認續讀',
          why: `本季新生已編入 ${c.code}，續讀確認後升 ${nextLevel(c.level)}級`,
        }
      return { s, to: '—', st: '送智慧分班', why: '新生尚未分級，依分級測驗判定' }
    })
  return { map, stu }
}

/** 學生編班狀態 */
export const placement = (s: Pick<Student, 'id' | 'type'>, courses: Course[], term: string) =>
  courses.some((c) => c.term === term && c.students.includes(s.id)) ? '已編班' : s.type === 'new' ? '待分級' : '未編班'

/** 時段代碼（例如 231）→ 第幾節、哪幾天：第 2 碼是節次（對應 SLOTS），第 3 碼 1＝一三五、2＝二四 */
export function slotCodeInfo(code: string) {
  const slot = Number(code[1])
  const days = code[2] === '2' ? [2, 4] : [1, 3, 5]
  return { slot, days }
}

/**
 * 學生申請調整時段時，找可以直接轉入的班：本學期、同級數、非選修、已發布、在申請的時段、還有名額。
 * 有好幾班時選人數最少的；找不到回傳 null（同意後只標記必排，排課時再安排）。
 */
export function findTransferCourse(
  courses: Course[],
  student: { id: string; level: string },
  wantCode: string,
  term: string,
) {
  const { slot, days } = slotCodeInfo(wantCode)
  const ok = courses.filter(
    (c) =>
      c.term === term &&
      c.status === '正常' &&
      c.type !== '選修' &&
      c.level === student.level &&
      c.slot === slot &&
      days.includes(c.day) &&
      !c.students.includes(student.id) &&
      c.students.length < c.cap,
  )
  return ok.sort((a, b) => a.students.length - b.students.length || (a.id < b.id ? -1 : 1))[0] ?? null
}
