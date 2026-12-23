// 週／日格線、月曆、列表：行事曆頁和老師的「我的課表」共用
import { useState, type CSSProperties } from 'react'
import { DAYS, daysName, heat, hs, NO_LEVEL, occursOn, overCap, slotsOf, timeRange, type Course } from '@sched/shared'
import { ymd } from '../../lib/date'
import type { Data } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { openCourseView } from './CourseView'
import { dAdd, GC, gLayout, md, monOf, sameD, wdOf } from './calendarUtil'

function GEvent({ c, k, n, drag, d }: { c: Course; k: number; n: number; drag: boolean; d: Data }) {
  const rm = d.rById(c.room)
  const over = overCap(c, rm)
  return (
    <div
      className={'gev ' + heat(c) + (d.isConf(c) ? ' cf' : '') + (n >= 2 ? ' par' : '') + (c.dur === 1 ? ' sh' : '')}
      data-c={c.id}
      style={{
        top: (c.start - GC.H0) * GC.RH + 1,
        height: c.dur * GC.RH - 3,
        left: `calc(${k}/${n}*100% + 2px)`,
        width: `calc(100%/${n} - 4px)`,
      }}
      tabIndex={0}
      role="button"
      aria-label={`${c.code} ${c.name} ${timeRange(c)}`}
      title={`${c.code} ${c.name} ${timeRange(c)}`}
    >
      {over && (
        <i className="ocb" title="超過教室容納">
          !
        </i>
      )}
      <div className="g1">
        <b data-en={c.type === '選修' ? 'Elec.' : undefined}>{c.code}</b>
        <span>{c.name}</span>
      </div>
      <div className="g2">{timeRange(c)}</div>
      <div className="g3">
        <span>{c.room}</span>
        <i>・</i>
        <span>{d.tName(c.teacher)}</span>
      </div>
      <div className="g4" data-en={c.type === '選修' ? 'Open' : undefined}>
        {c.type === '選修' ? (
          '選課中'
        ) : (
          <>
            {c.students.length}/{c.cap}
            <u> 人</u>
          </>
        )}
      </div>
      {drag && <span className="rz" title="拖曳調整時數" />}
    </div>
  )
}

const WEEKEND = 'cal-weekend'
const readWeekend = () => {
  try {
    return localStorage.getItem(WEEKEND) === 'open'
  } catch {
    return false
  }
}

/** 週末沒課時收成右邊一條（點一下展開），空間讓給平日；有課就一定顯示 */
function useWeekend() {
  const [open, setOpen] = useState(readWeekend)
  const toggle = () => {
    setOpen(!open)
    try {
      localStorage.setItem(WEEKEND, open ? 'closed' : 'open')
    } catch {
      /* 無痕模式不能存，這次有效就好 */
    }
  }
  return [open, toggle] as const
}

export function GGrid({
  list,
  dates,
  drag,
  d,
  onSlot,
}: {
  list: Course[]
  dates: Date[]
  /** 可以拖曳、點空白時段新增（管理者） */
  drag: boolean
  d: Data
  onSlot?: (day: number, start: number) => void
}) {
  const slots = slotsOf(d.program)
  const hrs: number[] = []
  for (let h = GC.H0; h < GC.H1; h++) hrs.push(h)
  const H = (GC.H1 - GC.H0) * GC.RH
  const now = new Date()
  const nowH = now.getHours() + now.getMinutes() / 60
  const [wkOpen, toggleWk] = useWeekend()
  const all = dates.map((dt) => {
    const day = ymd(dt)
    const lay = gLayout(list.filter((c) => occursOn(c, day, d.cur)))
    const most = Math.max(0, ...lay.map((o) => o.n))
    return {
      dt,
      wd: wdOf(dt),
      on: day >= d.cur.start && day <= d.cur.end,
      lay,
      // 同時段班級多的那天給寬一點
      w: most >= 4 ? 2.6 : most === 3 ? 2 : most === 2 ? 1.4 : 1,
    }
  })
  // 一週檢視、而且週六日都沒課：可以收起來
  const idle = all.length === 7 && all.slice(5).every((c) => !c.lay.length)
  const folded = idle && !wkOpen
  const cols = folded ? all.slice(0, 5) : all
  const vars = {
    '--n': cols.length,
    '--gc': cols.map((c) => `minmax(0,${c.w}fr)`).join(' '),
    '--wt': cols.reduce((a, c) => a + c.w, 0).toFixed(2),
  } as CSSProperties
  return (
    <div className={'gcal' + (folded ? ' wkoff' : '')} style={vars}>
      {idle && (
        <button
          type="button"
          className={'gwk noprint' + (folded && all.slice(5).some((c) => sameD(c.dt, now)) ? ' today' : '')}
          aria-expanded={!folded}
          aria-label={folded ? '展開週末' : '收合週末'}
          title={folded ? '展開週末' : '收合週末'}
          onClick={toggleWk}
        >
          <Icon n="chev" />
          {folded && <span>週末沒有課</span>}
        </button>
      )}
      <div className="gh">
        <div className="gcorner">時段</div>
        {cols.map(({ dt, wd }) => (
          <div key={+dt} className={'gdh' + (sameD(dt, now) ? ' today' : '')}>
            <span>{DAYS[wd - 1]}</span>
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
          {slots.map((s, i) => (
            <em key={i} style={{ top: (s[0] - GC.H0) * GC.RH, height: (s[1] - s[0]) * GC.RH }}>
              時段{i + 1}
            </em>
          ))}
        </div>
        <div className="gcols">
          {cols.map(({ dt, wd, on, lay }) => (
            <div
              key={+dt}
              className={'gcol' + (sameD(dt, now) ? ' today' : '') + (on ? '' : ' off')}
              data-d={wd}
              style={{ height: H }}
            >
              {slots.map((s, i) => (
                <div
                  key={i}
                  className="gslot"
                  style={{ top: (s[0] - GC.H0) * GC.RH, height: (s[1] - s[0]) * GC.RH }}
                  onClick={() => on && onSlot?.(wd, s[0])}
                >
                  {drag && (
                    <span>
                      ＋ 新增 {DAYS[wd - 1]!.slice(1)} 時段{i + 1}
                    </span>
                  )}
                </div>
              ))}
              <div className="glunch" style={{ top: (12 - GC.H0) * GC.RH, height: GC.RH }}>
                <span>午休</span>
              </div>
              {lay.map((o) => (
                <GEvent key={o.c.id} c={o.c} k={o.k} n={o.n} drag={drag} d={d} />
              ))}
              {sameD(dt, now) && nowH >= GC.H0 && nowH < GC.H1 && (
                <div className="gnow" style={{ top: (nowH - GC.H0) * GC.RH }} />
              )}
              {!on && <div className="goff">非上課期間</div>}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function GMonth({
  list,
  anchor,
  d,
  onDay,
  onCourse,
}: {
  list: Course[]
  anchor: Date
  d: Data
  onDay: (dt: Date) => void
  onCourse: (c: Course, el: HTMLElement) => void
}) {
  const now = new Date()
  const first = monOf(new Date(anchor.getFullYear(), anchor.getMonth(), 1))
  return (
    <div className="gmon">
      <div className="gmh">
        {DAYS.map((x) => (
          <span key={x}>{x}</span>
        ))}
      </div>
      <div className="gmg">
        {Array.from({ length: 42 }, (_, i) => {
          const dt = dAdd(first, i)
          const day = ymd(dt)
          const evs = list.filter((c) => occursOn(c, day, d.cur)).sort((x, y) => x.start - y.start)
          const more = evs.length - 3
          return (
            <div
              key={day}
              className={'gmd' + (dt.getMonth() !== anchor.getMonth() ? ' out' : '') + (sameD(dt, now) ? ' today' : '')}
            >
              <button type="button" className="gmn" aria-label={'檢視 ' + md(dt)} onClick={() => onDay(dt)}>
                {dt.getDate() === 1 && (
                  <span className="gm1">
                    {dt.getMonth() + 1}
                    <em>月</em>
                    <i>/</i>
                  </span>
                )}
                {dt.getDate()}
              </button>
              {evs.slice(0, 3).map((c) => (
                <span
                  key={c.id}
                  className={'gmx ' + heat(c) + (d.isConf(c) ? ' cf' : '')}
                  role="button"
                  tabIndex={0}
                  aria-label={`${c.code} ${c.name} ${timeRange(c)}`}
                  onClick={(e) => onCourse(c, e.currentTarget)}
                  onKeyDown={(e) => e.key === 'Enter' && onCourse(c, e.currentTarget)}
                >
                  <i />
                  <time>{hs(c.start)}</time>
                  <b>{c.code}</b>
                  <span>{c.name}</span>
                </span>
              ))}
              {more > 0 && (
                <button type="button" className="gmore" data-n={more} onClick={() => onDay(dt)}>
                  還有 {more} 堂
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function ListView({ list, d }: { list: Course[]; d: Data }) {
  const l = [...list].sort((a, b) => a.start - b.start || a.days[0]! - b.days[0]! || (a.code < b.code ? -1 : 1))
  if (!l.length) return <p className="muted plnone">目前沒有課程</p>
  return (
    <div className="scroll">
      <table className="tbl z nw">
        <thead>
          <tr>
            <th>班別</th>
            <th>課程名稱</th>
            <th>星期</th>
            <th>時段</th>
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
              <td>
                <button type="button" className="lnk" onClick={() => openCourseView(c.id)}>
                  <b>{c.code}</b>
                </button>
                {c.grp && <span className="chip gy">同時段多班</span>}
              </td>
              <td>{c.name}</td>
              <td>{daysName(c.days)}</td>
              <td>{timeRange(c)}</td>
              <td>{c.level === NO_LEVEL ? '團體' : c.type}</td>
              <td>{d.tName(c.teacher)}</td>
              <td>
                {c.room}
                {d.isConf(c) && (
                  <span className="chip red" style={{ marginLeft: 6 }}>
                    衝堂
                  </span>
                )}
              </td>
              <td>{c.type === '選修' ? '選課中' : c.students.length + '/' + c.cap}</td>
              <td>
                <span className={'pill ' + (c.status === '正常' ? 'p-ok' : 'p-draft')}>{c.status}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
