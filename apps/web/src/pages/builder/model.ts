// 建立／編輯課程的表單狀態與推導（不含畫面）
import {
  CLASS_MAX,
  fitRepeat,
  LEVELS,
  MAX_PARALLEL,
  NO_LEVEL,
  planKey,
  planRow,
  slotOf,
  slotStart,
  subjectKind,
  TOUR_MAX,
  WEEKDAYS,
  type Course,
  type CourseStatus,
  type CourseType,
  type Repeat,
} from '@sched/shared'
import { ymd } from '../../lib/date'
import type { Data } from '../../state/data'
import { CAL, monOf } from '../calendar/calendarUtil'

export interface Cls {
  id?: string
  teacher: string
  room: string
  students: string[]
  /** 原本的狀態；新加的班沒有 */
  st?: CourseStatus
}
export interface B {
  /** 編輯時：這一組平行班原本的課程 */
  editIds: string[]
  /** 從「時段意願與開班」帶進來 */
  plan: { level: string; code: string } | null
  /** 編輯前的課程名稱；新課程是空字串 */
  was: string
  /** 課程名稱：從管理者維護的清單選 */
  subject: string
  type: CourseType
  level: string
  days: number[]
  start: number
  dur: number
  rule: Repeat['rule']
  /** 開始日期，預設是開課日 */
  from: string
  endMode: 'until' | 'count'
  until: string
  count: number
  cap: number
  /** 同時段的班級，以及目前正在排的那一班 */
  classes: Cls[]
  active: number
  picks: string[]
  tf: { wish: string; type: string; level: boolean }
  rf: { eq: string[]; cap: number }
  sf: { level: string; nat: string; type: string; special: string; place: string; code: string; q: string }
}
export const ALL = '全部'
export const emptyClass = (): Cls => ({ teacher: '', room: '', students: [] })

export function newB(d: Data): B {
  const tour = d.program === 'tour'
  const level = tour ? NO_LEVEL : LEVELS[0]
  return {
    editIds: [],
    plan: null,
    was: '',
    subject: subjectsOf(d, '小班')[0] ?? '',
    type: '小班',
    level,
    days: [...WEEKDAYS],
    start: tour ? 9 : 10,
    dur: tour ? 3 : 2,
    rule: '每週',
    from: d.cur.start,
    endMode: 'until',
    until: d.cur.end,
    count: d.cur.weeks,
    cap: tour ? TOUR_MAX : CLASS_MAX,
    classes: [emptyClass()],
    active: 0,
    picks: [],
    tf: { wish: ALL, type: ALL, level: false },
    rf: { eq: ['多媒體設備'], cap: 0 },
    sf: { level: tour ? ALL : level, nat: ALL, type: ALL, special: ALL, place: ALL, code: ALL, q: '' },
  }
}

/** 編輯：同時段的平行班一起載入，可以互相調整學生 */
export function loadB(d: Data, id: string): B | null {
  const c = d.cById(id)
  if (!c) return null
  const group = c.grp ? d.list.filter((x) => x.grp === c.grp) : [c]
  const b = newB(d)
  const rp = fitRepeat(c.repeat, d.cur)
  return {
    ...b,
    editIds: group.map((x) => x.id),
    was: c.name,
    subject: c.name,
    type: c.type,
    level: c.level === '—' ? LEVELS[0] : c.level,
    days: [...c.days],
    start: c.start,
    dur: c.dur,
    rule: rp.rule,
    from: rp.from ?? d.cur.start,
    endMode: rp.count ? 'count' : 'until',
    until: rp.until ?? d.cur.end,
    count: rp.count ?? d.cur.weeks,
    cap: c.cap,
    classes: group.map((x) => ({
      id: x.id,
      teacher: x.teacher,
      room: x.room,
      students: [...x.students],
      st: x.status,
    })),
    active: Math.max(0, group.indexOf(c)),
    sf: { ...b.sf, level: ALL },
  }
}

/** 從網址參數帶入：點行事曆的空白時段、從開班規劃過來、直接新增選修 */
export function initB(d: Data, q: URLSearchParams): B {
  const b = newB(d)
  const day = Number(q.get('day'))
  const start = Number(q.get('start'))
  if (start >= 8 && start <= 17) b.start = start
  // 小班課程固定週一到週五；選修，或點的是週末時才只帶那一天
  if (q.get('type') === '選修')
    Object.assign(b, {
      type: '選修',
      subject: subjectsOf(d, '選修')[0] ?? '',
      days: [day || 4],
      start: start || 15,
      dur: 2,
      cap: 15,
    })
  else if (day > 5) b.days = [day]
  const level = q.get('level')
  const code = q.get('code')
  if (level && code) {
    const r = planOf(d, level, code)
    b.plan = { level, code }
    b.level = level
    b.subject = planSubject(d, level, code)
    b.start = slotStart(code, d.program)
    b.classes = Array.from({ length: Math.max(1, Math.min(MAX_PARALLEL, r.need || 1)) }, emptyClass)
    b.sf = { ...b.sf, level, code: [code, ...r.from].join() }
  }
  return b
}
/** 這個時段要開的課程名稱：老師選過就用選的，沒選過先帶已開班的課程，再來是同級最常開的課程 */
export function planSubject(d: Data, level: string, code: string) {
  const names = subjectsOf(d, '小班')
  const same = d.list.filter((c) => c.type !== '選修' && c.level === level)
  const count = (n: string) => same.filter((c) => c.name === n).length
  return (
    [
      d.settings.openSubjects[planKey(d.term, level, code)],
      planOf(d, level, code).open[0]?.name,
      [...names].sort((a, b) => count(b) - count(a))[0],
    ].find((n) => n && names.includes(n)) ?? ''
  )
}
export const planOf = (d: Data, level: string, code: string) =>
  planRow(level, code, {
    students: d.students,
    courses: d.courses,
    term: d.term,
    decisions: d.settings.openDecisions,
    size: d.settings.planSize,
  })

/** 這種課可以選的課程名稱；was＝編輯前的名稱，停用了也留著 */
export const subjectsOf = (d: Data, type: CourseType, was?: string) => d.subjectNames(subjectKind(type, d.program), was)
export const levelOf = (b: B) => (b.type === '選修' ? '—' : b.level)

/** 同一段時間的其他課（含日期重疊的其他類別），用來標示老師、教室是否被占用 */
export const busyCourses = (d: Data, b: B): Course[] =>
  [...d.list, ...d.others].filter((c) => !b.editIds.includes(c.id) && d.clash(c, slotOfB(d, b)))

/** 班別代碼：同時段、同級數已經有班時，編號接續下去（已有 A1-1～A1-3，新的是 A1-4） */
export function classCode(d: Data, b: B, i: number, n = b.classes.length) {
  if (b.type === '選修') return '選修' + (n > 1 ? '-' + (i + 1) : '')
  const had = d.list.filter(
    (c) =>
      c.type !== '選修' &&
      c.level === b.level &&
      (b.level !== NO_LEVEL || c.days.join() === b.days.join()) &&
      slotOf(c.start) === slotOf(b.start) &&
      !b.editIds.includes(c.id),
  ).length
  return b.level + slotOf(b.start) + (n + had > 1 ? '-' + (i + 1 + had) : '')
}

/** 重複設定：開始、結束日就是開課日和季末時存 null，之後改季別行事曆會跟著變 */
export const repeatOf = (d: Data, b: B): Repeat => ({
  rule: b.rule,
  from: b.from && b.from !== d.cur.start ? b.from : null,
  until: b.rule !== '不重複' && b.endMode === 'until' && b.until !== d.cur.end ? b.until : null,
  count: b.rule !== '不重複' && b.endMode === 'count' ? b.count : null,
})
/** 目前設定的季別、上課日、時間與重複方式，用來和其他課比對 */
export const slotOfB = (d: Data, b: B) => ({
  term: d.term,
  days: b.days,
  start: b.start,
  dur: b.dur,
  repeat: repeatOf(d, b),
})
/** 換重複方式：只上一週的課，預設排在行事曆剛剛看的那一週 */
export function pickRule(d: Data, b: B, rule: Repeat['rule']): Partial<B> {
  const seen = CAL.anchor && CAL.term === d.term ? ymd(monOf(new Date(CAL.anchor))) : ''
  const from = rule === '不重複' && b.from === d.cur.start && seen > d.cur.start && seen <= d.cur.end ? seen : b.from
  return { rule, from, ...(rule !== '不重複' && b.until < from ? { until: d.cur.end } : {}) }
}
