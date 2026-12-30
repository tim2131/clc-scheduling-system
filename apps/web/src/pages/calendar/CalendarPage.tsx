import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  CALENDAR_MODES,
  conflictKey,
  courseTime,
  COURSE_TYPES,
  levelName,
  LEVELS,
  moveConflicts,
  NO_LEVEL,
  dayOff,
  occursOn,
  studentIssues,
  weekNo,
  DAYS,
  type CalendarMode,
  type Course,
} from '@sched/shared'
import { api } from '../../lib/api'
import { parseYmd, scheduleToday, ymd } from '../../lib/date'
import { ICONS } from '../../lib/icons'
import { isPhone, usePhone } from '../../lib/useMedia'
import { run, useData, usePatch, type Data } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { modalOpen, snack, toast } from '../../ui/store'
import { TermSelect } from '../../layout/ProgramBar'
import { Options } from '../common'
import { openConflicts, openIssues } from '../issues'
import { GGrid, GMonth, ListView } from './CalendarGrid'
import { CAL, dAdd, monOf, wdOf } from './calendarUtil'
import { openCourseView, openExportPreview } from './CourseView'
import { QuickView } from './QuickView'
import { useWeek } from './useWeek'
import { useCalendarDrag, type MoveTarget } from './useCalendarDrag'

type View = 'month' | 'week' | 'day' | 'list'
const VIEWS = [
  ['month', '月', 'Month'],
  ['week', '週', 'Week'],
  ['day', '日', 'Day'],
  ['list', '列表', 'List'],
] as const
/** 每次進站只主動提醒一次；提醒過的衝堂不重複跳 */
const warned = new Set<string>()

/** 拖曳、調整時數的步驟，由最近一次往回復原；離開頁面再回來還在 */
interface Step {
  id: string
  /** 調整後的時間，用來確認之後沒有再被改過 */
  to: string
  old: MoveTarget & { room?: string }
}
const STEPS: Step[] = []
const sig = (c: Pick<Course, 'days' | 'start' | 'dur'>) => [c.days.join(''), c.start, c.dur].join('|')

type CoursesRes = { courses: Course[]; warnings: unknown[] }

const byMode = (l: Course[], mode: CalendarMode, f: string) =>
  !f || mode === 'course'
    ? l
    : l.filter((c) =>
        mode === 'teacher'
          ? c.teacher === f
          : mode === 'room'
            ? c.room === f
            : c.level === f || (f === '選修' && c.type === '選修'),
      )

function filterOptions(d: Data, mode: CalendarMode): [string, (readonly [string, string])[]] | null {
  if (mode === 'teacher') return ['全部教師', d.teachers.map((x) => [x.id, x.name + ' 老師'] as const)]
  if (mode === 'room') return ['全部教室', d.rooms.map((x) => [x.id, x.name] as const)]
  if (mode === 'class')
    return [
      '全部級數',
      [
        ...[...LEVELS, NO_LEVEL]
          .filter((l) => d.list.some((c) => c.level === l))
          .map((l) => [l, levelName(l)] as const),
        ['選修', '選修課程'] as const,
      ],
    ]
  return null
}

export default function CalendarPage() {
  const d = useData()
  const patch = usePatch()
  const nav = useNavigate()
  // 手機一次看一天，其他裝置看一週
  const phone = usePhone()
  const [view, setView] = useState<View>(CAL.view || (isPhone() ? 'day' : 'week'))
  const [mode, setMode] = useState<CalendarMode>(CAL.mode)
  const [filter, setFilter] = useState(CAL.filter)
  const [type, setType] = useState(CAL.type)
  const [anchor, setAnchor] = useState<Date>(() =>
    CAL.anchor && CAL.term === d.term ? new Date(CAL.anchor) : scheduleToday(d.cur),
  )
  const [pop, setPop] = useState<{ id: string; el: HTMLElement; date: string } | null>(null)
  const closePop = useCallback(() => setPop(null), [])
  const bodyRef = useRef<HTMLDivElement>(null)

  // 換季別：停在那一季的開頭（本季則是今天），篩選條件重設
  const shown = useRef(d.term)
  useEffect(() => {
    if (shown.current === d.term) return
    shown.current = d.term
    setAnchor(scheduleToday(d.cur))
    setFilter('')
    setType('')
    setPop(null)
  }, [d.term, d.cur])
  useEffect(() => {
    Object.assign(CAL, { view, mode, filter, type, anchor: +anchor, term: d.term })
  }, [view, mode, filter, type, anchor, d.term])

  const list = byMode(
    d.list.filter((c) => !type || c.type === type),
    mode,
    filter,
  )

  const week = useWeek(list, monOf(anchor), d)

  // 有還沒處理的衝堂時主動提醒
  useEffect(() => {
    if (d.locked) return
    const fresh = d.openConflicts.filter((x) => !warned.has(conflictKey(x)))
    if (!fresh.length) return
    const t = setTimeout(() => {
      if (modalOpen()) return
      d.openConflicts.forEach((x) => warned.add(conflictKey(x)))
      openConflicts('衝堂提醒', '系統偵測到以下衝突，已在行事曆上以紅色斜線標記：')
    }, 400)
    return () => clearTimeout(t)
  }, [d.term]) // eslint-disable-line react-hooks/exhaustive-deps

  const shift = (n: number) => {
    setPop(null)
    if (view === 'month') setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() + n, 1))
    else setAnchor(dAdd(anchor, view === 'day' ? n : 7 * n))
  }
  const rangeLabel = () => {
    const a = anchor
    // 手機寬度有限，週、日檢視省略年份
    const y = (x: Date) => (phone ? '' : `${x.getFullYear()} 年 `)
    if (view === 'month') return `${a.getFullYear()} 年 ${a.getMonth() + 1} 月`
    if (view === 'day') return `${y(a)}${a.getMonth() + 1} 月 ${a.getDate()} 日（${DAYS[wdOf(a) - 1]}）`
    const m = monOf(a)
    const e = dAdd(m, 6)
    const wk = weekNo(ymd(m), d.cur.start)
    return (
      <>
        {`${y(m)}${m.getMonth() + 1} 月 ${m.getDate()} 日 – ${e.getMonth() === m.getMonth() ? '' : e.getMonth() + 1 + ' 月 '}${e.getDate()} 日`}
        {wk >= 1 && m <= parseYmd(d.cur.end) && <small>第 {wk} 週</small>}
      </>
    )
  }

  /** 可以復原的最近一步：之後又被改過或刪掉的課就略過，不會蓋掉後來的修改 */
  const undo = [...STEPS].reverse().find((s) => {
    const c = d.list.find((x) => x.id === s.id)
    return !!c && sig(c) === s.to
  })
  const back = async (s: Step) => {
    const r = await run(api.patch<CoursesRes>('/courses/' + s.id, { ...s.old, reason: '復原' }))
    if (!r) return
    STEPS.splice(STEPS.indexOf(s), 1)
    patch.courses(r.courses)
    const c = r.courses.find((x) => x.id === s.id)
    toast(c ? `已復原：${c.type === '選修' ? c.name : c.code} 回到 ${courseTime(c)}` : '已復原')
  }

  /** 移動或調整時數：先提醒衝堂與受影響的學生，完成後可以復原 */
  const move = (c: Course, t: MoveTarget, label: string) => {
    const save = async (to: MoveTarget, reason: string) => {
      const r = await run(api.patch<CoursesRes>('/courses/' + c.id, { ...to, reason }))
      if (r) patch.courses(r.courses)
      return r
    }
    openIssues(d, {
      title: `${c.code} 換時間提醒`,
      intro: (
        <>
          {c.code} {c.name}：<span className="nw">{courseTime(c)}</span> → <b className="nw">{courseTime(t)}</b>
          {t.room && <>，教室改為 {d.rName(t.room)}</>}
        </>
      ),
      hard: [
        ...moveConflicts(t.room ? { ...c, room: t.room } : c, t, d.courses, d.terms, d.tName, d.holidays),
        ...d.loanHits({ ...c, ...t, room: t.room ?? c.room }),
      ].map((text) => ({
        key: ['mv', c.id, t.days.join(''), t.start, t.dur, text].join('|'),
        text,
      })),
      rows: studentIssues(
        c.students.map(d.sById).filter((s) => !!s),
        { ...t, term: c.term, repeat: c.repeat, exclude: [c.id] },
        d.list,
        {
          term: d.term,
          clash: d.clash,
          program: d.program,
          fromStart: c.start,
          skipOther: true,
        },
      ),
      ok: '仍要調整',
      onOk: async () => {
        const r = await save(t, label)
        const now = r?.courses.find((x) => x.id === c.id)
        if (!now) return
        const done = now.code === c.code ? `${c.code} 已${label}` : `${c.code} 已${label}，代碼改為 ${now.code}`
        const step: Step = {
          id: c.id,
          to: sig(now),
          old: { days: c.days, start: c.start, dur: c.dur, ...(t.room ? { room: c.room } : {}) },
        }
        STEPS.push(step)
        snack(done, () => back(step))
      },
    })
  }

  useCalendarDrag(bodyRef, {
    enabled: !d.locked && (view === 'week' || view === 'day'),
    d,
    onOpen: (c, el) => setPop({ id: c.id, el, date: el.closest<HTMLElement>('.gcol')?.dataset.date ?? ymd(anchor) }),
    onMove: move,
    onStart: closePop,
  })

  const fopts = filterOptions(d, mode)
  const modeName = CALENDAR_MODES.find((x) => x[0] === mode)![1]
  const unit = view === 'month' ? '月' : view === 'day' ? '天' : '週'
  const popCourse = pop && d.cById(pop.id)
  return (
    <div className="calp">
      <div className="calhead">
        <div className="ch-term">
          <span className="chl">季別 :</span>
          <TermSelect id="calTerm" />
        </div>
        <div className="ch-tools noprint">
          <div className="seg" role="group" aria-label="檢視">
            {VIEWS.map(([k, l, en]) => (
              <button
                key={k}
                type="button"
                data-en={en}
                className={view === k ? 'on' : ''}
                aria-pressed={view === k}
                onClick={() => {
                  setPop(null)
                  setView(k)
                }}
              >
                {l}
              </button>
            ))}
          </div>
          <select
            className="in"
            aria-label="檢視模式"
            value={mode}
            onChange={(e) => {
              setMode(e.target.value as CalendarMode)
              setFilter('')
            }}
          >
            <Options items={CALENDAR_MODES} />
          </select>
          {fopts && (
            <select className="in" aria-label={fopts[0]} value={filter} onChange={(e) => setFilter(e.target.value)}>
              <Options placeholder={fopts[0]} items={fopts[1]} />
            </select>
          )}
          <select className="in" aria-label="課程類型" value={type} onChange={(e) => setType(e.target.value)}>
            <Options placeholder="全部類型" items={COURSE_TYPES} />
          </select>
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
      <div className="gnav noprint">
        {view === 'list' ? (
          <h3 className="grange">共 {list.length} 堂課</h3>
        ) : (
          <>
            <button type="button" className="btn sm ol" onClick={() => setAnchor(scheduleToday(d.cur))}>
              今天
            </button>
            <button
              type="button"
              className="gar"
              aria-label={'上一' + unit}
              onClick={() => shift(-1)}
              dangerouslySetInnerHTML={{ __html: ICONS.chev }}
            />
            <button
              type="button"
              className="gar nx"
              aria-label={'下一' + unit}
              onClick={() => shift(1)}
              dangerouslySetInnerHTML={{ __html: ICONS.chev }}
            />
            <h3 className="grange">{rangeLabel()}</h3>
            {view === 'week' && week.toggle}
          </>
        )}
        <div className="gacts">
          {!d.locked && (
            <>
              {!phone && (
                <button
                  type="button"
                  className="btn tb ol2"
                  id="calBack"
                  title="復原上一步拖曳或時數調整"
                  disabled={!undo}
                  onClick={() => undo && back(undo)}
                >
                  <Icon n="undo" /> 復原上一步
                </button>
              )}
              <button type="button" className="btn tb ok" onClick={() => nav('/builder')}>
                <Icon n="plus" /> 新增課程
              </button>
            </>
          )}
          <button
            type="button"
            className="btn tb ol2 ic"
            aria-label="一鍵列印"
            onClick={() => openExportPreview(modeName, '列印', list, mode)}
          >
            <Icon n="print" /> <span>一鍵列印</span>
          </button>
          <button
            type="button"
            className="btn tb ol2 ic"
            aria-label="匯出 Excel／PDF"
            onClick={() => openExportPreview(modeName, 'Excel', list, mode)}
          >
            <Icon n="export" /> <span>匯出 Excel／PDF</span>
          </button>
        </div>
        {view !== 'list' && (
          <p className="ghint">
            {view === 'month' ? (
              '點日期可切換到日檢視'
            ) : d.locked ? (
              '這一季已結束，只能查看'
            ) : phone ? (
              '點課程可以換時間、換老師或教室；點空白時段可新增課程'
            ) : (
              <>
                <span>按住課程拖曳可改時段・</span>
                <span className="wideonly">拖曳下緣可調整時數・</span>
                <span>點空白時段可新增課程</span>
              </>
            )}
          </p>
        )}
      </div>
      {phone && view === 'day' && (
        <div className="dstrip" role="group" aria-label="選擇日期">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => {
            const dt = dAdd(monOf(anchor), i)
            const on = ymd(dt) === ymd(anchor)
            const day = ymd(dt)
            const stop = day >= d.cur.start && day <= d.cur.end && dayOff(d.holidays, day)
            const n = stop ? 0 : list.filter((c) => occursOn(c, day, d.cur)).length
            return (
              <button key={i} type="button" className={on ? 'on' : ''} aria-pressed={on} onClick={() => setAnchor(dt)}>
                <small>{DAYS[i]!.slice(1)}</small>
                <b>{dt.getDate()}</b>
                <i>{stop ? '停課' : n ? n + ' 堂' : '—'}</i>
              </button>
            )
          })}
        </div>
      )}
      <div className="calbody">
        <div ref={bodyRef} className={view === 'week' || view === 'month' ? 'scroll calwrap' : ''}>
          {(view === 'week' || view === 'day') && (
            <GGrid
              list={list}
              dates={view === 'day' ? [anchor] : week.dates}
              drag={!d.locked}
              d={d}
              onSlot={d.locked ? undefined : (day, start) => nav(`/builder?day=${day}&start=${start}`)}
            />
          )}
          {view === 'month' && (
            <GMonth
              list={list}
              anchor={anchor}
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
        <div className="calend noprint">
          {!d.locked && (
            <button
              type="button"
              className="btn big pri"
              onClick={() => {
                const n = d.openConflicts.length
                const ign = d.conflicts.length - n
                if (n) openConflicts('衝堂提醒', `仍有 ${n} 筆衝突未處理：`)
                else toast(ign ? `排課資料已儲存，${ign} 筆衝突已忽略` : '排課資料已儲存，目前無衝突')
              }}
            >
              <Icon n="save" /> 儲存並檢核
            </button>
          )}
          <button type="button" className="btn big grey" onClick={() => nav('/dashboard')}>
            <Icon n="undo" /> 返回總覽
          </button>
        </div>
      </div>
      {pop && popCourse && (
        <QuickView c={popCourse} anchor={pop.el} date={pop.date} list={list} onMove={move} onClose={closePop} />
      )}
    </div>
  )
}
