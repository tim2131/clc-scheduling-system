import type { CalendarMode, Course } from '@sched/shared'

type View = 'month' | 'week' | 'day' | 'list'
/** 行事曆的檢視狀態：離開再回來時保留，新增課程也用它知道剛剛在看哪一週 */
export const CAL = { view: '' as View | '', mode: 'course' as CalendarMode, filter: '', type: '', anchor: 0, term: '' }

export const GC = { H0: 8, H1: 18, RH: 64 }

export const dAdd = (d: Date, n: number) => {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}
export const monOf = (d: Date) => dAdd(d, -((d.getDay() + 6) % 7))
export const sameD = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
export const md = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}`
/** 1 = 週一 … 7 = 週日 */
export const wdOf = (d: Date) => ((d.getDay() + 6) % 7) + 1
/** 目前的縮放比例（桌機依視窗寬度等比縮放） */
export const zoomOf = () => parseFloat(document.documentElement.style.zoom) || 1

/** 重疊課程並排（同 Google 日曆）：回傳每堂課在第幾欄、共幾欄 */
export function gLayout(evs: Course[]) {
  const l = [...evs].sort((a, b) => a.start - b.start || a.id.localeCompare(b.id))
  const out: { c: Course; k: number; n: number }[] = []
  let cl: Course[] = []
  let end = -1
  const flush = () => {
    const cols: number[] = []
    const ks = new Map<string, number>()
    cl.forEach((c) => {
      let k = cols.findIndex((e) => e <= c.start)
      if (k < 0) {
        k = cols.length
        cols.push(0)
      }
      cols[k] = c.start + c.dur
      ks.set(c.id, k)
    })
    cl.forEach((c) => out.push({ c, k: ks.get(c.id)!, n: cols.length }))
    cl = []
  }
  l.forEach((c) => {
    if (c.start >= end && cl.length) {
      flush()
      end = -1
    }
    cl.push(c)
    end = Math.max(end, c.start + c.dur)
  })
  if (cl.length) flush()
  return out
}
