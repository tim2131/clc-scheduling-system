// 週／日格線、月曆、列表：行事曆頁和老師的「我的課表」共用
import type { CSSProperties } from 'react'
import {
  dayOff,
  DAYS,
  daysName,
  heat,
  hs,
  NO_LEVEL,
  occursOn,
  overCap,
  slotsOf,
  timeRange,
  type Course,
} from '@sched/shared'
import { isEnglish } from '../../i18n'
import { now as clock, ymd } from '../../lib/date'
import type { Data } from '../../state/data'
import { openCourseView } from './CourseView'
import { dAdd, GC, gLayout, md, monOf, sameD, wdOf } from './calendarUtil'

function GEvent({ c, k, n, drag, d }: { c: Course; k: number; n: number; drag: boolean; d: Data }) {
  const rm = d.rById(c.room)
  const over = overCap(c, rm)
  return (
    <div
      className={
        'gev ' +
        heat(c) +
        (d.isConf(c) ? ' cf' : '') +
        (n >= 2 ? ' par' : '') +
        (c.dur === 1 ? ' sh' : '') +
        (c.status === '草稿' ? ' dr' : '')
      }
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
        {!c.room && !c.teacher && n >= 2 ? (
          <span>未排</span>
        ) : (
          <>
            <span>{c.room || (n >= 2 ? '未排' : '未排教室')}</span>
            <i>・</i>
            <span>{c.teacher ? d.tName(c.teacher) : n >= 2 ? '未排' : '未排教師'}</span>
          </>
        )}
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
  const now = clock()
  const nowH = now.getHours() + now.getMinutes() / 60
  const cols = dates.map((dt) => {
    const day = ymd(dt)
    const on = day >= d.cur.start && day <= d.cur.end
    // 停課的日子不顯示課程，也不能在當天新增
    const stop = on ? dayOff(d.holidays, day) : undefined
    const lay = gLayout(stop ? [] : list.filter((c) => occursOn(c, day, d.cur)))
    const most = Math.max(0, ...lay.map((o) => o.n))
    return {
      dt,
      wd: wdOf(dt),
      on,
      stop,
      lay,
      // 同時段班級多的那天給寬一點
      w: most >= 4 ? 2.6 : most === 3 ? 2 : most === 2 ? 1.4 : 1,
    }
  })
  const vars = {
    '--n': dates.length,
    '--gc': cols.map((c) => `minmax(0,${c.w}fr)`).join(' '),
    '--wt': cols.reduce((a, c) => a + c.w, 0).toFixed(2),
  } as CSSProperties
  return (
    <div className="gcal" style={vars}>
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
          {cols.map(({ dt, wd, on, stop, lay }) => (
            <div
              key={+dt}
              className={'gcol' + (sameD(dt, now) ? ' today' : '') + (on ? '' : ' off') + (stop ? ' stop' : '')}
              data-d={wd}
              data-date={ymd(dt)}
              style={{ height: H }}
            >
              {(stop ? [] : slots).map((s, i) => (
                <div
                  key={i}
                  className={
                    'gslot' +
                    (onSlot ? ' can' : '') +
                    // 已經有課的時段不出現「新增」提示，免得壓在課程後面
                    (lay.some((o) => o.c.start < s[1] && s[0] < o.c.start + o.c.dur) ? ' has' : '')
                  }
                  style={{ top: (s[0] - GC.H0) * GC.RH, height: (s[1] - s[0]) * GC.RH }}
                  onClick={() => on && onSlot?.(wd, s[0])}
                >
                  {drag && (
                    <span>
                      <b>＋ 新增</b> <b>時段{i + 1}</b>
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
              {stop && (
                <div className="gstop">
                  <b>停課</b>
                  <span>{stop.name}</span>
                </div>
              )}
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
  const now = clock()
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
          const stop = day >= d.cur.start && day <= d.cur.end ? dayOff(d.holidays, day) : undefined
          const evs = stop ? [] : list.filter((c) => occursOn(c, day, d.cur)).sort((x, y) => x.start - y.start)
          const more = evs.length - 3
          return (
            <div
              key={day}
              className={
                'gmd' +
                (dt.getMonth() !== anchor.getMonth() ? ' out' : '') +
                (sameD(dt, now) ? ' today' : '') +
                (stop ? ' stop' : '')
              }
            >
              <button type="button" className="gmn" aria-label={'檢視 ' + md(dt)} onClick={() => onDay(dt)}>
                {dt.getDate() === 1 &&
                  (isEnglish() ? (
                    <span className="gm1">{dt.toLocaleString('en-US', { month: 'short' })} </span>
                  ) : (
                    <span className="gm1">
                      {dt.getMonth() + 1}
                      <em>月</em>
                      <i>/</i>
                    </span>
                  ))}
                {dt.getDate()}
              </button>
              {stop && (
                <div className="gmst">
                  <b>停課</b>
                  <span>{stop.name}</span>
                </div>
              )}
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
                {c.room || <span className="muted">未排教室</span>}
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
