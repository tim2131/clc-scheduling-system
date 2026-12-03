import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  CALENDAR_MODES,
  DAYS,
  heat,
  hl,
  hs,
  LEVELS,
  moveConflicts,
  NEXT_TERM,
  overCap,
  slotName,
  slotOf,
  SLOTS,
  TERM,
  type CalendarMode,
  type Course,
} from '@sched/shared'
import { api } from '../../lib/api'
import { scheduleToday } from '../../lib/date'
import { ICONS } from '../../lib/icons'
import { run, useData, usePatch, type Data } from '../../state/data'
import { setViewTerm, termShort, useViewTerm } from '../../state/view'
import { Icon } from '../../ui/Icon'
import { alertBox, confirmBox, snack, toast } from '../../ui/store'
import { Options } from '../common'
import { openCourseView, openExportPreview } from './CourseView'
import { openSlotCompare } from './SlotCompare'
import { dAdd, GC, gLayout, inTerm, md, monOf, sameD, termRange, wdOf } from './calendarUtil'

type View = 'month' | 'week' | 'day' | 'list'
// 跨頁保留行事曆的檢視狀態（與原型的 S.cal 相同）
const CAL = {
  view: 'week' as View,
  mode: 'course' as CalendarMode,
  filter: '',
  anchor: 0,
  anchorTerm: '',
  seenConflict: false,
}

type CoursesRes = { courses: Course[]; warnings: unknown[] }

function filterCourses(d: Data, term: string, mode: CalendarMode, f: string) {
  let l = d.courses.filter((c) => c.term === term)
  if (mode === 'teacher' && f) l = l.filter((c) => c.teacher === f)
  if (mode === 'room' && f) l = l.filter((c) => c.room === f)
  if (mode === 'class' && f) l = l.filter((c) => c.level === f || (f === '選修' && c.type === '選修'))
  return l
}

/* ---------- 快速預覽卡 ---------- */
function GPop({ c, anchor, list, onClose }: { c: Course; anchor: HTMLElement; list: Course[]; onClose: () => void }) {
  const d = useData()
  const nav = useNavigate()
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<CSSProperties>({ visibility: 'hidden' })
  const tc = d.tById(c.teacher)
  const rm = d.rById(c.room)
  const same = list.filter((x) => x.day === c.day && x.start < c.start + c.dur && c.start < x.start + x.dur)

  useLayoutEffect(() => {
    const p = ref.current
    if (!p) return
    const r = anchor.getBoundingClientRect()
    const z = parseFloat(document.documentElement.style.zoom) || 1
    const pw = p.offsetWidth,
      ph = p.offsetHeight
    const vw = innerWidth / z,
      vh = innerHeight / z
    let x = r.right / z + 8,
      y = r.top / z
    if (x + pw > vw - 8) x = r.left / z - pw - 8
    if (x < 8) x = Math.max(8, (vw - pw) / 2)
    if (y + ph > vh - 8) y = Math.max(8, vh - ph - 8)
    setPos({ left: x, top: y })
  }, [anchor, c.id])

  useEffect(() => {
    const down = (e: MouseEvent) => {
      const t = e.target as HTMLElement
      if (ref.current && !ref.current.contains(t) && !t.closest('.gev')) onClose()
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('mousedown', down)
      document.removeEventListener('keydown', key)
    }
  }, [onClose])

  return (
    <div id="gpop" className="gpop" role="dialog" aria-label={c.code + ' ' + c.name} ref={ref} style={pos}>
      <div className="gpt">
        <button className="gpx" aria-label="關閉" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="gpb">
        <i className={'gsw ' + heat(c)} />
        <div>
          <h4>
            {c.code} {c.name}
          </h4>
          <p>
            {DAYS[c.day - 1]}・{hs(c.start)}–{hs(c.start + c.dur)}（{slotName(c.slot)}）
            <br />
            <span className="muted">{c.repeat}</span>
          </p>
        </div>
        <Icon n="user" c="#4a5b66" />
        <div>{tc?.name} 老師</div>
        <Icon n="school" c="#4a5b66" />
        <div>
          {rm?.name}・容納 {rm?.cap} 人{d.isConf(c) && <span className="chip red"> 衝堂</span>}
        </div>
        <Icon n="users" c="#4a5b66" />
        <div>
          {c.type === '選修' ? '選修課程，選課期間登記' : `學生 ${c.students.length} / 上限 ${c.cap} 人`}
          {overCap(c, rm) && <span className="chip red"> 超過教室容納</span>}
        </div>
      </div>
      <div className="gpf">
        <button
          className="btn sm ol"
          onClick={() => {
            onClose()
            openCourseView(c.id)
          }}
        >
          <Icon n="eye" /> 查看名單
        </button>
        {d.me.role === 'admin' && (
          <button
            className="btn sm pri"
            onClick={() => {
              onClose()
              nav('/edit/' + c.id)
            }}
          >
            <Icon n="pencil" /> 編輯課程
          </button>
        )}
        {same.length > 1 && (
          <button
            className="btn sm ol"
            onClick={() => {
              onClose()
              openSlotCompare(list, c.day, c.start)
            }}
          >
            同時段比對（{same.length} 班）
          </button>
        )}
      </div>
      {d.me.role === 'admin' && <p className="gph">提示：按住課程可拖曳到其他時段，拖曳下緣可調整時數</p>}
    </div>
  )
}

/* ---------- 週／日格線 ---------- */
function GEvent({ c, k, n, drag, d }: { c: Course; k: number; n: number; drag: boolean; d: Data }) {
  const tc = d.tById(c.teacher)
  const rm = d.rById(c.room)
  const top = (c.start - GC.H0) * GC.RH
  const h = c.dur * GC.RH
  return (
    <div
      className={'gev ' + heat(c) + (d.isConf(c) ? ' cf' : '') + (n >= 3 ? ' nar' : '')}
      data-c={c.id}
      style={{ top: top + 1, height: h - 3, left: `calc(${k}/${n}*100% + 2px)`, width: `calc(100%/${n} - 4px)` }}
      tabIndex={0}
      role="button"
      aria-label={`${c.code} ${c.name} ${hs(c.start)}–${hs(c.start + c.dur)}`}
    >
      {overCap(c, rm) && (
        <i className="ocb" title="超過教室容納">
          !
        </i>
      )}
      <div className="g1">
        <b>{c.code}</b>
        <span>{c.name}</span>
      </div>
      <div className="g2">
        {hs(c.start)}–{hs(c.start + c.dur)}
      </div>
      <div className="g3">
        {c.room}・{tc?.name}
      </div>
      <div className="g4">{c.type === '選修' ? '選課中' : c.students.length + '/' + (rm?.cap ?? '-') + ' 人'}</div>
      {drag && <span className="rz" title="拖曳調整時數" />}
    </div>
  )
}

export function GGrid({
  list,
  dates,
  drag,
  term,
  today,
  d,
  onSlot,
}: {
  list: Course[]
  dates: Date[]
  drag: boolean
  term: string
  today: Date
  d: Data
  onSlot: (day: number, start: number) => void
}) {
  const hrs: number[] = []
  for (let h = GC.H0; h < GC.H1; h++) hrs.push(h)
  const H = (GC.H1 - GC.H0) * GC.RH
  const now = new Date()
  const nowH = now.getHours() + now.getMinutes() / 60
  return (
    <div className="gcal" style={{ '--n': dates.length } as CSSProperties}>
      <div className="gh">
        <div className="gcorner">時段</div>
        {dates.map((dt) => (
          <div key={+dt} className={'gdh' + (sameD(dt, today) ? ' today' : '')}>
            <span>{DAYS[wdOf(dt) - 1]}</span>
            <b>{dt.getDate()}</b>
          </div>
        ))}
      </div>
      <div className="gbody">
        <div className="ggut" style={{ height: H }}>
          {hrs.map((h) => (
            <span key={h} style={{ top: (h - GC.H0) * GC.RH }}>
              {hs(h)}
            </span>
          ))}
          {SLOTS.map((s, i) => (
            <em key={i} style={{ top: (s[0] - GC.H0) * GC.RH, height: (s[1] - s[0]) * GC.RH }}>
              時段{i + 1}
            </em>
          ))}
        </div>
        <div className="gcols">
          {dates.map((dt) => {
            const wd = wdOf(dt)
            const on = inTerm(dt, term)
            const evs = on ? list.filter((c) => c.day === wd) : []
            const isToday = sameD(dt, today)
            return (
              <div
                key={+dt}
                className={'gcol' + (isToday ? ' today' : '') + (on ? '' : ' off')}
                data-d={wd}
                style={{ height: H }}
              >
                {SLOTS.map((s, i) => (
                  <div
                    key={i}
                    className="gslot"
                    data-s={i + 1}
                    style={{ top: (s[0] - GC.H0) * GC.RH, height: (s[1] - s[0]) * GC.RH }}
                    onClick={() => on && onSlot(wd, s[0])}
                  >
                    {d.me.role === 'admin' && (
                      <span>
                        ＋ 新增 {DAYS[wd - 1]!.slice(1)} 時段{i + 1}
                      </span>
                    )}
                  </div>
                ))}
                <div className="glunch" style={{ top: (12 - GC.H0) * GC.RH, height: GC.RH }}>
                  <span>午休</span>
                </div>
                {gLayout(evs).map((o) => (
                  <GEvent key={o.c.id} c={o.c} k={o.k} n={o.n} drag={drag} d={d} />
                ))}
                {isToday && nowH >= GC.H0 && nowH < GC.H1 && (
                  <div className="gnow" style={{ top: (nowH - GC.H0) * GC.RH }} />
                )}
                {!on && <div className="goff">非上課期間</div>}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function GMonth({
  list,
  anchor,
  term,
  today,
  d,
  onDay,
  onCourse,
}: {
  list: Course[]
  anchor: Date
  term: string
  today: Date
  d: Data
  onDay: (dt: Date) => void
  onCourse: (c: Course) => void
}) {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1)
  const st = monOf(first)
  return (
    <div className="gmon">
      <div className="gmh">
        {DAYS.map((x) => (
          <span key={x}>{x}</span>
        ))}
      </div>
      <div className="gmg">
        {Array.from({ length: 42 }, (_, i) => {
          const dt = dAdd(st, i)
          const wd = wdOf(dt)
          const evs = inTerm(dt, term) ? list.filter((c) => c.day === wd).sort((x, y) => x.start - y.start) : []
          return (
            <div
              key={i}
              className={
                'gmd' + (dt.getMonth() !== anchor.getMonth() ? ' out' : '') + (sameD(dt, today) ? ' today' : '')
              }
            >
              <button className="gmn" aria-label={'檢視 ' + md(dt)} onClick={() => onDay(dt)}>
                {dt.getDate() === 1 ? dt.getMonth() + 1 + '月 ' : ''}
                {dt.getDate()}
              </button>
              {evs.slice(0, 3).map((c) => (
                <span
                  key={c.id}
                  className={'gmx ' + heat(c) + (d.isConf(c) ? ' cf' : '')}
                  role="button"
                  tabIndex={0}
                  onClick={() => onCourse(c)}
                >
                  <i />
                  {hs(c.start)} <b>{c.code}</b> {c.name}
                </span>
              ))}
              {evs.length > 3 && (
                <button className="gmore" onClick={() => onDay(dt)}>
                  還有 {evs.length - 3} 堂
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function ListView({ list, d }: { list: Course[]; d: Data }) {
  const l = [...list].sort((a, b) => a.day - b.day || a.start - b.start)
  return (
    <div className="scroll">
      <table className="tbl z nw">
        <thead>
          <tr>
            <th>星期</th>
            <th>時段</th>
            <th>班別</th>
            <th>課程名稱</th>
            <th>類型</th>
            <th>授課教師</th>
            <th>教室</th>
            <th>人數</th>
            <th>狀態</th>
          </tr>
        </thead>
        <tbody>
          {l.map((c) => (
            <tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => openCourseView(c.id)}>
              <td>{DAYS[c.day - 1]}</td>
              <td>
                {hs(c.start)}–{hs(c.start + c.dur)}
              </td>
              <td>
                <b>{c.code}</b>
                {c.grp && <span className="chip gy"> 同時段多班</span>}
              </td>
              <td>{c.name}</td>
              <td>{c.type === '選修' ? '選修' : c.type === '小班' ? '小班' : '一般'}</td>
              <td>{d.tName(c.teacher)}</td>
              <td>
                {c.room}
                {d.isConf(c) && <span className="chip red"> 衝堂</span>}
              </td>
              <td>{c.type === '選修' ? '選課中' : c.students.length + '/' + c.cap}</td>
              <td>
                <span className={'pill ' + (c.status === '正常' ? 'p-ok' : 'p-draft')}>{c.status}</span>
              </td>
            </tr>
          ))}
          {!l.length && (
            <tr>
              <td colSpan={9} className="muted" style={{ textAlign: 'center', padding: 30 }}>
                目前沒有課程
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

/* ---------- 頁面 ---------- */
export default function CalendarPage() {
  const d = useData()
  const patch = usePatch()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const term = useViewTerm()
  const [view, setView] = useState<View>(CAL.view)
  const [mode, setMode] = useState<CalendarMode>(CAL.mode)
  const [filter, setFilter] = useState(CAL.filter)
  const today = scheduleToday(TERM)
  const termStart = (t: string) => (t === TERM ? today : (termRange(t)?.[0] ?? today))
  const [anchor, setAnchor] = useState<Date>(() =>
    CAL.anchor && CAL.anchorTerm === term ? new Date(CAL.anchor) : termStart(term),
  )
  const [pop, setPop] = useState<{ c: Course; el: HTMLElement } | null>(null)
  const [, force] = useState(0)
  const bodyRef = useRef<HTMLDivElement>(null)
  const undoStack = useRef<{ id: string; day: number; start: number; dur: number }[]>([])
  const isAdmin = d.me.role === 'admin'

  // ?term=next 從總覽直接看下一季
  useEffect(() => {
    if (params.get('term') === 'next' && d.settings.nextTermPublished) setViewTerm(NEXT_TERM)
  }, [params, d.settings.nextTermPublished])
  useEffect(() => {
    if (CAL.anchorTerm !== term) setAnchor(termStart(term))
    CAL.anchorTerm = term
  }, [term]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    Object.assign(CAL, { view, mode, filter, anchor: +anchor })
  }, [view, mode, filter, anchor])

  const list = filterCourses(d, term, mode, filter)

  // 第一次進來時提醒衝堂（與原型相同）
  useEffect(() => {
    const cf = d.conflicts.filter((x) => x.a.term === term)
    if (CAL.seenConflict || !cf.length || !isAdmin) return
    const t = setTimeout(() => {
      CAL.seenConflict = true
      alertBox(
        '衝堂提醒',
        <>
          系統偵測到同一時段有重複安排：
          <br />
          <b>
            {cf.map((x, i) => (
              <span key={i}>
                {DAYS[x.a.day - 1]} {hl(x.a.start)}・{x.a.room}（{x.a.code}、{x.b.code}）{x.kind}
                <br />
              </span>
            ))}
          </b>
          已在行事曆上以紅色斜線標記。
        </>,
      )
    }, 300)
    return () => clearTimeout(t)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const shift = (n: number) => {
    if (view === 'month') setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() + n, 1))
    else setAnchor(dAdd(anchor, view === 'day' ? n : 7 * n))
  }

  const rangeLabel = () => {
    const a = anchor
    if (view === 'month') return <>{`${a.getFullYear()} 年 ${a.getMonth() + 1} 月`}</>
    if (view === 'day')
      return <>{`${a.getFullYear()} 年 ${a.getMonth() + 1} 月 ${a.getDate()} 日（${DAYS[wdOf(a) - 1]}）`}</>
    const m = monOf(a)
    const e = dAdd(m, 6)
    const r = termRange(term)
    const wk = r ? Math.floor((+m - +monOf(r[0])) / 864e5 / 7) + 1 : 0
    return (
      <>
        {`${m.getFullYear()} 年 ${m.getMonth() + 1} 月 ${m.getDate()} 日 – ${e.getMonth() === m.getMonth() ? '' : e.getMonth() + 1 + ' 月 '}${e.getDate()} 日`}
        {wk >= 1 && r && m <= r[1] && <small>學期第 {wk} 週</small>}
      </>
    )
  }

  /** 移動或調整時數（會衝堂先確認），完成後可復原 */
  const applyMove = async (c: Course, day: number, start: number, dur: number, label: string, isUndo = false) => {
    const cf = moveConflicts(c, day, start, dur, d.courses, d.tName)
    if (cf.length && !isUndo) {
      const ok = await confirmBox({
        title: '移動後會衝堂',
        kind: 'danger',
        okText: '仍要' + label.replace(/ .*/, ''),
        msg: (
          <>
            {cf.map((x, i) => (
              <span key={i}>
                {x}
                <br />
              </span>
            ))}
            確定仍要{label}？
          </>
        ),
      })
      if (!ok) return force((n) => n + 1)
    }
    const prev = { id: c.id, day: c.day, start: c.start, dur: c.dur }
    const r = await run(api.patch<CoursesRes>('/courses/' + c.id, { day, start, dur, reason: isUndo ? '復原' : label }))
    if (!r) return force((n) => n + 1)
    patch.courses(r.courses)
    if (isUndo) return toast('已復原')
    undoStack.current.push(prev)
    const nc = r.courses.find((x) => x.id === c.id)
    snack(
      `已${label}：${c.code}${nc && nc.code !== c.code ? ' → ' + nc.code + '（時段改變，代碼自動更新）' : ''}`,
      async () => {
        const p = undoStack.current.pop()
        const cur = p && r.courses.find((x) => x.id === p.id)
        if (p && cur) await applyMove(cur, p.day, p.start, p.dur, '復原', true)
      },
    )
  }

  // 拖曳：移動（吸附到時段）與拖曳下緣調整時數；滑鼠與觸控都可用
  useEffect(() => {
    const root = bodyRef.current
    if (!root || !isAdmin || (view !== 'week' && view !== 'day')) return
    const z = () => parseFloat(document.documentElement.style.zoom) || 1
    const cols = () => [...root.querySelectorAll<HTMLElement>('.gcol')]
    const colAt = (x: number) =>
      cols().find((c) => {
        const r = c.getBoundingClientRect()
        return x >= r.left && x <= r.right
      })
    const yToH = (col: HTMLElement, y: number) => GC.H0 + (y - col.getBoundingClientRect().top) / z() / GC.RH
    const snapSlot = (h: number) => {
      let best = SLOTS[0]!
      SLOTS.forEach((s) => {
        if (Math.abs(h - (s[0] + s[1]) / 2) < Math.abs(h - (best[0] + best[1]) / 2)) best = s
      })
      return best[0]
    }
    const onDown = (e: PointerEvent) => {
      const ev = (e.target as HTMLElement).closest<HTMLElement>('.gev')
      if (!ev || e.button !== 0) return
      const c = d.cById(ev.dataset.c!)
      if (!c) return
      const rz = (e.target as HTMLElement).classList.contains('rz')
      const sx = e.clientX,
        sy = e.clientY
      let moved = false
      let ghost: HTMLElement | null = null
      let tgt: { day: number; start: number; dur: number } | null = null
      const off = yToH(colAt(sx) ?? (ev.parentElement as HTMLElement), sy) - c.start
      const g2 = ev.querySelector('.g2')
      const origG2 = g2?.textContent ?? ''
      const origH = ev.style.height
      const mv = (m: PointerEvent) => {
        if (!moved && Math.hypot(m.clientX - sx, m.clientY - sy) < 6) return
        if (!moved) {
          moved = true
          setPop(null)
          ev.classList.add('dragging')
          document.body.classList.add('gdragging')
          ghost = ev.cloneNode(true) as HTMLElement
          ghost.classList.add('gghost')
          ghost.classList.remove('dragging')
        }
        if (rz) {
          const h = yToH(ev.parentElement as HTMLElement, m.clientY)
          const dur = Math.max(1, Math.min(4, 18 - c.start, Math.round(h - c.start)))
          ev.style.height = dur * GC.RH - 3 + 'px'
          if (g2) g2.textContent = `${hs(c.start)}–${hs(c.start + dur)}`
          tgt = { day: c.day, start: c.start, dur }
          return
        }
        const col = colAt(m.clientX)
        if (!col || col.classList.contains('off') || !ghost) return
        const st = snapSlot(yToH(col, m.clientY) - off + c.dur / 2)
        const day = Number(col.dataset.d)
        if (ghost.parentElement !== col) col.appendChild(ghost)
        ghost.style.top = (st - GC.H0) * GC.RH + 1 + 'px'
        ghost.style.left = '2px'
        ghost.style.width = 'calc(100% - 4px)'
        const cf = moveConflicts(c, day, st, c.dur, d.courses, d.tName)
        ghost.classList.toggle('bad', cf.length > 0)
        const b = ghost.querySelector('.g1 b')
        if (b) b.textContent = c.type === '選修' ? '選修' : c.level + slotOf(st)
        const gg2 = ghost.querySelector('.g2')
        if (gg2) gg2.textContent = `${DAYS[day - 1]} ${hs(st)}–${hs(st + c.dur)}${cf.length ? '・會衝堂' : ''}`
        tgt = { day, start: st, dur: c.dur }
      }
      const up = () => {
        document.removeEventListener('pointermove', mv)
        document.removeEventListener('pointerup', up)
        document.removeEventListener('pointercancel', up)
        document.body.classList.remove('gdragging')
        ev.classList.remove('dragging')
        ;(ghost as HTMLElement | null)?.remove()
        if (!moved) return setPop({ c, el: ev })
        const t = tgt as { day: number; start: number; dur: number } | null
        // 把拖曳中改過的樣式還原，交給 React 依新資料重畫
        ev.style.height = origH
        if (g2) g2.textContent = origG2
        if (t && (t.day !== c.day || t.start !== c.start || t.dur !== c.dur))
          applyMove(
            c,
            t.day,
            t.start,
            t.dur,
            rz ? `調整時數為 ${t.dur} 小時` : `移到 ${DAYS[t.day - 1]} ${hs(t.start)}`,
          )
      }
      document.addEventListener('pointermove', mv)
      document.addEventListener('pointerup', up)
      document.addEventListener('pointercancel', up)
      e.preventDefault()
    }
    const onKey = (e: KeyboardEvent) => {
      const ev = (e.target as HTMLElement).closest<HTMLElement>('.gev')
      if (!ev || (e.key !== 'Enter' && e.key !== ' ')) return
      e.preventDefault()
      const c = d.cById(ev.dataset.c!)
      if (c) setPop({ c, el: ev })
    }
    root.addEventListener('pointerdown', onDown)
    root.addEventListener('keydown', onKey)
    return () => {
      root.removeEventListener('pointerdown', onDown)
      root.removeEventListener('keydown', onKey)
    }
  })

  // 老師帳號：只能看、不能拖
  useEffect(() => {
    if (isAdmin || (view !== 'week' && view !== 'day')) return
    const root = bodyRef.current
    if (!root) return
    const click = (e: MouseEvent) => {
      const ev = (e.target as HTMLElement).closest<HTMLElement>('.gev')
      const c = ev && d.cById(ev.dataset.c!)
      if (ev && c) setPop({ c, el: ev })
    }
    root.addEventListener('click', click)
    return () => root.removeEventListener('click', click)
  })

  const modeName = CALENDAR_MODES.find((x) => x[0] === mode)![1]
  const onSlot = (day: number, start: number) => isAdmin && nav(`/builder?day=${day}&start=${start}`)
  const unit = view === 'month' ? '月' : view === 'day' ? '天' : '週'

  return (
    <div className="calp">
      <div className="calhead">
        <div className="ch-term">
          <span className="chl">學期 :</span>
          <select
            className="in"
            id="calTerm"
            value={term}
            onChange={(e) => setViewTerm(e.target.value)}
            aria-label="學期"
          >
            <Options
              items={[
                [TERM, termShort(TERM)],
                ...(d.settings.nextTermPublished ? [[NEXT_TERM, termShort(NEXT_TERM)] as const] : []),
              ]}
            />
          </select>
        </div>
        <div className="ch-tools noprint">
          <div className="seg" id="calV" role="group" aria-label="檢視">
            {(
              [
                ['month', '月'],
                ['week', '週'],
                ['day', '日'],
                ['list', '列表'],
              ] as const
            ).map(([k, l]) => (
              <button key={k} className={view === k ? 'on' : ''} aria-pressed={view === k} onClick={() => setView(k)}>
                {l}
              </button>
            ))}
          </div>
          <select
            className="in"
            id="calM"
            aria-label="檢視模式"
            value={mode}
            onChange={(e) => {
              setMode(e.target.value as CalendarMode)
              setFilter('')
            }}
          >
            <Options items={CALENDAR_MODES} />
          </select>
          {mode === 'teacher' && (
            <select
              className="in"
              id="calF"
              aria-label="教師"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <Options items={[['', '全部教師'], ...d.teachers.map((x) => [x.id, x.name + ' 老師'] as const)]} />
            </select>
          )}
          {mode === 'room' && (
            <select
              className="in"
              id="calF"
              aria-label="教室"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <Options items={[['', '全部教室'], ...d.rooms.map((x) => [x.id, x.name] as const)]} />
            </select>
          )}
          {mode === 'class' && (
            <select
              className="in"
              id="calF"
              aria-label="級數"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <Options
                items={[
                  ['', '全部級數'],
                  ...LEVELS.filter((l) => d.courses.some((c) => c.level === l)).map((x) => [x, x + '級'] as const),
                  ['選修', '選修課程'],
                ]}
              />
            </select>
          )}
        </div>
        <div className="heat">
          <b>選課熱度 :</b>
          <div>
            <span>
              <i className="hg" />
              較少人選
            </span>
            <span>
              <i className="ho" />
              人數適中
            </span>
            <span>
              <i className="hr" />
              熱門時段
            </span>
          </div>
          <div>
            <span>
              <i className="he" />
              選修課程
            </span>
            <span>
              <i className="hc" />
              衝堂
            </span>
            <span>
              <i className="ocb" style={{ position: 'static', display: 'inline-grid' }}>
                !
              </i>
              超過教室容納
            </span>
          </div>
        </div>
      </div>
      {view !== 'list' && (
        <div className="gnav noprint">
          <button className="btn sm ol" id="gToday" onClick={() => setAnchor(termStart(term))}>
            今天
          </button>
          <button
            className="gar"
            id="gPrev"
            aria-label={'上一' + unit}
            onClick={() => shift(-1)}
            dangerouslySetInnerHTML={{ __html: ICONS.chev }}
          />
          <button
            className="gar nx"
            id="gNext"
            aria-label={'下一' + unit}
            onClick={() => shift(1)}
            dangerouslySetInnerHTML={{ __html: ICONS.chev }}
          />
          <h3 className="grange">{rangeLabel()}</h3>
          <span className="ghint">
            {view === 'month'
              ? '點日期可切換到日檢視'
              : isAdmin
                ? '按住課程拖曳可改時段・拖曳下緣可調整時數・點空白時段可新增課程'
                : '點課程可查看詳細資訊'}
          </span>
        </div>
      )}
      <div className="calbody">
        <div id="calBody" ref={bodyRef} className={view === 'week' || view === 'month' ? 'scroll calwrap' : ''}>
          {view === 'week' && (
            <GGrid
              list={list}
              dates={[0, 1, 2, 3, 4, 5, 6].map((i) => dAdd(monOf(anchor), i))}
              drag={isAdmin}
              term={term}
              today={today}
              d={d}
              onSlot={onSlot}
            />
          )}
          {view === 'day' && (
            <GGrid list={list} dates={[anchor]} drag={isAdmin} term={term} today={today} d={d} onSlot={onSlot} />
          )}
          {view === 'month' && (
            <GMonth
              list={list}
              anchor={anchor}
              term={term}
              today={today}
              d={d}
              onDay={(dt) => {
                setAnchor(dt)
                setView('day')
              }}
              onCourse={(c) => openCourseView(c.id)}
            />
          )}
          {view === 'list' && <ListView list={list} d={d} />}
        </div>
        <div className="calfoot noprint">
          <div className="cf-l">
            {isAdmin && (
              <button className="btn tb ok" id="calNew" onClick={() => nav('/builder')}>
                <Icon n="plus" /> 新增課程
              </button>
            )}
            <button className="btn tb ol2" id="calPrint" onClick={() => openExportPreview(modeName, '列印', list)}>
              <Icon n="print" /> 一鍵列印
            </button>
            <button className="btn tb ol2" id="calExp" onClick={() => openExportPreview(modeName, 'Excel', list)}>
              <Icon n="export" /> 匯出 Excel／PDF
            </button>
          </div>
          <div className="cf-c">
            {isAdmin && (
              <button
                className="btn big pri"
                id="calSave"
                onClick={() => {
                  const cf = d.conflicts.filter((x) => x.a.term === term)
                  if (cf.length)
                    alertBox(
                      '衝堂提醒',
                      <>
                        仍有 {cf.length} 筆衝突未處理：
                        <br />
                        {cf.map((x, i) => (
                          <span key={i}>
                            {DAYS[x.a.day - 1]} {hl(x.a.start)} {x.a.room}（{x.a.code}、{x.b.code}）{x.kind}
                            {x.who ? '：' + x.who.map((s) => d.sById(s)?.zh ?? s).join('、') : ''}
                            <br />
                          </span>
                        ))}
                        請點課程進入編輯調整。
                      </>,
                    )
                  else toast('排課資料已儲存，目前無衝突')
                }}
              >
                <Icon n="save" /> 儲存並檢核
              </button>
            )}
            <button className="btn big grey" id="calUndo" onClick={() => nav(isAdmin ? '/dashboard' : '/mine')}>
              <Icon n="undo" /> 返回{isAdmin ? '總覽' : '我的課表'}
            </button>
          </div>
          <div className="cf-r" />
        </div>
      </div>
      {pop && <GPop c={d.cById(pop.c.id) ?? pop.c} anchor={pop.el} list={list} onClose={() => setPop(null)} />}
    </div>
  )
}
