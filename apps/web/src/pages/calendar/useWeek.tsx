// 週檢視要顯示哪幾天：週末沒課就只列週一到週五，寬度留給平日；想看可以打開「顯示週末」。週末有課一定會顯示
import { useState } from 'react'
import { occursOn, type Course } from '@sched/shared'
import { ymd } from '../../lib/date'
import type { Data } from '../../state/data'
import { dAdd } from './calendarUtil'

const KEY = 'cal-weekend'
const read = () => {
  try {
    return localStorage.getItem(KEY) === 'open'
  } catch {
    return false
  }
}

export function useWeek(list: Course[], monday: Date, d: Data) {
  const [open, setOpen] = useState(read)
  const week = [0, 1, 2, 3, 4, 5, 6].map((i) => dAdd(monday, i))
  const busy = week.slice(5).some((dt) => list.some((c) => occursOn(c, ymd(dt), d.cur)))
  const set = (on: boolean) => {
    setOpen(on)
    try {
      localStorage.setItem(KEY, on ? 'open' : 'closed')
    } catch {
      /* 無痕模式不能存，這次有效就好 */
    }
  }
  return {
    dates: busy || open ? week : week.slice(0, 5),
    /** 週末有課時不能關，就不顯示開關 */
    toggle: busy ? null : (
      <label className="wktog">
        <input type="checkbox" role="switch" checked={open} onChange={(e) => set(e.target.checked)} />
        顯示週末
      </label>
    ),
  }
}
