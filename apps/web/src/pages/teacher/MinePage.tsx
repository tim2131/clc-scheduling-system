// 老師：我的課表（只能看），可以列印、匯出
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Bootstrap, Notice } from '@sched/shared'
import { api } from '../../lib/api'
import { scheduleToday } from '../../lib/date'
import { ICONS } from '../../lib/icons'
import { useData } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { NoticeList } from '../../ui/NoticeList'
import { GGrid } from '../calendar/CalendarGrid'
import { useWeek } from '../calendar/useWeek'
import { dAdd, md, monOf } from '../calendar/calendarUtil'
import { openCourseView, openExportPreview } from '../calendar/CourseView'
import { Panel } from '../common'

export default function MinePage() {
  const d = useData()
  const qc = useQueryClient()
  const seen = useCallback(async () => {
    const r = await api.post<{ notices: Notice[] }>('/notices/read').catch(() => null)
    if (r) qc.setQueriesData<Bootstrap>({ queryKey: ['bootstrap'] }, (b) => b && { ...b, notices: r.notices })
  }, [qc])
  const [mon, setMon] = useState(() => monOf(scheduleToday(d.cur)))
  const shown = useRef(d.term)
  useEffect(() => {
    if (shown.current === d.term) return
    shown.current = d.term
    setMon(monOf(scheduleToday(d.cur)))
  }, [d.term, d.cur])
  const me = d.tById(d.me.teacherId ?? '')
  // 草稿還沒發布，不算在老師的課表裡
  const list = d.list.filter((c) => c.teacher === me?.id && c.status === '正常')
  const week = useWeek(list, mon, d)
  if (!me)
    return (
      <Panel title="[我的課表]">
        <p>這個帳號沒有連結教師資料，請聯絡管理者。</p>
      </Panel>
    )
  const st = d.tState(me)
  const arrow = (n: number, label: string) => (
    <button
      type="button"
      className={'gar' + (n > 0 ? ' nx' : '')}
      aria-label={label}
      onClick={() => setMon(dAdd(mon, 7 * n))}
      dangerouslySetInnerHTML={{ __html: ICONS.chev }}
    />
  )
  return (
    <>
      <Panel
        title={
          <>
            [我的課表]{' '}
            <span className="sub">
              {me.name} 老師・{d.term}
            </span>
          </>
        }
      >
        <div className="row" style={{ marginBottom: 14, gap: '10px 18px' }}>
          <span>
            每週授課 <b>{d.tHours(me.id)}</b> / {me.base} 小時
          </span>
          <span className="chip" style={{ background: st.bg }}>
            {st.label}
          </span>
          <span className="muted">{d.tSplit(me.id)}</span>
          <span className="right row noprint">
            <button
              type="button"
              className="btn sm ol"
              style={{ minWidth: 0 }}
              onClick={() => openExportPreview(`${me.name} 老師課表`, '列印', list)}
            >
              <Icon n="print" /> 列印
            </button>
            <button
              type="button"
              className="btn sm blue"
              onClick={() => openExportPreview(`${me.name} 老師課表`, 'Excel', list)}
            >
              <Icon n="export" /> 匯出
            </button>
          </span>
        </div>
        <div className="gnav mini noprint">
          {arrow(-1, '上一週')}
          <h3 className="grange">
            {mon.getFullYear()} 年 {md(mon)} – {md(dAdd(mon, 6))}
          </h3>
          {arrow(1, '下一週')}
          {week.toggle}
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
          onKeyDown={(e) => {
            const ev = e.key === 'Enter' && (e.target as HTMLElement).closest<HTMLElement>('.gev')
            if (ev && ev.dataset.c) openCourseView(ev.dataset.c)
          }}
        >
          <GGrid list={list} dates={week.dates} drag={false} d={d} />
        </div>
      </Panel>
      <NoticeList list={d.notices} onSeen={seen} />
    </>
  )
}
