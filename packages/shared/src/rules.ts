// 排課規則：純函式，前端即時顯示、後端寫入前驗證都用同一份
import {
  CLASS_MIN,
  DAYS,
  LEVELS,
  NO_LEVEL,
  QUARTERS,
  SLOT_CODES,
  SLOTS,
  TOUR_SLOT_CODES,
  TOUR_SLOTS,
  WISH_NAMES,
  type CourseType,
  type Program,
  type SubjectKind,
} from './constants'
import type {
  DayOff,
  Conflict,
  Course,
  ForcedSlot,
  Loan,
  Repeat,
  Room,
  Settings,
  Student,
  Teacher,
  Term,
} from './types'

/** 上課時間；帶了重複設定和季別，衝堂就用實際上課日期比對 */
type Slotted = Pick<Course, 'days' | 'start' | 'dur'> & Partial<Pick<Course, 'repeat' | 'term'>>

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
/** 時段1 08–10：欄位窄的地方用 */
export const slotShort = (code: string, p: Program = 'reg') =>
  `${slotTag(code)} ${(slotCodesOf(p)[code] ?? '').split(' ').pop()}`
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
export const DEFAULT_REPEAT: Repeat = { rule: '每週', from: null, until: null, count: null }
/** 整季每週都上課 */
export const wholeTerm = (r?: Repeat) => !r || (r.rule === '每週' && !r.from && !r.until && !r.count)
/** 季別日期改過以後，超出範圍的開始、結束日期就跟著季別行事曆 */
export const fitRepeat = (r: Repeat, term: Pick<Term, 'start' | 'end'>): Repeat => ({
  ...r,
  from: r.from && r.from > term.start ? r.from : null,
  until: r.until && r.until < term.end ? r.until : null,
})
/** 重複設定的說明文字；沒有指定開始、結束日時跟著季別行事曆 */
export function repeatText(c: Pick<Course, 'days' | 'repeat'>, term?: Pick<Term, 'start' | 'end' | 'weeks'>) {
  if (!term) return c.repeat.rule === '不重複' ? '不重複' : `${c.repeat.rule}重複`
  const r = fitRepeat(c.repeat, term)
  if (wholeTerm(r)) return `每週重複，至 ${slash(term.end)}（共 ${term.weeks} 週）`
  if (r.rule === '不重複') return `不重複，只在 ${slash(firstClass(c, term))} 當週上課`
  const from = slash(r.from ?? term.start)
  return r.count
    ? `${r.rule}重複，${from} 開始，共 ${r.count} 次`
    : `${r.rule}重複，${from} 開始，直到 ${slash(r.until ?? term.end)}`
}

/* ---------- 季別 ---------- */

type Span = Pick<Term, 'start' | 'end'>
export const termsOverlap = (a: Span, b: Span) => a.start <= b.end && b.start <= a.end
export const programOf = (terms: Term[], id: string): Program => terms.find((t) => t.id === id)?.program ?? 'reg'

const byStart = (a: Term, b: Term) =>
  a.start < b.start ? -1 : a.start > b.start ? 1 : a.end < b.end ? -1 : a.end > b.end ? 1 : 0
/** 某個類別的季別，依開課日排序 */
export const termsOf = (terms: Term[], p: Program) => terms.filter((t) => t.program === p).sort(byStart)
/** 四季班的本季：到了開課日就換成新的一季，兩季中間的空檔算前一季 */
export function currentTerm(terms: Term[], today: string) {
  const reg = termsOf(terms, 'reg')
  return reg.filter((t) => t.start <= today).at(-1) ?? reg[0] ?? terms[0]!
}
const beside = (terms: Term[], id: string, step: 1 | -1) => {
  const t = terms.find((x) => x.id === id)
  if (!t) return null
  const l = termsOf(terms, t.program)
  return l[l.indexOf(t) + step] ?? null
}
/** 同類別的下一季、前一季（依開課日） */
export const followingTerm = (terms: Term[], id: string) => beside(terms, id, 1)
export const previousTerm = (terms: Term[], id: string) => beside(terms, id, -1)
/** 已結束的季別只能查看：四季班看有沒有換季，其他類別看結束日 */
export const termEnded = (terms: Term[], t: Term, today: string) =>
  t.program === 'reg' ? t.start < currentTerm(terms, today).start : t.end < today
export type TermStatus = '本季' | '下一季' | '已結束' | '進行中' | '未開課'
export function termStatus(terms: Term[], t: Term, today: string): TermStatus {
  if (termEnded(terms, t, today)) return '已結束'
  if (t.program !== 'reg') return t.start <= today ? '進行中' : '未開課'
  const cur = currentTerm(terms, today)
  return t.id === cur.id ? '本季' : followingTerm(terms, cur.id)?.id === t.id ? '下一季' : '未開課'
}
/** 季別選單的文字：2027春季班（下一季） */
export function termLabel(terms: Term[], t: Term, today: string) {
  const s = termStatus(terms, t, today)
  return s === '未開課' || s === '進行中' ? t.id : `${t.id}（${s}）`
}
/** 開課志願固定收集「本季的下一季」 */
export const wishTarget = (terms: Term[], today: string) => {
  const cur = currentTerm(terms, today)
  return followingTerm(terms, cur.id) ?? cur
}

/** 一個年度要有的季別：四季班四季、暑期短期班兩期 */
export const YEAR_TERMS = [
  ['reg', 0],
  ['reg', 1],
  ['reg', 2],
  ['reg', 3],
  ['short', 0],
  ['short', 1],
] as const satisfies ReadonlyArray<readonly [Program, number]>
export const yearTermId = (year: number, p: 'reg' | 'short', i: number) =>
  p === 'reg' ? year + QUARTERS[i]! + '季班' : year + (i ? '暑期短期班 II' : '暑期短期班 I')
/** 目前建到哪一年度；新的年度要接著新增，不能跳過 */
export const lastYear = (terms: Term[]) => Math.max(...terms.filter((t) => t.program === 'reg').map((t) => t.year))
/** 沒有前一年可以參考時的日期：[開課日, 結束日, 週數] */
const TERM_DEFAULTS: Record<string, readonly [string, string, number]> = {
  reg0: ['12-04', '02-19', 10],
  reg1: ['03-08', '05-28', 11],
  reg2: ['06-14', '08-20', 10],
  reg3: ['09-06', '11-19', 11],
  short0: ['06-14', '07-16', 5],
  short1: ['07-19', '08-20', 5],
}
export type TermDates = Pick<Term, 'id' | 'start' | 'end' | 'weeks'>
/** 新增年度：這一年還沒建立的季別，日期照前一年同一季往後推 52 週（星期幾不變） */
export function yearDraft(terms: Term[], year: number): (TermDates & { program: 'reg' | 'short' })[] {
  const has = new Map(terms.map((t) => [t.id, t]))
  return YEAR_TERMS.flatMap(([program, i]) => {
    const id = yearTermId(year, program, i)
    if (has.has(id)) return []
    for (let y = year - 1; y > year - 6; y--) {
      const t = has.get(yearTermId(y, program, i))
      if (!t) continue
      const n = (year - y) * 364
      return [{ id, program, start: addDays(t.start, n), end: addDays(t.end, n), weeks: t.weeks }]
    }
    const [a, z, weeks] = TERM_DEFAULTS[program + i]!
    return [{ id, program, start: `${a > '12' ? year - 1 : year}-${a}`, end: `${year}-${z}`, weeks }]
  })
}
/** 開課日、結束日、週數的基本檢查；沒問題回傳空字串 */
export function datesError(t: { start: string; end: string; weeks: number }) {
  if (!t.start) return '請填開課日'
  if (!t.end) return '請填結束日'
  if (t.end <= t.start) return '結束日要晚於開課日'
  if (!(Number.isInteger(t.weeks) && t.weeks > 0 && t.weeks <= 20)) return '週數要在 1–20 之間'
  return ''
}
/** 四季班：前後兩季不能重疊，順序也不能對調 */
export function termDateError(terms: Term[], t: TermDates): string {
  const e = datesError(t)
  if (e) return e
  if (programOf(terms, t.id) !== 'reg') return ''
  const hit = terms.find((x) => x.program === 'reg' && x.id !== t.id && termsOverlap(x, t))
  if (hit) return `日期和${hit.id}重疊，請調整`
  const before = previousTerm(terms, t.id)
  const after = followingTerm(terms, t.id)
  return (before && t.start < before.start) || (after && t.start > after.start)
    ? '開課日要在前一季之後、下一季之前'
    : ''
}
/** 新增年度的檢查：[有問題的季別, 說明]；沒問題回傳 null */
export function yearError(terms: Term[], year: number, rows: TermDates[]): [string, string] | null {
  const last = lastYear(terms)
  if (year > last + 1) return ['', `請依序新增，下一個要新增的年度是 ${last + 1}。`]
  const draft = yearDraft(terms, year)
  if (!draft.length) return ['', `${year} 年度的季別都已經建立了。`]
  if (!rows.length) return ['', '請至少勾選一個季別']
  const reg: TermDates[] = []
  for (const d of draft) {
    const r = rows.find((x) => x.id === d.id)
    if (!r) continue
    const e = datesError(r)
    if (e) return [r.id, `${r.id}：${e}`]
    if (d.program !== 'reg') continue
    const hit = [...terms.filter((x) => x.program === 'reg'), ...reg].find((x) => termsOverlap(x, r))
    if (hit) return [r.id, `${r.id}的日期和${hit.id}重疊，請調整`]
    const late = reg.find((x) => x.start > r.start)
    if (late) return [r.id, `${r.id}的開課日要晚於${late.id}`]
    reg.push(r)
  }
  return rows.some((r) => !draft.some((d) => d.id === r.id)) ? ['', '季別名稱不正確'] : null
}
/** 2026/12/07–2027/02/19・共 10 週 */
export const termRange = (t: Term) =>
  `${slash(t.start)}–${t.start.slice(0, 4) === t.end.slice(0, 4) ? slash(t.end).slice(5) : slash(t.end)}・共 ${t.weeks} 週`

const dayMs = 864e5
const utc = (d: string) => Date.parse(d + 'T00:00:00Z')
/** 幾天之後的日期；日期都用 YYYY-MM-DD */
export const addDays = (d: string, n: number) => new Date(utc(d) + n * dayMs).toISOString().slice(0, 10)
export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / dayMs)
/** 開課日到結束日大約幾週 */
export const weeksOf = (start: string, end: string) => Math.max(1, Math.round(daysBetween(start, end) / 7))
/** 學期第幾週（以開課日那一週的週一起算）；日期都用 YYYY-MM-DD */
export function weekNo(date: string, start: string) {
  const s = utc(start)
  const mon = s - ((new Date(s).getUTCDay() + 6) % 7) * dayMs
  return Math.floor((utc(date) - mon) / (7 * dayMs)) + 1
}
/** 星期幾：週一 1 … 週日 7 */
export const dowOf = (date: string) => ((new Date(utc(date)).getUTCDay() + 6) % 7) + 1
type Repeats = Pick<Course, 'days' | 'repeat'>
/** 第一次上課的日期：開始日期（沒設定就是開課日）之後的第一個上課日 */
function firstClass(c: Repeats, term: Pick<Term, 'start'>) {
  let d = c.repeat.from && c.repeat.from > term.start ? c.repeat.from : term.start
  for (let i = 0; i < 6 && !c.days.includes(dowOf(d)); i++) d = addDays(d, 1)
  return d
}
/** 這門課在某一天有沒有上課（季別起訖＋上課日＋重複設定）；隔週、次數從第一次上課那一週算起 */
export function occursOn(c: Repeats, date: string, term: Span) {
  const { rule, until, count } = c.repeat
  if (date < term.start || date > term.end || !c.days.includes(dowOf(date))) return false
  if (wholeTerm(c.repeat)) return true
  const first = firstClass(c, term)
  if (date < first) return false
  const w = weekNo(date, first) - 1
  if (rule === '不重複') return w === 0
  const step = rule === '每兩週' ? 2 : 1
  if (w % step) return false
  return count ? w / step < count : !until || date <= until
}
/** 實際上課的日期；停課日不算 */
export const classDates = (c: Repeats, term: Span, off: Span[] = []) =>
  datesIn(term).filter((d) => occursOn(c, d, term) && !dayOff(off, d))
/** 重複設定不能儲存的原因；null 就是沒問題 */
export function repeatError(c: Repeats, term: Span, off: Span[] = []): ['from' | 'until' | 'rule', string] | null {
  const { from, until, rule, count } = c.repeat
  if (from && (from < term.start || from > term.end)) return ['from', '開始日期要在這一季的上課期間內']
  if (rule !== '不重複' && !count && until && until < (from ?? term.start)) return ['until', '直到日期不能早於開始日期']
  return classDates(c, term, off).length ? null : ['rule', '這個重複設定沒有上課日，請調整']
}

/* ---------- 停課日 ---------- */

/** 這一天有沒有停課 */
export const dayOff = <T extends Span>(list: T[], date: string) => list.find((o) => o.start <= date && date <= o.end)
export const datesIn = (o: Span) =>
  Array.from({ length: daysBetween(o.start, o.end) + 1 }, (_, i) => addDays(o.start, i))
/** 停課日碰到的季別（依開課日排序） */
export const offTerms = (terms: Term[], o: Span) => [...terms].sort(byStart).filter((t) => termsOverlap(t, o))
/** 停課的每一堂課；草稿還沒發布，不算 */
export const offClasses = (terms: Term[], courses: Course[], o: Span) =>
  offTerms(terms, o).flatMap((t) =>
    courses
      .filter((c) => c.term === t.id && c.status === '正常')
      .flatMap((c) =>
        datesIn(o)
          .filter((date) => occursOn(c, date, t))
          .map((date) => ({ date, c })),
      ),
  )
export const offTeachers = (terms: Term[], courses: Course[], o: Span) => [
  ...new Set(
    offClasses(terms, courses, o)
      .map((x) => x.c.teacher)
      .filter(Boolean),
  ),
]
/** 停課日算在哪個年度：跟著碰到的第一個季別，不在上課期間就看西元年 */
export const offYear = (terms: Term[], o: Span) => offTerms(terms, o)[0]?.year ?? Number(o.start.slice(0, 4))
/** 碰到的季別都結束了，就不能再改 */
export function offLocked(terms: Term[], o: Span, today: string) {
  const hit = offTerms(terms, o)
  return hit.length ? hit.every((t) => termEnded(terms, t, today)) : o.end < today
}
const mdOf = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`
/** 停課日的日期：2/4–2/10 */
export const offShort = (o: Span) => mdOf(o.start) + (o.start === o.end ? '' : '–' + mdOf(o.end))

/** 日期固定的國定假日 */
const FIXED_HOLIDAYS = [
  ['01-01', '元旦', "New Year's Day"],
  ['02-28', '和平紀念日', 'Peace Memorial Day'],
  ['05-01', '勞動節', 'Labor Day'],
  ['09-28', '教師節', "Teachers' Day"],
  ['10-10', '國慶日', 'National Day'],
  ['10-25', '臺灣光復節', 'Retrocession Day'],
  ['12-25', '行憲紀念日', 'Constitution Day'],
] as const
/**
 * 新增年度時一起帶入的停課日：遇週六前一天補假、遇週日後一天補假。
 * 冬季班跨年，所以前一年的行憲紀念日也算進來；已經有停課的日子跳過。
 */
export function fixedHolidays(year: number, have: Span[]): Omit<DayOff, 'id'>[] {
  const all = [[year - 1, FIXED_HOLIDAYS[6]] as const, ...FIXED_HOLIDAYS.map((h) => [year, h] as const)]
  return all
    .map(([y, [md, name, en]]) => {
      const d = `${y}-${md}`
      const dow = new Date(utc(d)).getUTCDay()
      const date = dow === 6 ? addDays(d, -1) : dow === 0 ? addDays(d, 1) : d
      const moved = date !== d
      return { start: date, end: date, name: name + (moved ? '補假' : ''), en: en + (moved ? ' (observed)' : '') }
    })
    .filter((h) => !dayOff(have, h.start))
}

/* ---------- 教室借用 ---------- */

/** 檢查借用要用到的資料：課程是全部季別的，教室由所有課程共用 */
export interface RoomBook {
  terms: Term[]
  courses: Course[]
  holidays: DayOff[]
  loans: Loan[]
  rooms: Room[]
}
type LoanTime = Pick<Loan, 'room' | 'start' | 'end' | 'from' | 'to'>
export const loanTime = (o: Pick<Loan, 'from' | 'to'>) => `${hs(o.from)}–${hs(o.to)}`
export const loanState = (o: Span, today: string) =>
  o.end < today ? '已結束' : o.start <= today ? '借用中' : ('未開始' as const)

/** 某一天某間教室實際要上的課，依時間排序；停課日沒有課 */
export function roomDay(b: Pick<RoomBook, 'terms' | 'courses' | 'holidays'>, room: string, date: string) {
  if (dayOff(b.holidays, date)) return []
  const open = new Map(b.terms.filter((t) => t.start <= date && date <= t.end).map((t) => [t.id, t]))
  return b.courses
    .filter((c) => c.room === room && open.has(c.term) && occursOn(c, date, open.get(c.term)!))
    .sort((x, y) => x.start - y.start)
}
/** 借用期間碰到的每一堂課；課程優先，所以有課就不能借 */
export const loanClashes = (b: Pick<RoomBook, 'terms' | 'courses' | 'holidays'>, o: LoanTime, from = o.start) =>
  datesIn(o)
    .filter((date) => date >= from)
    .flatMap((date) =>
      roomDay(b, o.room, date)
        .filter((c) => c.start < o.to && o.from < c.start + c.dur)
        .map((c) => ({ date, c })),
    )
/** 開放使用時段，例如「週一至週五 08:00–18:00」；寫法不同就不檢查 */
export function roomHours(open: string) {
  const m = /週(.)至週(.)\s*(\d+):\d+[–-](\d+):\d+/.exec(open)
  const day = (c: string) => DAYS.findIndex((x) => x === '週' + c) + 1
  return m ? { a: day(m[1]!), z: day(m[2]!), from: Number(m[3]), to: Number(m[4]) } : null
}
/** 不能借的原因；空陣列就是可以借。self＝正在編輯的那一筆 */
export function loanBlocks(b: RoomBook, o: LoanTime, self?: number): string[] {
  const r = b.rooms.find((x) => x.id === o.room)
  if (!r) return ['找不到這間教室']
  const out: string[] = []
  if (r.st !== '正常') out.push(`${r.name} 目前是「${r.st}」`)
  const h = roomHours(r.open)
  if (h && (o.from < h.from || o.to > h.to || datesIn(o).some((d) => dowOf(d) < h.a || dowOf(d) > h.z)))
    out.push(`超出開放使用時段（${r.open}）`)
  const seen = new Set<string>()
  for (const { date, c } of loanClashes(b, o)) {
    if (seen.has(c.id)) continue
    seen.add(c.id)
    out.push(`${mdOf(date)} ${timeRange(c)} 有課：${c.code} ${c.name}`)
  }
  for (const l of b.loans)
    if (l.id !== self && l.room === o.room && l.start <= o.end && o.start <= l.end && l.from < o.to && o.from < l.to)
      out.push(`${offShort(l)} ${loanTime(l)} 已借給${l.who}`)
  return out
}
/** 同一段時間可以改借的教室 */
export const loanRooms = (b: RoomBook, o: LoanTime, self?: number) =>
  b.rooms.filter((r) => r.id !== o.room && !loanBlocks(b, { ...o, room: r.id }, self).length)
/** 還沒結束、而且和課程撞到的借用 */
export const loanConflicts = (b: Pick<RoomBook, 'terms' | 'courses' | 'holidays' | 'loans'>, today: string) =>
  b.loans.flatMap((o) => {
    const hit = o.end < today ? undefined : loanClashes(b, o, today)[0]
    return hit ? [{ loan: o, ...hit }] : []
  })
/** 排課時：這門課的上課時間會碰到哪些還沒結束的借用 */
export function loanHits(
  b: Pick<RoomBook, 'holidays' | 'loans'>,
  c: Pick<Course, 'days' | 'start' | 'dur' | 'room' | 'repeat'>,
  term: Term,
  today: string,
): string[] {
  if (!c.room) return []
  return b.loans
    .filter(
      (l) =>
        l.room === c.room &&
        l.end >= today &&
        l.from < c.start + c.dur &&
        c.start < l.to &&
        datesIn(l).some((d) => d >= today && !dayOff(b.holidays, d) && occursOn(c, d, term)),
    )
    .map((l) => `教室 ${c.room} 在 ${offShort(l)} ${loanTime(l)} 已借給${l.who}`)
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

/**
 * 兩門課會不會同時上課：星期、時間重疊，而且季別日期也重疊。
 * 整季每週都上的課不用再比；隔週、只上幾次的課就看實際上課日期，錯開的不算。
 */
export function clashOf(terms: Term[] = [], off: Span[] = []) {
  const near = sameTime(terms)
  const at = new Map(terms.map((t) => [t.id, t]))
  return (a: Slotted, b: Slotted) => {
    if (!overlap(a, b)) return false
    if (!a.term || !b.term) return true
    if (!near(a.term, b.term)) return false
    const [x, y] = wholeTerm(a.repeat) ? [b, a] : [a, b]
    const [tx, ty] = [at.get(x.term!), at.get(y.term!)]
    if (wholeTerm(x.repeat) || !tx || !ty) return true
    return classDates({ days: x.days, repeat: x.repeat! }, tx, off).some((d) =>
      occursOn({ days: y.days, repeat: y.repeat ?? DEFAULT_REPEAT }, d, ty),
    )
  }
}

/** 教室／教師／學生三種重複；不同類別只比對教師與教室 */
export function conflicts(list: Course[], terms: Term[] = [], off: Span[] = []): Conflict[] {
  const clash = clashOf(terms, off)
  const out: Conflict[] = []
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i]!
      const b = list[j]!
      if (!clash(a, b)) continue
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
  const sig = (c: Course) =>
    [
      c.id,
      c.days.join(''),
      c.start,
      c.dur,
      ...(wholeTerm(c.repeat) ? [] : [c.repeat.rule, c.repeat.from, c.repeat.until, c.repeat.count]),
    ].join('.')
  const what = x.kind === '教室重複' ? x.a.room : x.kind === '教師重複' ? x.a.teacher : (x.who ?? []).join('.')
  return ['cf', x.kind, sig(x.a), sig(x.b), what].join('|').slice(0, 180)
}
/** 週一至週五 13:00 A3、B3（教室重複） */
export const conflictLabel = (x: Conflict) =>
  `${daysName(sharedDays(x.a, x.b))} ${hs(Math.max(x.a.start, x.b.start))} ${x.a.code}、${x.b.code}（${x.kind}）`

/** 換到這個時段時，教師、教室各會撞到哪些課 */
export function moveHits(c: Course, t: Slotted, courses: Course[], terms: Term[] = [], off: Span[] = []) {
  const clash = clashOf(terms, off)
  const to = { ...t, term: c.term, repeat: t.repeat ?? c.repeat }
  const at = courses.filter((x) => x.id !== c.id && clash(x, to))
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
  off: Span[] = [],
): string[] {
  const { at, teacher, room } = moveHits(c, t, courses, terms, off)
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
/** 草稿還缺什麼；都排好才能發布。選修課不用先排學生 */
export const draftMissing = (c: Pick<Course, 'type' | 'teacher' | 'room' | 'students'>) =>
  [!c.teacher && '教師', !c.room && '教室', c.type !== '選修' && !c.students.length && '學生'].filter(
    (x): x is string => !!x,
  )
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
    /** 兩門課會不會同時上課；沒帶就只比星期和時間 */
    clash?: (a: Slotted, b: Slotted) => boolean
  },
): StudentIssue[] {
  const p = o.program ?? 'reg'
  const clash = o.clash ?? overlap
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
    const hit = mine.filter((c) => clash(c, target))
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

export type WishStatus = '尚未設定' | '尚未開始' | '收集中' | '已截止'
/** 志願收集的狀態；換季後要重新設定下一季的收集期間 */
export function wishStatus(
  s: Pick<Settings, 'wishTerm' | 'wishOpen' | 'wishStart' | 'wishEnd'>,
  target: string,
  today: string,
): WishStatus {
  if (s.wishTerm !== target) return '尚未設定'
  if (!s.wishOpen || s.wishEnd < today) return '已截止'
  return s.wishStart > today ? '尚未開始' : '收集中'
}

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
      /** 已經編班但還沒判定的，以班級的級數為準 */
      const lv = s.level === '—' && own ? own.level : s.level
      const up = `${levelName(lv)} → ${levelName(nextLevel(lv))}`
      let to: string
      let st: StudentPlanStatus
      let why: string
      // 續讀調查填的時段志願序；手動改過班別就不看
      let prefs = s.prefs
      let base = nextLevel(lv)
      const attended = !!own || s.hist.some((h) => h[0] === term)
      if (s.level === '—' && !own)
        [to, st, why] = [
          '—',
          '送智慧分班',
          s.type === 'new' ? '新生尚未分級，依分級測驗判定' : '這一季還沒有判定級數，由分班小組判定',
        ]
      else if (!attended && s.type !== 'ret' && s.renew !== '不續讀') {
        // 這一季沒有上到課：不升級，保留原級數
        base = s.level
        to = base + s.code
        st = '待確認'
        why =
          s.type === 'new' ? `新生已判定 ${levelName(s.level)}，尚未編班` : '這一季沒有編班，保留原級數，確認後再分配'
      }
      // 本季新生交了續讀調查，下一季就是舊生
      else if (s.type === 'cont' || (s.type === 'new' && own && s.renew !== '—')) {
        to = own ? nextCode(own) : nextLevel(lv) + s.code
        if (s.renew === '確定續讀') [st, why] = ['自動分配', `確定續讀・${up}${prefs.length ? '' : '（保留原時段）'}`]
        else if (s.renew === '未回覆') [st, why] = ['待確認續讀', '尚未回覆是否續讀，確認後才自動分配']
        else [st, to, why] = ['不續讀', '—', '學生表示不續讀']
      } else if (s.type === 'ret') {
        const re = regradeGap && s.gap >= 2
        if (re) base = s.level
        to = base + s.code
        st = re ? '建議重新分級' : '待確認'
        why = `最近 ${s.hist[0]?.[0] ?? '—'} ${levelName(s.level)}，空 ${s.gap} 季${re ? '，暫不升級' : '，升一級'}`
      } else {
        to = nextCode(own!)
        st = '待確認續讀'
        why = `本季新生已編入 ${own!.code}，續讀確認後升 ${levelName(nextLevel(own!.level))}`
      }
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
