// 排課規則：純函式，前端即時顯示、後端寫入前驗證都用同一份
import {
  CLASS_MIN,
  DAYS,
  LEVELS,
  NO_LEVEL,
  SLOT_CODES,
  SLOTS,
  TOUR_SLOT_CODES,
  TOUR_SLOTS,
  WISH_NAMES,
  type CourseType,
  type Program,
  type SubjectKind,
} from './constants'
import type { Conflict, Course, ForcedSlot, Repeat, Room, Settings, Student, Teacher, Term } from './types'

type Slotted = Pick<Course, 'days' | 'start' | 'dur'>

/* ---------- 時間與文字 ---------- */

/** 開始整點落在第幾時段（1–4） */
export const slotOf = (h: number) => (h < 10 ? 1 : h < 12 ? 2 : h < 15 ? 3 : 4)

/** 08:00 */
export const hs = (h: number) => String(h).padStart(2, '0') + ':00'
/** 上午08:00 */
export const hl2 = (h: number) =>
  (h < 12 ? '上午' : h === 12 ? '中午' : '下午') + String(h > 12 ? h - 12 : h).padStart(2, '0') + ':00'

export const slotName = (n: number) => {
  const [a, b] = SLOTS[n - 1]!
  return `時段${n}（${hs(a)}–${hs(b)}）`
}
/** 某個類別可以選的上課時段 */
export const slotsOf = (p: Program) => (p === 'tour' ? TOUR_SLOTS : SLOTS)
export const slotCodesOf = (p: Program) => (p === 'tour' ? TOUR_SLOT_CODES : SLOT_CODES)
/** 編號時段 → 開始整點 */
export const slotStart = (code: string, p: Program = 'reg') =>
  p === 'tour' ? (code === '3' ? 13 : 9) : (SLOTS[Number(code) - 1]?.[0] ?? 8)
/** 時段1 */
export const slotTag = (code: string) => '時段' + code
/** 時段1　上午 08–10 */
export const slotLabel = (code: string, p: Program = 'reg') => `${slotTag(code)}　${slotCodesOf(p)[code] ?? ''}`
export const levelName = (l: string) => (l === NO_LEVEL ? '不分級' : l && l !== '—' ? l + '級' : '尚未判定')

/** 週一至週五／週二、週四 */
export function daysName(days: number[]) {
  const l = [...new Set(days)].sort((a, b) => a - b)
  if (!l.length) return ''
  return l.length > 2 && l[l.length - 1]! - l[0]! === l.length - 1
    ? DAYS[l[0]! - 1]! + '至' + DAYS[l[l.length - 1]! - 1]!
    : '週' + l.map((d) => DAYS[d - 1]!.slice(1)).join('、')
}
export const timeRange = (c: Pick<Course, 'start' | 'dur'>) => `${hs(c.start)}–${hs(c.start + c.dur)}`
/** 週一至週五 08:00–10:00 */
export const courseTime = (c: Slotted) => `${daysName(c.days)} ${timeRange(c)}`
/** 每週四 15:00–17:00（一天的課加「每」） */
export const timeLabel = (c: Slotted) => (c.days.length > 1 ? '' : '每') + courseTime(c)

/** 每週上課總時數 */
export const weeklyHours = (c: Pick<Course, 'days' | 'dur'>) => c.dur * c.days.length

const slash = (d: string) => d.replaceAll('-', '/')
export const DEFAULT_REPEAT: Repeat = { rule: '每週', until: null, count: null }
/** 重複設定的說明文字；沒有指定結束日時跟著季別行事曆 */
export function repeatText(r: Repeat, term?: Pick<Term, 'end' | 'weeks'>) {
  if (r.rule === '不重複') return '不重複'
  if (r.count) return `${r.rule}重複，共 ${r.count} 次`
  if (r.until) return `${r.rule}重複，至 ${slash(r.until)}`
  return term ? `${r.rule}重複，至 ${slash(term.end)}（共 ${term.weeks} 週）` : `${r.rule}重複`
}

/* ---------- 季別 ---------- */

export const termsOverlap = (a: Pick<Term, 'start' | 'end'>, b: Pick<Term, 'start' | 'end'>) =>
  a.start <= b.end && b.start <= a.end
export const programOf = (terms: Term[], id: string): Program => terms.find((t) => t.id === id)?.program ?? 'reg'
export const currentTerm = (terms: Term[]) => terms.find((t) => t.state === 'current') ?? terms[0]!
/** 同類別的下一季（依開課日） */
export const followingTerm = (terms: Term[], id: string) => {
  const cur = terms.find((t) => t.id === id)
  if (!cur) return null
  return (
    terms
      .filter((t) => t.program === cur.program && t.start > cur.start)
      .sort((a, b) => (a.start < b.start ? -1 : 1))[0] ?? null
  )
}
/** 2026/12/07–2027/02/19・共 10 週 */
export const termRange = (t: Term) =>
  `${slash(t.start)}–${t.start.slice(0, 4) === t.end.slice(0, 4) ? slash(t.end).slice(5) : slash(t.end)}・共 ${t.weeks} 週`

const dayMs = 864e5
const utc = (d: string) => Date.parse(d + 'T00:00:00Z')
/** 學期第幾週（以開課日那一週的週一起算）；日期都用 YYYY-MM-DD */
export function weekNo(date: string, start: string) {
  const s = utc(start)
  const mon = s - ((new Date(s).getUTCDay() + 6) % 7) * dayMs
  return Math.floor((utc(date) - mon) / (7 * dayMs)) + 1
}
/** 這門課在某一天有沒有上課（季別起訖＋上課日＋重複設定） */
export function occursOn(c: Pick<Course, 'days' | 'repeat'>, date: string, term: Pick<Term, 'start' | 'end'>) {
  if (date < term.start || date > (c.repeat.until && c.repeat.until < term.end ? c.repeat.until : term.end))
    return false
  const dow = ((new Date(utc(date)).getUTCDay() + 6) % 7) + 1
  if (!c.days.includes(dow)) return false
  const w = weekNo(date, term.start)
  if (c.repeat.rule === '每兩週' && w % 2 === 0) return false
  if (c.repeat.rule === '不重複') return w === 1
  return !c.repeat.count || (c.repeat.rule === '每兩週' ? Math.ceil(w / 2) : w) <= c.repeat.count
}

/* ---------- 班別代碼 ---------- */

/** 課程編號，例如 A101：級數＋時段＋平行班序號 */
export const courseNo = (lv: string, slot: number, sec?: number) =>
  lv && lv !== '—' ? `${lv}${slot}0${sec || 1}` : '—'

type Derived = Pick<Course, 'slot' | 'sec' | 'grp' | 'code'>
/** 同一組平行班的條件：同季、同時段、同級數；選修和遊學團另外看上課日 */
const groupKey = (c: Pick<Course, 'term' | 'type' | 'level' | 'days' | 'start'>) =>
  [
    c.term,
    c.type === '選修' || c.level === NO_LEVEL ? c.days.join('') : 'wk',
    slotOf(c.start),
    c.type === '選修' ? '選修' : c.level,
  ].join('|')

/** 重新編碼：A 級第 1 時段 → A1；同組有兩班以上時加序號 A1-1、A1-2。回傳新陣列。 */
export function recode<T extends Omit<Course, keyof Derived>>(list: T[]): (T & Derived)[] {
  const groups = new Map<string, T[]>()
  for (const c of list) {
    const k = groupKey(c)
    const g = groups.get(k)
    if (g) g.push(c)
    else groups.set(k, [c])
  }
  const out = new Map<string, T & Derived>()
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

/* ---------- 衝堂 ---------- */

/** 兩門課共同的上課日 */
export const sharedDays = (a: Pick<Course, 'days'>, b: Pick<Course, 'days'>) => a.days.filter((d) => b.days.includes(d))
/** 星期、時間有重疊 */
export const overlap = (a: Slotted, b: Slotted) =>
  a.start < b.start + b.dur && b.start < a.start + a.dur && sharedDays(a, b).length > 0

/** 同一季，或不同類別但日期重疊（教師、教室共用） */
const sameTime = (terms: Term[]) => {
  const m = new Map(terms.map((t) => [t.id, t]))
  return (a: string, b: string) => {
    if (a === b) return true
    const x = m.get(a)
    const y = m.get(b)
    return !!x && !!y && termsOverlap(x, y)
  }
}

/** 教室／教師／學生三種重複；不同類別只比對教師與教室 */
export function conflicts(list: Course[], terms: Term[] = []): Conflict[] {
  const near = sameTime(terms)
  const out: Conflict[] = []
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i]!
      const b = list[j]!
      if (!overlap(a, b) || !near(a.term, b.term)) continue
      const x = a.term === b.term ? {} : { cross: true }
      if (a.room && a.room === b.room) out.push({ a, b, kind: '教室重複', ...x })
      if (a.teacher && a.teacher === b.teacher) out.push({ a, b, kind: '教師重複', ...x })
      if (a.term !== b.term) continue
      const shared = a.students.filter((s) => b.students.includes(s))
      if (shared.length) out.push({ a, b, kind: '學生重複', who: shared })
    }
  return out
}

/** 有衝突的課程 id 集合 */
export const conflictIds = (list: Conflict[]) => new Set(list.flatMap((x) => [x.a.id, x.b.id]))

/** 「請忽略」用的識別碼：兩門課的時間、教師、教室都沒變才算同一則提醒 */
export const conflictKey = (x: Conflict) => {
  const sig = (c: Course) => [c.id, c.days.join(''), c.start, c.dur].join('.')
  const what = x.kind === '教室重複' ? x.a.room : x.kind === '教師重複' ? x.a.teacher : (x.who ?? []).join('.')
  return ['cf', x.kind, sig(x.a), sig(x.b), what].join('|').slice(0, 180)
}
/** 週一至週五 13:00 A3、B3（教室重複） */
export const conflictLabel = (x: Conflict) =>
  `${daysName(sharedDays(x.a, x.b))} ${hs(Math.max(x.a.start, x.b.start))} ${x.a.code}、${x.b.code}（${x.kind}）`

/** 換到這個時段時，教師、教室各會撞到哪些課 */
export function moveHits(c: Course, t: Slotted, courses: Course[], terms: Term[] = []) {
  const near = sameTime(terms)
  const at = courses.filter((x) => x.id !== c.id && overlap(x, t) && near(x.term, c.term))
  return {
    at,
    teacher: at.filter((x) => c.teacher && x.teacher === c.teacher),
    room: at.filter((x) => c.room && x.room === c.room),
  }
}

/** 移動／調整時段後會撞到的課（訊息清單，空陣列表示沒問題） */
export function moveConflicts(
  c: Course,
  t: Slotted,
  courses: Course[],
  terms: Term[] = [],
  teacherName: (id: string) => string = (id) => id,
): string[] {
  const { at, teacher, room } = moveHits(c, t, courses, terms)
  return at.flatMap((x) => {
    const r: string[] = []
    if (teacher.includes(x)) r.push(`教師 ${teacherName(c.teacher)} 在 ${courseTime(x)} 已有 ${x.code}`)
    if (room.includes(x)) r.push(`教室 ${c.room} 在 ${courseTime(x)} 已被 ${x.code} 使用`)
    return r
  })
}

/* ---------- 人數、時數 ---------- */

/** 教師在某一季的每週時數：該季＋同期間其他類別的課＋系統外的授課 */
export function teacherHours(t: Pick<Teacher, 'id' | 'extra'>, courses: Course[], term: string, terms: Term[] = []) {
  const near = sameTime(terms)
  return (
    t.extra + courses.filter((c) => c.teacher === t.id && near(c.term, term)).reduce((a, c) => a + weeklyHours(c), 0)
  )
}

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
/** 小班人數不足 6 人（遊學團不檢查） */
export const lowClass = (c: Pick<Course, 'type' | 'students' | 'level'>) =>
  c.type === '小班' && c.level !== NO_LEVEL && c.students.length > 0 && c.students.length < CLASS_MIN

/* ---------- 教師、學生條件 ---------- */

/** 老師可不可以教這一級：選修和遊學團不看級數 */
export const canTeach = (t: Pick<Teacher, 'lv'>, level: string) =>
  level === '—' || level === NO_LEVEL || t.lv.includes(level)

/** 志願名次：0–4 為第一到第五志願；其他志願 5；沒選 null；無回應 undefined */
/** 這種課要從哪一類的課程名稱選 */
export const subjectKind = (type: CourseType, program: Program): SubjectKind =>
  type === '選修' ? 'elective' : program === 'tour' ? 'tour' : 'lang'

export function wishRank(t: Pick<Teacher, 'wishes' | 'others'>, subject: string): number | null | undefined {
  if (!t.wishes) return undefined
  const i = t.wishes.indexOf(subject)
  return i >= 0 ? i : t.others.includes(subject) ? 5 : null
}

/** 志願的檢查規則：老師送出、管理者代填、批次編輯共用；沒問題回傳空字串 */
export function wishError(wishes: string[], others: string[], lv?: string[], must = false) {
  const dup = others.find((v, i) => others.indexOf(v) !== i)
  if (dup) return `「其他」志願有重複的課程：${dup}`
  const same = others.find((v) => wishes.includes(v))
  if (same) return `「${same}」已經是${WISH_NAMES[wishes.indexOf(same)]}，不用再填到「其他」`
  if (must && !wishes.length && !others.length) return '請至少填寫一個志願'
  if (must && lv && !lv.length) return '請至少勾選一個可授課級數'
  return ''
}

/** 測驗分數對應的級數：A 200–299、B 300–399 … */
export const scoreLevel = (v: number) => LEVELS[Math.max(0, Math.min(LEVELS.length - 1, Math.floor((v - 200) / 100)))]!

/** 學生的「必排時段」是否與課程時間相符 */
export function forcedOk(forced: ForcedSlot | null, start: number) {
  if (!forced) return true
  const m = forced.slot.match(/(\d\d):00–(\d\d):00/)
  return m ? start >= Number(m[1]) && start < Number(m[2]) : true
}
/** 開始時間是不是落在學生填的編號時段 */
export const prefFits = (code: string, start: number, p: Program = 'reg') => {
  const s = slotStart(code, p)
  return start >= s && start < s + (p === 'tour' ? 3 : 2)
}

/** 學生排課提醒（排入、換班、換時間共用） */
export interface StudentIssue {
  id: string
  name: string
  kind: '同時段衝堂' | '重複排班' | '必排時段不符' | '意願時段不符' | '級數不符'
  detail: string
  hard: boolean
  key: string
}
export function studentIssues(
  students: Student[],
  target: Slotted & { exclude?: string[] },
  courses: Course[],
  o: {
    term: string
    program?: Program
    /** 換時間：原本的開始整點 */
    fromStart?: number
    /** 不檢查「已在其他班」 */
    skipOther?: boolean
    /** 換班：檢查意願時段 */
    checkPref?: boolean
    level?: string
  },
): StudentIssue[] {
  const p = o.program ?? 'reg'
  const ex = new Set(target.exclude ?? [])
  const at = target.days.join('') + '-' + target.start
  return students.flatMap((s) => {
    const rows: StudentIssue[] = []
    const add = (kind: StudentIssue['kind'], detail: string, key: string, hard = false) =>
      rows.push({
        id: s.id,
        name: `${s.zh}（${s.en}）`,
        kind,
        detail,
        hard,
        key: ['s', s.id, kind, key].join('|').slice(0, 180),
      })
    const mine = courses.filter((c) => c.term === o.term && !ex.has(c.id) && c.students.includes(s.id))
    const hit = mine.filter((c) => overlap(c, target))
    hit.forEach((c) => add('同時段衝堂', `${courseTime(c)} 已在 ${c.code} ${c.name}`, c.id + at, true))
    if (!o.skipOther) {
      const other = mine.filter((c) => !hit.includes(c))
      if (other.length)
        add(
          '重複排班',
          `已在 ${other.map((c) => `${c.code} ${c.name}（${courseTime(c)}）`).join('、')}`,
          other.map((c) => c.id).join() + at,
        )
    }
    if (s.forced && !forcedOk(s.forced, target.start))
      add('必排時段不符', `必排 ${s.forced.slot}，${s.forced.why}`, at, true)
    else {
      const fits = prefFits(s.code, target.start, p)
      const moved = o.fromStart !== undefined && prefFits(s.code, o.fromStart, p)
      if (!fits && (o.checkPref || moved))
        add('意願時段不符', `填的時段是 ${slotTag(s.code)} ${slotCodesOf(p)[s.code] ?? ''}`, at)
    }
    if (o.level && s.level !== '—' && s.level !== o.level)
      add('級數不符', `學生是 ${levelName(s.level)}，班級是 ${levelName(o.level)}`, o.level)
    return rows
  })
}

/** 學生編班狀態 */
export const placement = (s: Pick<Student, 'id' | 'type' | 'level'>, courses: Course[], term: string) =>
  courses.some((c) => c.term === term && c.students.includes(s.id))
    ? '已編班'
    : s.type === 'new' && s.level === '—'
      ? '待分級'
      : '未編班'

/** 志願收集是否開放中 */
export const wishCollecting = (s: Pick<Settings, 'wishOpen' | 'wishEnd'>, today: string) =>
  s.wishOpen && s.wishEnd >= today

/* ---------- 時段意願與開班 ---------- */

/** 判定前先用系統建議級數估算 */
export const planLevel = (s: Pick<Student, 'level' | 'sug'>) => (s.level !== '—' ? s.level : s.sug)
export const planKey = (term: string, level: string, code: string) => [term, level, code].join('|')

export interface PlanRow {
  code: string
  /** 填這個時段的學生；from 時段併入的學生 */
  own: Student[]
  merged: Student[]
  from: string[]
  /** 決定：'' 未決定、'x' 不開班、'm2' 併入時段2、'3' 共開 3 班 */
  decision: string
  open: Course[]
  /** 建議班數；0 無人、-1 人數偏少建議合併 */
  suggest: number
  /** 還要再開幾班 */
  need: number
}
export function planRow(
  level: string,
  code: string,
  d: { students: Student[]; courses: Course[]; term: string; decisions: Record<string, string>; size: number },
): PlanRow {
  const dec = (c: string) => d.decisions[planKey(d.term, level, c)] ?? ''
  const want = (c: string) => d.students.filter((s) => s.active && planLevel(s) === level && s.code === c)
  const from = Object.keys(SLOT_CODES).filter((c) => dec(c) === 'm' + code)
  const own = want(code)
  const merged = from.flatMap(want)
  const total = own.length + merged.length
  const decision = dec(code)
  const open = d.courses.filter(
    (c) => c.term === d.term && c.type !== '選修' && c.level === level && c.start === slotStart(code),
  )
  return {
    code,
    own,
    merged,
    from,
    decision,
    open,
    suggest: total === 0 ? 0 : total < 5 ? -1 : Math.ceil(total / d.size),
    need: /^\d$/.test(decision) ? Math.max(0, Number(decision) - open.length) : 0,
  }
}

/* ---------- 自動分配下一季 ---------- */

/** 一季升一級（I 級為最高） */
export const nextLevel = (l: string) =>
  (LEVELS as readonly string[]).includes(l)
    ? LEVELS[Math.min(LEVELS.length - 1, LEVELS.indexOf(l as (typeof LEVELS)[number]) + 1)]!
    : l
/** 下一季班別代碼：升一級、時段不變（A1 → B1、A1-2 → B1-2） */
export const nextCode = (c: Pick<Course, 'level' | 'slot' | 'grp' | 'sec'>) =>
  nextLevel(c.level) + c.slot + (c.grp ? '-' + c.sec : '')

export type NextTermScope = 'structure' | 'teacher' | 'students'
export type StudentPlanStatus = '自動分配' | '待確認續讀' | '不續讀' | '建議重新分級' | '待確認' | '送智慧分班'
export interface NextTermPlan {
  map: { src: Course; code: string; level: string; teacher: string | null }[]
  /** full：志願時段都額滿或沒有開班，還沒排進班級；rank：排到第幾志願時段（0 = 沒有填志願序） */
  stu: {
    s: Student
    to: string
    st: StudentPlanStatus
    why: string
    srcId: string | null
    full: boolean
    rank: number
  }[]
  /** 來源課程 id → 編入的學生；放不下的留在 wait（未編班） */
  seats: Record<string, string[]>
  wait: string[]
}
export interface NextTermOptions {
  scope: NextTermScope
  autoAssign?: boolean
  regradeGap?: boolean
  /** 手動改分配的班別代碼、已按「確認分配」的學生 */
  studentTo?: Record<string, string>
  confirmed?: string[]
  /** 第 3 步調整的教室（影響容納人數） */
  roomCap?: (courseId: string) => number
}

/** 依本季課程與學生狀態，產生下一季班別對照、學生分配與座位 */
export function planNextTerm(courses: Course[], students: Student[], term: string, o: NextTermOptions): NextTermPlan {
  const { scope, autoAssign = true, regradeGap = true, studentTo = {} } = o
  const ok = new Set(o.confirmed ?? [])
  const src = courses.filter((c) => c.term === term && c.type !== '選修')
  const map = src.map((c) => ({
    src: c,
    code: nextCode(c),
    level: nextLevel(c.level),
    teacher: scope === 'structure' ? null : c.teacher || null,
  }))
  /** 填了時段志願序的學生 → 依序想去的班別代碼 */
  const want = new Map<string, string[]>()
  const stu = students
    .filter((s) => s.active)
    .map((s): NextTermPlan['stu'][number] => {
      const own = src.find((x) => x.students.includes(s.id))
      const up = `${levelName(s.level)} → ${levelName(nextLevel(s.level))}`
      let to: string
      let st: StudentPlanStatus
      let why: string
      // 續讀調查填的時段志願序；手動改過班別就不看
      let prefs = s.prefs
      let base = nextLevel(s.level)
      // 本季新生交了續讀調查，下一季就是舊生
      if (s.type === 'cont' || (s.type === 'new' && own && s.renew !== '—')) {
        to = own ? nextCode(own) : nextLevel(s.level) + s.code
        if (s.renew === '確定續讀') [st, why] = ['自動分配', `確定續讀・${up}${prefs.length ? '' : '（保留原時段）'}`]
        else if (s.renew === '未回覆') [st, why] = ['待確認續讀', '尚未回覆是否續讀，確認後才自動分配']
        else [st, to, why] = ['不續讀', '—', '學生表示不續讀']
      } else if (s.type === 'ret') {
        const re = regradeGap && s.gap >= 2
        if (re) base = s.level
        to = base + s.code
        st = re ? '建議重新分級' : '待確認'
        why = `最近 ${s.hist[0]?.[0] ?? '—'} ${levelName(s.level)}，空 ${s.gap} 季${re ? '，暫不升級' : '，升一級'}`
      } else if (own) {
        to = nextCode(own)
        st = '待確認續讀'
        why = `本季新生已編入 ${own.code}，續讀確認後升 ${levelName(nextLevel(own.level))}`
      } else [to, st, why] = ['—', '送智慧分班', '新生尚未分級，依分級測驗判定']
      if (to === '—') prefs = []
      // 第一志願就是原本的時段時，優先留在原班
      const at = (code: string) =>
        own && own.level === s.level && String(own.slot) === code && nextLevel(own.level) === base
          ? nextCode(own)
          : base + code
      if (prefs.length) to = at(prefs[0]!)
      if (!autoAssign && st === '自動分配') st = '待確認'
      if (to !== '—' && ok.has(s.id)) {
        st = '自動分配'
        why += '・已人工確認'
      }
      const moved = studentTo[s.id]
      if (to !== '—' && moved && moved !== to) {
        to = moved
        prefs = []
        why += '・手動調整'
      }
      if (prefs.length) want.set(s.id, prefs.map(at))
      return { s, to, st, why, srcId: own && nextCode(own) === to ? own.id : null, full: false, rank: 0 }
    })
  const plan: NextTermPlan = { map, stu, seats: Object.fromEntries(map.map((m) => [m.src.id, []])), wait: [] }
  if (scope !== 'students') return plan
  const cap = new Map(map.map((m) => [m.src.id, Math.min(m.src.cap, o.roomCap?.(m.src.id) ?? Infinity)]))
  const free = (id: string) => plan.seats[id]!.length < cap.get(id)!
  /** 這個代碼裡還有名額、人數最少的班；A1 會看 A1-1、A1-2…，A1-2 只看那一班 */
  const pick = (code: string) =>
    map
      .filter((m) => (code.includes('-') ? m.code === code : m.code.split('-')[0] === code) && free(m.src.id))
      .sort((a, b) => plan.seats[a.src.id]!.length - plan.seats[b.src.id]!.length)[0]
  const auto = stu.filter((x) => x.st === '自動分配')
  const full = (x: (typeof stu)[number]) => {
    x.full = true
    plan.wait.push(x.s.id)
  }

  // 1. 先排第一志願（沒填志願序的就是原本的時段）：原班學生直接帶到對應的新班
  const later = new Set<(typeof stu)[number]>()
  for (const x of auto) {
    if (!x.srcId) continue
    if (free(x.srcId)) {
      plan.seats[x.srcId]!.push(x.s.id)
      if (want.has(x.s.id)) x.rank = 1
    } else if (want.has(x.s.id)) later.add(x)
    else full(x)
  }
  // 2. 其餘依志願序一輪一輪排：所有人的第一志願排完，才排第二志願；同一輪依報名時間先後
  const rest = auto
    .filter((x) => !x.srcId || later.has(x))
    .sort((a, b) => Number(want.has(b.s.id)) - Number(want.has(a.s.id)) || a.s.enroll.localeCompare(b.s.enroll))
  const done = new Set<string>()
  for (let round = 0; round < 4; round++)
    for (const x of rest) {
      const codes = want.get(x.s.id) ?? [x.to]
      const code = codes[round]
      if (!code || done.has(x.s.id)) continue
      // 原班額滿時，同時段的其他班也可以
      const m = pick(code) ?? (want.has(x.s.id) ? pick(code.split('-')[0]!) : undefined)
      if (!m) continue
      plan.seats[m.src.id]!.push(x.s.id)
      done.add(x.s.id)
      if (!want.has(x.s.id)) continue
      x.to = m.code
      x.rank = round + 1
      if (round) x.why += `・前 ${round} 個志願額滿或沒有開班`
    }
  for (const x of rest) if (!done.has(x.s.id)) full(x)
  return plan
}

/**
 * 把還沒編班的學生排進剩下的名額：同級數、同編號時段、已經開的小班課程，依報名時間先後，選人數最少的班。
 * 舊生先照志願排完，新生分批匯入後再用這個補進去。
 */
export function fillSeats(courses: Course[], students: Student[], rooms: Pick<Room, 'id' | 'cap'>[], term: string) {
  const open = courses.filter((c) => c.term === term && c.type !== '選修')
  const placed = new Set(open.flatMap((c) => c.students))
  const seats = new Map(open.map((c) => [c.id, [...c.students]]))
  const cap = (c: Course) => Math.min(c.cap, rooms.find((r) => r.id === c.room)?.cap ?? Infinity)
  const added: { course: Course; student: Student }[] = []
  const none: Student[] = []
  const ready = students.filter((s) => s.active && !placed.has(s.id) && s.level !== '—')
  for (const s of [...ready].sort((a, b) => a.enroll.localeCompare(b.enroll))) {
    const c = open
      .filter((c) => c.level === s.level && prefFits(s.code, c.start) && seats.get(c.id)!.length < cap(c))
      .filter((c) => forcedOk(s.forced, c.start))
      .sort((a, b) => seats.get(a.id)!.length - seats.get(b.id)!.length)[0]
    if (c) {
      seats.get(c.id)!.push(s.id)
      added.push({ course: c, student: s })
    } else none.push(s)
  }
  return { added, none, ungraded: students.filter((s) => s.active && !placed.has(s.id) && s.level === '—').length }
}

/**
 * 學生申請調整時段時，找可以直接轉入的班：同一季、同級數、非選修、已發布、在申請的時段、還有名額。
 * 有好幾班時選人數最少的；找不到回傳 null（同意後只標記必排，排課時再安排）。
 */
export function findTransferCourse(
  courses: Course[],
  student: { id: string; level: string },
  wantCode: string,
  term: string,
) {
  const ok = courses.filter(
    (c) =>
      c.term === term &&
      c.status === '正常' &&
      c.type !== '選修' &&
      c.level === student.level &&
      c.start === slotStart(wantCode) &&
      !c.students.includes(student.id) &&
      c.students.length < c.cap,
  )
  return ok.sort((a, b) => a.students.length - b.students.length || (a.id < b.id ? -1 : 1))[0] ?? null
}
