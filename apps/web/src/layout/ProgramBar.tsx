// 課程類別與季別切換：四季班／暑期短期班／遊學團各有自己的課程與學生，教師與教室共用
import { useNavigate } from 'react-router-dom'
import { PROGRAM_KEYS, PROGRAMS, termRange, type Program, type Term } from '@sched/shared'
import { useData, usePrefetchTerm, type Data } from '../state/data'
import { setViewTerm } from '../state/view'
import { Icon } from '../ui/Icon'
import { closeModal, openModal, toast } from '../ui/store'

/** 哪些頁面要顯示這一列（系統設定、志願、下一季分配不分季別） */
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

/** 換季別；還沒開放的季別說明原因，不切換 */
export function pickTerm(d: Data, t: Term, nav: (to: string) => void) {
  if (t.id === d.term) return
  if (t.state !== 'closed') {
    setViewTerm(t.id === d.base.id ? '' : t.id)
    toast(`已切換到${t.id}`)
    return
  }
  const isNext = t.id === d.next?.id
  const go = isNext && d.can('admin')
  openModal({
    title: `${t.id}還沒有課表`,
    cls: 'sm',
    body: (
      <>
        <p>
          開課日期：<b>{termRange(t)}</b>
        </p>
        <p className="muted">
          {go
            ? '可以把本季課程帶到下一季，學生自動升級，確認後再發佈。'
            : isNext
              ? '排課老師發佈後，就可以在這裡查看。'
              : '要先發佈前一季的課表，才能開始排這一季。'}
        </p>
      </>
    ),
    foot: (
      <>
        {go && (
          <button
            type="button"
            className="btn big pri"
            onClick={() => {
              closeModal()
              setViewTerm('')
              nav('/nextterm')
            }}
          >
            <Icon n="arrow" /> 開始自動分配
          </button>
        )}
        <button type="button" className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回
        </button>
      </>
    ),
  })
}

/** 每個類別先顯示哪一季：四季班是本季，其他類別是最近的一期 */
const firstOf = (d: Data, p: Program) =>
  p === 'reg' ? d.base : d.terms.filter((t) => t.program === p).sort((a, b) => (a.start < b.start ? -1 : 1))[0]

export function ProgramBar({ page }: { page: string }) {
  const d = useData()
  const nav = useNavigate()
  const prefetch = usePrefetchTerm()
  if (!PAGES.includes(page)) return null
  // 分班老師判定級數，遊學團不分級所以不列
  const programs = PROGRAM_KEYS.filter((p) => !(page === 'placement' && p === 'tour'))
  const terms = d.terms.filter((t) => t.program === d.program)
  const shared = page === 'teachers' || page === 'rooms'
  return (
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
              if (t && p !== d.program) pickTerm(d, t, nav)
            }}
          >
            {PROGRAMS[p].label}
          </button>
        ))}
      </div>
      {terms.length > 1 && (
        <select
          className="in pgs"
          aria-label="季別"
          value={d.term}
          onChange={(e) => {
            const t = d.termById(e.target.value)
            if (t) pickTerm(d, t, nav)
          }}
        >
          {terms.map((t) => (
            <option key={t.id} value={t.id}>
              {t.id}
              {t.id === d.base.id ? '（本季）' : t.id === d.next?.id ? '（下一季）' : ''}
            </option>
          ))}
        </select>
      )}
      <span className="pgt">
        {shared ? (
          <>
            <span className="nw">教師與教室由所有類別共用，</span>
            <span className="nw">時數與占用合併計算</span>
          </>
        ) : (
          <>
            {terms.length < 2 && <b>{d.cur.id}　</b>}
            <span className="nw">{termRange(d.cur)}</span>
          </>
        )}
      </span>
    </div>
  )
}
