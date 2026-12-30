import type { Term } from '@sched/shared'

// 示範環境可以模擬日期：整個前端的「現在」都從這裡拿，跟著伺服器給的 dayShift 走
let shift = 0
export const setDayShift = (days: number) => {
  shift = days
}
export const now = () => new Date(Date.now() + shift * 864e5)

const W = ['日', '一', '二', '三', '四', '五', '六']
export const greet = (d = now()) => {
  const h = d.getHours()
  return h < 5 ? '晚安' : h < 11 ? '早安' : h < 18 ? '午安' : '晚安'
}
export const fmtDate = (d = now()) =>
  `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}（${W[d.getDay()]}）`
export const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const parseYmd = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y!, m! - 1, d!)
}
export const slash = (s: string) => s.replaceAll('-', '/')
/** 行事曆一開始停在哪一天：今天在這一季裡就是今天，否則停在開課日那一週 */
export function scheduleToday(term: Pick<Term, 'start' | 'end'>) {
  const t = ymd(now())
  return parseYmd(t >= term.start && t <= term.end ? t : term.start)
}
