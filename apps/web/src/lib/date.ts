import type { Term } from '@sched/shared'

const W = ['日', '一', '二', '三', '四', '五', '六']
export const greet = (d = new Date()) => {
  const h = d.getHours()
  return h < 5 ? '晚安' : h < 11 ? '早安' : h < 18 ? '午安' : '晚安'
}
export const fmtDate = (d = new Date()) =>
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
  const now = new Date()
  now.setHours(0, 0, 0, 0)
  const t = ymd(now)
  return t >= term.start && t <= term.end ? now : parseYmd(term.start)
}
