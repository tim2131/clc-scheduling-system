// 沙盒資料：登入後取回目前季別的資料，寫入 API 回傳的新資料直接更新快取；衍生值（衝突、時數）在這裡統一計算
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import {
  conflictIds,
  conflictKey,
  clashOf,
  conflicts,
  currentTerm,
  followingTerm,
  loanHits,
  previousTerm,
  teacherHours,
  teacherState,
  termEnded,
  termLabel,
  termsOf,
  termsOverlap,
  weeklyHours,
  wishStatus,
  wishTarget,
  type Bootstrap,
  type Course,
  type DayOff,
  type Loan,
  type IgnoredIssue,
  type Program,
  type Role,
  type Room,
  type Settings,
  type Student,
  type StudentRequest,
  type Subject,
  type SubjectKind,
  type Teacher,
  type Term,
} from '@sched/shared'
import { setNames } from '../i18n'
import { setDayShift } from '../lib/date'
import { toast } from '../ui/store'
import { bootstrapQuery } from './queries'
import { getViewTerm, setViewTerm, useViewTerm } from './view'

export const useBootstrap = (enabled: boolean) => useQuery({ ...bootstrapQuery(useViewTerm()), enabled })

/** 預先載入另一季的資料，切換時就不用等 */
export function usePrefetchTerm() {
  const qc = useQueryClient()
  return (term: string) => qc.prefetchQuery(bootstrapQuery(term))
}

export function useData() {
  const { data } = useQuery({ ...bootstrapQuery(useViewTerm()), enabled: false })
  // 換季別的同時換頁：新的頁面還沒有這一季的資料，先用畫面上原本的，載好會自動更新
  const src = data ?? cache?.src
  if (!src) throw new Error('資料尚未載入')
  return useDerived(src)
}

function derive(d: Bootstrap) {
  setNames(d.subjects, d.terms, d.holidays)
  setDayShift(d.dayShift)
  const tMap = new Map(d.teachers.map((t) => [t.id, t]))
  const rMap = new Map(d.rooms.map((r) => [r.id, r]))
  const sMap = new Map(d.students.map((s) => [s.id, s]))
  const cMap = new Map(d.courses.map((c) => [c.id, c]))
  const termById = new Map(d.terms.map((t) => [t.id, t]))
  const cur = termById.get(d.term) ?? currentTerm(d.terms, d.today)
  /** 目前季別的課程 */
  const list = d.courses.filter((c) => c.term === cur.id)
  /** 同一段期間其他類別的課程：教師、教室共用，要一起算 */
  const others = d.courses.filter((c) => {
    const t = termById.get(c.term)
    return !!t && t.id !== cur.id && termsOverlap(t, cur)
  })
  const cf = conflicts([...list, ...others], d.terms, d.holidays).filter(
    (x) => x.a.term === cur.id || x.b.term === cur.id,
  )
  const cfIds = conflictIds(cf)
  const ignored = new Set(d.ignored.map((x) => x.key))
  const base = currentTerm(d.terms, d.today)
  const target = wishTarget(d.terms, d.today)
  const wish = wishStatus(d.settings, target.id, d.today)
  const ended = (t: Term) => termEnded(d.terms, t, d.today)
  const hoursOf = new Map<string, number>()
  const hours = (id: string) => {
    let h = hoursOf.get(id)
    if (h === undefined) {
      const t = tMap.get(id)
      // 系統外的授課時數只算在本季（和本季同期的類別也一樣）
      h = t ? teacherHours(termsOverlap(cur, base) ? t : { ...t, extra: 0 }, d.courses, cur.id, d.terms) : 0
      hoursOf.set(id, h)
    }
    return h
  }
  const rmName = (id: string) => rMap.get(id)?.name ?? id
  return {
    ...d,
    cur,
    program: cur.program,
    /** 四季班的本季、下一季 */
    base,
    next: followingTerm(d.terms, base.id),
    /** 目前季別的前一季、下一季 */
    before: previousTerm(d.terms, cur.id),
    after: followingTerm(d.terms, cur.id),
    /** 目前季別已經結束：只能查看 */
    locked: ended(cur),
    ended,
    /** 季別選單：依開課日排序，標出本季、下一季、已結束 */
    termItems: (p = cur.program) => termsOf(d.terms, p).map((t) => [t.id, termLabel(d.terms, t, d.today)] as const),
    termsOf: (p: Program) => termsOf(d.terms, p),
    /** 這一季的小班課程；自動分配的來源要有 */
    classesIn: (id: string) => d.courses.filter((c) => c.term === id && c.type !== '選修'),
    /** 這一季有幾位學生；目前季別直接算名單 */
    headcount: (id: string) =>
      id === cur.id ? d.students.length : d.headcount.reduce((n, x) => n + (x.term === id ? x.n : 0), 0),
    /** 遊學團各團的人數 */
    groupsOf: (id: string) => {
      const n: Record<string, number> = {}
      if (id === cur.id) for (const s of d.students) n[s.special] = (n[s.special] ?? 0) + 1
      else for (const x of d.headcount) if (x.term === id) n[x.group] = x.n
      return n
    },
    /** 志願收集：正在收集哪一季、目前狀態 */
    wishFor: target,
    wishState: wish,
    list,
    others,
    termById: (id: string) => termById.get(id),
    /** 可以選的課程名稱；keep＝目前用的名稱，停用了也要留在選單裡 */
    subjectNames: (kind: SubjectKind, keep?: string) => {
      const l = d.subjects.filter((s) => s.kind === kind && s.active).map((s) => s.name)
      return keep && !l.includes(keep) ? [...l, keep] : l
    },
    tById: (id: string) => tMap.get(id),
    rById: (id: string) => rMap.get(id),
    sById: (id: string) => sMap.get(id),
    cById: (id: string) => cMap.get(id),
    tName: (id: string) => (id ? (tMap.get(id)?.name ?? id) : '未排教師'),
    rName: (id: string) => (id ? rmName(id) : '未排教室'),
    /** 目前季別的全部衝突，以及還沒按「請忽略」的 */
    conflicts: cf,
    openConflicts: cf.filter((x) => !ignored.has(conflictKey(x))),
    isConf: (c: Course) => cfIds.has(c.id),
    /** 兩門課會不會同時上課（照實際上課日期） */
    clash: clashOf(d.terms, d.holidays),
    /** 排課時，這門課會碰到哪些教室借用 */
    loanHits: (c: Parameters<typeof loanHits>[1]) => loanHits(d, c, cur, d.today),
    isIgnored: (key: string) => ignored.has(key),
    tHours: hours,
    tState: (t: Teacher) => teacherState(hours(t.id), t.base),
    /** 冬季班 12 小時＋其他授課 5 小時 */
    tSplit: (id: string) => {
      const own = list.filter((c) => c.teacher === id).reduce((a, c) => a + weeklyHours(c), 0)
      const rest = hours(id) - own
      return `${shortTerm(cur)} ${own} 小時${rest > 0 ? `＋其他授課 ${rest} 小時` : ''}`
    },
    /** 學生在目前季別的班 */
    studentCourses: (sid: string) => list.filter((c) => c.students.includes(sid)),
    can: (...roles: Role[]) => d.me.roles.some((r) => roles.includes(r)),
    collecting: wish === '收集中',
  }
}
export type Data = ReturnType<typeof derive>

/** 去掉年份的短名稱：2027冬季班 → 冬季班 */
export const shortTerm = (t: Pick<Term, 'id'>) => t.id.replace(/^\d{4}/, '')

// 同一份資料在同一次畫面更新中只算一次（好幾個元件會同時用到）
let cache: { src: Bootstrap; out: Data } | null = null
/** 登出或換帳號時清掉前一個人的資料 */
export const clearData = () => {
  cache = null
}
function useDerived(d: Bootstrap) {
  return useMemo(() => {
    if (cache?.src !== d) cache = { src: d, out: derive(d) }
    return cache.out
  }, [d])
}

/** 用 API 回傳值更新快取的小工具；課程、教師等是各季共用，學生名單只屬於目前這一季 */
export function usePatch() {
  const qc = useQueryClient()
  const all = (fn: (d: Bootstrap) => Partial<Bootstrap>) =>
    qc.setQueriesData<Bootstrap>({ queryKey: ['bootstrap'] }, (d) => d && { ...d, ...fn(d) })
  const here = (fn: (d: Bootstrap) => Partial<Bootstrap>) =>
    qc.setQueryData<Bootstrap>(['bootstrap', getViewTerm()], (d) => d && { ...d, ...fn(d) })
  return {
    courses: (courses: Course[]) => all(() => ({ courses })),
    teachers: (teachers: Teacher[]) => all(() => ({ teachers })),
    teacher: (t: Teacher) => all((d) => ({ teachers: d.teachers.map((x) => (x.id === t.id ? t : x)) })),
    students: (students: Student[]) => here(() => ({ students })),
    student: (s: Student) => here((d) => ({ students: d.students.map((x) => (x.id === s.id ? s : x)) })),
    rooms: (rooms: Room[]) => all(() => ({ rooms })),
    room: (r: Room) => all((d) => ({ rooms: d.rooms.map((x) => (x.id === r.id ? r : x)) })),
    subjects: (subjects: Subject[]) => all(() => ({ subjects })),
    settings: (settings: Settings) => all(() => ({ settings })),
    terms: (terms: Term[]) => all(() => ({ terms })),
    holidays: (holidays: DayOff[]) => all(() => ({ holidays })),
    loans: (loans: Loan[]) => all(() => ({ loans })),
    ignored: (ignored: IgnoredIssue[]) => all(() => ({ ignored })),
    requests: (requests: StudentRequest[]) => all(() => ({ requests })),
    pwRequests: (pwRequests: string[]) => all(() => ({ pwRequests })),
    reload: () => qc.invalidateQueries({ queryKey: ['bootstrap'] }),
    /** 季別有變動：本季跟著換的話整份重新載入，沒有就只更新季別 */
    async calendar(
      r: { terms: Term[]; holidays: DayOff[]; today: string; dayShift: number },
      base: string,
      reload?: { view: string },
    ) {
      const swap = currentTerm(r.terms, r.today).id !== base
      if (!swap && !reload) return all(() => r)
      const view = swap || reload!.view === base ? '' : reload!.view
      const next = await qc.fetchQuery({ ...bootstrapQuery(view), staleTime: 0 })
      qc.removeQueries({ queryKey: ['bootstrap'], predicate: (q) => q.queryKey[1] !== view })
      qc.setQueryData(['bootstrap', view], next)
      setViewTerm(view)
    },
  }
}

/** 學生相關 API 都要帶季別 */
export const withTerm = (url: string, term: string) => `${url}?term=${encodeURIComponent(term)}`

/** 呼叫 API 並把錯誤用 toast 顯示；成功回傳結果，失敗回傳 null */
export async function run<T>(p: Promise<T>, onError?: (msg: string) => void): Promise<T | null> {
  try {
    return await p
  } catch (e) {
    const msg = e instanceof Error ? e.message : '系統發生錯誤'
    if (onError) onError(msg)
    else toast(msg)
    return null
  }
}
