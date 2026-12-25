// 換時間（點選版）：列出每個時段可不可以換、為什麼，點一下就完成。手機、鍵盤操作和不想拖曳的人都用這個
import { useState } from 'react'
import { DAYS, hs, moveHits, slotCodesOf, slotsOf, type Course } from '@sched/shared'
import { useData } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { closeModal, openModal } from '../../ui/store'
import { Options } from '../common'
import type { MoveTarget } from './useCalendarDrag'

type OnMove = (c: Course, t: MoveTarget, label: string) => void

function Body({ c, onMove }: { c: Course; onMove: OnMove }) {
  const d = useData()
  const slots = slotsOf(d.program)
  const [dur, setDur] = useState(c.dur)
  const [day, setDay] = useState(c.days[0]!)
  // 一週只上一天的課（選修）可以換星期；每天都上的小班固定一起改
  const oneDay = c.days.length === 1
  const days = oneDay ? [day] : c.days
  const students = c.students.map(d.sById).filter((s) => !!s)
  const codes = Object.keys(slotCodesOf(d.program))
  return (
    <>
      <div className="mb">
        <p style={{ marginTop: 0 }}>
          <b>
            {c.code} {c.name}
          </b>
          <br />
          <span className="muted">
            目前：{days.length > 1 ? `${DAYS[c.days[0]! - 1]}至${DAYS[c.days.at(-1)! - 1]}` : DAYS[c.days[0]! - 1]}{' '}
            {hs(c.start)}–{hs(c.start + c.dur)}
          </span>
        </p>
        {oneDay && (
          <div className="tp-days" role="group" aria-label="上課星期">
            {DAYS.map((x, i) => (
              <button
                key={x}
                type="button"
                className={day === i + 1 ? 'on' : ''}
                aria-pressed={day === i + 1}
                onClick={() => setDay(i + 1)}
              >
                {x.slice(1)}
              </button>
            ))}
          </div>
        )}
        <div className="fld tp-dur">
          <label htmlFor="tpDur">每次上課時數：</label>
          <select className="in" id="tpDur" value={dur} onChange={(e) => setDur(Number(e.target.value))}>
            <Options items={[1, 2, 3, 4].map((n) => [String(n), n + ' 小時'] as const)} />
          </select>
        </div>
        <p className="small muted" style={{ margin: '0 0 8px' }}>
          點選要換到的時段{students.length > 0 && '，有學生受影響時會先列出姓名'}：
        </p>
        <div className="tp-list">
          {slots.map(([start], i) => {
            const t = { days, start, dur: Math.min(dur, 18 - start) }
            const now = start === c.start && t.dur === c.dur && days.join() === c.days.join()
            const hit = now ? null : moveHits(c, t, d.courses, d.terms)
            // 只有教室有人用時，直接幫忙找一間坐得下的空教室
            const spare =
              hit && hit.room.length > 0 && !hit.teacher.length
                ? d.rooms
                    .filter(
                      (r) =>
                        r.st === '正常' &&
                        r.cap >= Math.max(1, c.students.length) &&
                        !hit.at.some((x) => x.room === r.id),
                    )
                    .sort((x, y) => Math.abs(x.cap - c.cap) - Math.abs(y.cap - c.cap))[0]
                : undefined
            const codesOf = (l: Course[]) => l.map((x) => (x.type === '選修' ? x.name : x.code)).join('、')
            const free = !hit?.teacher.length && !hit?.room.length
            // 學生報名時填的時段和新時段不同的人數
            const off = now || start === c.start ? 0 : students.filter((s) => s.code !== codes[i]).length
            return (
              <button
                key={start}
                type="button"
                className={'tp' + (now ? ' now' : free ? ' ok' : spare ? ' alt' : ' no')}
                disabled={now}
                onClick={() => {
                  closeModal()
                  const label = `換到 ${oneDay ? DAYS[day - 1] + ' ' : ''}${hs(t.start)}–${hs(t.start + t.dur)}`
                  onMove(c, spare ? { ...t, room: spare.id } : t, spare ? `${label}・${spare.name}` : label)
                }}
              >
                <span className="tp-t">
                  <b>時段{i + 1}</b>
                  {hs(t.start)}–{hs(t.start + t.dur)}
                </span>
                <span className="tp-d">
                  {now && '目前的時間'}
                  {!now && free && (
                    <span>
                      <Icon n="check" /> 教師和教室都有空
                    </span>
                  )}
                  {hit && hit.teacher.length > 0 && (
                    <span>
                      <Icon n="warn" /> {d.tName(c.teacher)} 老師要上 {codesOf(hit.teacher)}
                    </span>
                  )}
                  {hit && hit.room.length > 0 && (
                    <span>
                      <Icon n={spare ? 'swap' : 'warn'} />{' '}
                      {spare
                        ? `${c.room} 有 ${codesOf(hit.room)}，改用 ${spare.name}`
                        : `${c.room} 有 ${codesOf(hit.room)}`}
                    </span>
                  )}
                  {off > 0 && <small>{off} 位學生填的時段不同</small>}
                </span>
              </button>
            )
          })}
        </div>
      </div>
      <div className="mf">
        <button type="button" className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回取消
        </button>
      </div>
    </>
  )
}

export const openTimePicker = (c: Course, onMove: OnMove) =>
  openModal({ title: '換時間', cls: 'sm', raw: true, body: <Body c={c} onMove={onMove} /> })
