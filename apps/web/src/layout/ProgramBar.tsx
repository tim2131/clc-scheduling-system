// 課程類別與季別切換：四季班／暑期短期班／遊學團各有自己的課程與學生，教師與教室共用
import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { PROGRAM_KEYS, PROGRAMS, termRange, termsOf, type Program, type Term } from '@sched/shared'
import { slash } from '../lib/date'
import { usePhone } from '../lib/useMedia'
import { useData, usePrefetchTerm, type Data } from '../state/data'
import { setViewTerm } from '../state/view'
import { Icon } from '../ui/Icon'
import { alertBox, toast } from '../ui/store'

/** 哪些頁面要顯示這一列（系統設定、志願、自動分配不分季別） */
const PAGES = [
  'dashboard',
  'courses',
  'teachers',
  'students',
  'rooms',
  'calendar',
  'reports',
  'mine',
  'mycourses',
  'placement',
]
/** 教師、教室各季共用，不受季別影響 */
const SHARED = ['teachers', 'rooms']

/** 換季別：本季用空字串，之後換季會自動跟著走 */
export const showTerm = (d: Data, id: string) => setViewTerm(id === d.base.id ? '' : id)
export function pickTerm(d: Data, id: string) {
  if (id === d.term) return
  showTerm(d, id)
  toast(`已切換到${id}`)
}

/** 季別選單：名稱後面標出本季、下一季、已結束 */
export function TermSelect({ id, cls = '' }: { id?: string; cls?: string }) {
  const d = useData()
  return (
    <select
      className={'in ' + cls}
      id={id}
      aria-label="季別"
      value={d.term}
      onChange={(e) => pickTerm(d, e.target.value)}
    >
      {d.termItems().map(([k, label]) => (
        <option key={k} value={k}>
          {label}
        </option>
      ))}
    </select>
  )
}

/** 每個類別先顯示哪一季：四季班是本季，其他類別是還沒結束的最近一期 */
const firstOf = (d: Data, p: Program): Term | undefined => {
  const l = termsOf(d.terms, p)
  return p === 'reg' ? d.base : (l.find((t) => !d.ended(t)) ?? l.at(-1))
}

export function ProgramBar({ page }: { page: string }) {
  const d = useData()
  const prefetch = usePrefetchTerm()
  const phone = usePhone()
  if (!PAGES.includes(page)) return null
  // 分班老師判定級數，遊學團不分級所以不列
  const programs = PROGRAM_KEYS.filter((p) => !(page === 'placement' && p === 'tour') && d.termsOf(p).length > 0)
  const shared = SHARED.includes(page)
  // 課程管理、行事曆的季別選單在自己的頁面裡（手機的行事曆放不下，還是放在這裡）
  const pick = page !== 'courses' && !(page === 'calendar' && !phone) && d.termItems().length > 1
  return (
    <>
      <div className="progbar noprint">
        <div className="pgseg" role="group" aria-label="課程類別">
          {programs.map((p) => (
            <button
              key={p}
              type="button"
              className={p === d.program ? 'on' : ''}
              aria-pressed={p === d.program}
              onPointerEnter={() => {
                const t = firstOf(d, p)
                if (t && p !== d.program) prefetch(t.id === d.base.id ? '' : t.id)
              }}
              onClick={() => {
                const t = firstOf(d, p)
                if (t && p !== d.program) pickTerm(d, t.id)
              }}
            >
              {PROGRAMS[p].label}
            </button>
          ))}
        </div>
        {pick && <TermSelect cls="pgs" />}
        <span className="pgt">
          {shared ? (
            <>
              <span className="nw">教師與教室由所有類別共用，</span>
              <span className="nw">時數與占用合併計算</span>
            </>
          ) : (
            <>
              {!pick && <b>{d.cur.id}　</b>}
              <span className="nw">{termRange(d.cur)}</span>
            </>
          )}
        </span>
      </div>
      {!shared && <TermNote page={page} />}
    </>
  )
}

/** 已結束的季別只能查看；還沒有課表的季別說明怎麼開始 */
function TermNote({ page }: { page: string }) {
  const d = useData()
  const nav = useNavigate()
  if (d.locked)
    return (
      <div className="note tnote noprint">
        <Icon n="lock" c="#4a5b66" />
        <div>
          <b>{d.term}已結束</b>，只能查看，不能再修改。
        </div>
      </div>
    )
  if (!d.can('admin') || page === 'reports' || d.program !== 'reg' || d.classesIn(d.term).length) return null
  const from = d.before && d.classesIn(d.before.id).length ? d.before : null
  return (
    <div className="note blue tnote noprint">
      <Icon n="info" c="#4a5b66" />
      <div>
        <b>{d.term}還沒有課表</b>
        <br />
        {from
          ? `可以把${from.id}的課程帶過來，學生自動升級；也可以自己新增課程。`
          : '要先有前一季的課表才能自動分配；也可以自己新增課程。'}
        {from && (
          <div style={{ marginTop: 8 }}>
            <button
              type="button"
              className="btn sm blue"
              onClick={() => nav(`/nextterm?from=${encodeURIComponent(from.id)}&to=${encodeURIComponent(d.term)}`)}
            >
              <Icon n="layers" /> 開始自動分配
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

const SEEN = 'sched-term'
/** 換季：本季和上次看到的不同時，說明換成哪一季、接下來要做什麼 */
export function RollNotice() {
  const d = useData()
  const loc = useLocation()
  const nav = useNavigate()
  const { base } = d
  useEffect(() => {
    let was: string | null = null
    try {
      was = sessionStorage.getItem(SEEN)
      sessionStorage.setItem(SEEN, base.id)
    } catch {
      return
    }
    const old = was ? d.termById(was) : undefined
    // 改名、刪除或往回模擬日期不算換季
    if (!old || old.id === base.id || old.start > base.start) return
    if (/^\/(edit|builder|nextterm)/.test(loc.pathname)) nav('/courses')
    const admin = d.can('admin')
    const t = setTimeout(
      () =>
        alertBox(
          '已換季',
          <>
            本季已換成 <b>{base.id}</b>（{slash(base.start)} 開課）。
            <br />
            {old.id}已結束，只能查看。
            {admin && !d.classesIn(base.id).length && (
              <>
                <br />
                <br />
                {base.id}還沒有課表，請先自動分配或新增課程。
              </>
            )}
            {admin && d.wishState === '尚未設定' && d.wishFor.id !== base.id && (
              <>
                <br />
                <br />
                {d.wishFor.id}的開課志願，請到教師管理「志願序收集」設定收集期間。
              </>
            )}
          </>,
        ),
      60,
    )
    return () => clearTimeout(t)
  }, [base.id]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}
export const forgetTerm = () => {
  try {
    sessionStorage.removeItem(SEEN)
  } catch {
    /* 讀不到就算了 */
  }
}
