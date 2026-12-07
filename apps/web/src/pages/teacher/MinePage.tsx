import { useState } from 'react'
import { courseNo, DAYS, hs, NEXT_TERM, TERM } from '@sched/shared'
import { scheduleToday } from '../../lib/date'
import { useData } from '../../state/data'
import { termShort } from '../../state/view'
import { Icon } from '../../ui/Icon'
import { GGrid } from '../calendar/CalendarPage'
import { openCourseView, openExportPreview } from '../calendar/CourseView'
import { dAdd, monOf, termRange } from '../calendar/calendarUtil'
import { Options } from '../common'
import { NoticeList } from '../../ui/NoticeList'
import { api } from '../../lib/api'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import type { Bootstrap, Notice } from '@sched/shared'

/** 老師視角：我的課表（只能看，不能拖） */
export default function MinePage() {
  const d = useData()
  const qc = useQueryClient()
  const seen = useCallback(async () => {
    const r = await api.post<{ notices: Notice[] }>('/notices/read').catch(() => null)
    if (r) qc.setQueryData<Bootstrap>(['bootstrap'], (b) => b && { ...b, notices: r.notices })
  }, [qc])
  const me = d.me.teacherId ? d.tById(d.me.teacherId) : undefined
  const [term, setTerm] = useState(TERM)
  if (!me)
    return (
      <div className="panel">
        <h2>[我的課表]</h2>
        <p>這個帳號沒有連結教師資料，請聯絡管理者。</p>
      </div>
    )
  const l = d.courses.filter((c) => c.teacher === me.id && c.term === term)
  const h = d.tHours(me.id)
  const st = d.tState(me)
  const anchor = term === TERM ? scheduleToday() : (termRange(term)?.[0] ?? scheduleToday())
  return (
    <>
      <div className="panel">
        <h2>
          [我的課表]{' '}
          <span className="sub">
            {me.name} 老師・{termShort(term)}
          </span>
        </h2>
        <div className="row" style={{ marginBottom: 14, gap: 18 }}>
          <span>
            本週授課 <b>{h}</b> / {me.base} 小時
          </span>
          <span className="chip" style={{ background: st.bg }}>
            {st.label}
          </span>
          {d.settings.nextTermPublished && (
            <select
              className="in"
              style={{ width: 'auto' }}
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              aria-label="學期"
            >
              <Options
                items={[
                  [TERM, termShort(TERM)],
                  [NEXT_TERM, termShort(NEXT_TERM)],
                ]}
              />
            </select>
          )}
          <span className="right row">
            <button
              className="btn sm ol"
              style={{ minWidth: 0 }}
              id="myPrint"
              onClick={() => openExportPreview(`${me.name} 老師課表`, '列印', l)}
            >
              <Icon n="print" /> 列印
            </button>
            <button
              className="btn sm blue"
              id="myExp"
              onClick={() => openExportPreview(`${me.name} 老師課表`, 'Excel', l)}
            >
              <Icon n="export" /> 匯出
            </button>
          </span>
        </div>
        <p className="small muted swipe">
          <Icon n="arrow" /> 週視圖可左右滑動
        </p>
        <div
          className="scroll calwrap"
          onClick={(e) => {
            const ev = (e.target as HTMLElement).closest<HTMLElement>('.gev')
            if (ev?.dataset.c) openCourseView(ev.dataset.c)
          }}
        >
          <GGrid
            list={l}
            dates={[0, 1, 2, 3, 4, 5, 6].map((i) => dAdd(monOf(anchor), i))}
            drag={false}
            term={term}
            today={scheduleToday()}
            d={d}
            onSlot={() => {}}
          />
        </div>
      </div>
      <NoticeList list={d.notices} onSeen={seen} />
      <div className="panel">
        <h2>本季授課清單</h2>
        <div className="scroll">
          <table className="tbl z">
            <thead>
              <tr>
                <th>課程代碼</th>
                <th>班別</th>
                <th>課程</th>
                <th>時段</th>
                <th>教室</th>
                <th>人數</th>
              </tr>
            </thead>
            <tbody>
              {l
                .sort((a, b) => a.day - b.day || a.start - b.start)
                .map((c) => (
                  <tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => openCourseView(c.id)}>
                    <td>{courseNo(c.level, c.slot, c.sec)}</td>
                    <td>{c.code}</td>
                    <td>{c.name}</td>
                    <td>
                      {DAYS[c.day - 1]} {hs(c.start)}–{hs(c.start + c.dur)}
                    </td>
                    <td>{c.room}</td>
                    <td>{c.type === '選修' ? '選課中' : c.students.length + '/' + c.cap}</td>
                  </tr>
                ))}
              {!l.length && (
                <tr>
                  <td colSpan={6} className="muted">
                    這學期沒有排課
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="note blue" style={{ marginTop: 14 }}>
          <Icon n="info" c="#4a5b66" />
          <div>老師權限：可查看自己的課表、批次修改學生級數（學生管理），並填寫／更新個人開課志願與偏好時段。</div>
        </div>
      </div>
    </>
  )
}
