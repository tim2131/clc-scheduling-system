// 點課程出現的快速預覽卡
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { useNavigate } from 'react-router-dom'
import { daysName, dowOf, heat, occursOn, overCap, repeatText, slotTag, timeRange, type Course } from '@sched/shared'
import { usePhone } from '../../lib/useMedia'
import { useData } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { zoomOf } from './calendarUtil'
import { openCourseView } from './CourseView'
import { openSlotCompare } from './SlotCompare'
import { openTimePicker } from './TimePicker'

export function QuickView({
  c,
  anchor,
  date,
  list,
  onMove,
  onClose,
}: {
  c: Course
  anchor: HTMLElement
  /** 點的是星期幾那一欄 */
  date: string
  list: Course[]
  onMove: Parameters<typeof openTimePicker>[1]
  onClose: () => void
}) {
  const d = useData()
  const nav = useNavigate()
  const phone = usePhone()
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<CSSProperties>({ visibility: 'hidden' })
  const rm = d.rById(c.room)
  /** 已結束的季別只能查看 */
  const admin = d.can('admin') && !d.locked
  /** 點的那一天實際有上的課 */
  const today = list.filter((x) => occursOn(x, date, d.cur))
  const same = today.filter((x) => x.start < c.start + c.dur && c.start < x.start + x.dur)

  useLayoutEffect(() => {
    const p = ref.current
    if (!p) return
    // 手機固定從下方滑出，不用算位置
    if (phone) return setPos({})
    const r = anchor.getBoundingClientRect()
    const z = zoomOf()
    const [pw, ph] = [p.offsetWidth, p.offsetHeight]
    const [vw, vh] = [innerWidth / z, innerHeight / z]
    let x = r.right / z + 8
    let y = r.top / z
    if (x + pw > vw - 8) x = r.left / z - pw - 8
    if (x < 8) x = Math.max(8, (vw - pw) / 2)
    if (y + ph > vh - 8) y = vh - ph - 8
    setPos({ left: x, top: Math.max(8, y) })
  }, [anchor, c.id, phone])

  useEffect(() => {
    const down = (e: MouseEvent) => {
      const t = e.target as HTMLElement
      if (ref.current && !ref.current.contains(t) && !t.closest('.gev,.gmx')) onClose()
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('mousedown', down)
      document.removeEventListener('keydown', key)
    }
  }, [onClose])

  const go = (fn: () => void) => () => {
    onClose()
    fn()
  }
  return (
    <>
      {phone && <div className="gpmask" onClick={onClose} />}
      <div
        id="gpop"
        className={'gpop' + (phone ? ' sheet' : '')}
        role="dialog"
        aria-label={c.code + ' ' + c.name}
        ref={ref}
        style={pos}
      >
        <div className="gpt">
          <button type="button" className="gpx" aria-label="關閉" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="gpb">
          <i className={'gsw ' + heat(c)} />
          <div>
            <h4>
              {c.code} {c.name}
              {c.status === '草稿' && <span className="pill p-draft">草稿</span>}
            </h4>
            <p>
              {daysName(c.days)}・{timeRange(c)}（{slotTag(String(c.slot))}）
              <br />
              <span className="muted">{repeatText(c, d.termById(c.term))}</span>
            </p>
          </div>
          <Icon n="user" c="#4a5b66" />
          <div>{c.teacher ? d.tName(c.teacher) + ' 老師' : '未排教師'}</div>
          <Icon n="school" c="#4a5b66" />
          <div>
            {rm ? `${rm.name}・容納 ${rm.cap} 人` : '未排教室'}
            {d.isConf(c) && <span className="chip red">衝堂</span>}
          </div>
          <Icon n="users" c="#4a5b66" />
          <div>
            {c.type === '選修' ? '選修課程，選課期間登記' : `學生 ${c.students.length} / 上限 ${c.cap} 人`}
            {overCap(c, rm) && <span className="chip red">超過教室容納</span>}
          </div>
        </div>
        <div className="gpf">
          <button type="button" className="btn sm ol" onClick={go(() => openCourseView(c.id))}>
            <Icon n="eye" /> 查看名單
          </button>
          {admin && (
            <button type="button" className="btn sm ol" onClick={go(() => openTimePicker(c, onMove))}>
              <Icon n="clock" /> 換時間
            </button>
          )}
          {admin && phone && (
            <>
              <button type="button" className="btn sm ol" onClick={go(() => nav(`/edit/${c.id}?step=t`))}>
                <Icon n="teacherBoard" /> 換老師
              </button>
              <button type="button" className="btn sm ol" onClick={go(() => nav(`/edit/${c.id}?step=r`))}>
                <Icon n="school" /> 換教室
              </button>
            </>
          )}
          {admin && (
            <button type="button" className="btn sm pri" onClick={go(() => nav('/edit/' + c.id))}>
              <Icon n="pencil" /> 編輯課程
            </button>
          )}
          {admin && same.length > 1 && (
            <button
              type="button"
              className="btn sm ol"
              onClick={go(() => openSlotCompare(today, dowOf(date), c.start))}
            >
              同時段比對（{same.length} 班）
            </button>
          )}
        </div>
        {d.can('admin') && d.locked && <p className="gph">這一季已結束，只能查看。</p>}
        {admin && !phone && (
          <p className="gph">
            提示：
            {c.days.length > 1
              ? `這門課${daysName(c.days)}上課，拖曳到其他時段時每天都會一起改`
              : '按住課程可拖曳到其他時段，拖曳下緣可調整時數'}
          </p>
        )}
      </div>
    </>
  )
}
