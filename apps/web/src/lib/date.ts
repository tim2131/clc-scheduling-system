import { TERM_DATES, TERM } from '@sched/shared'

const W = ['日', '一', '二', '三', '四', '五', '六']
export const greet = (d = new Date()) => {
  const h = d.getHours()
  return h < 5 ? '晚安' : h < 11 ? '早安' : h < 14 ? '午安' : h < 18 ? '午安' : '晚安'
}
export const fmtDate = (d = new Date()) =>
  `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}（${W[d.getDay()]}）`
export const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const parseYmd = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y!, m! - 1, d!)
}
/** 行事曆的「今天」：實際日期在學期外時，改用學期中的一天，畫面才有課 */
export function scheduleToday(term = TERM) {
  const now = new Date()
  now.setHours(0, 0, 0, 0)
  const [a, b] = TERM_DATES[term] ?? TERM_DATES[TERM]!
  const s = parseYmd(a),
    e = parseYmd(b)
  if (now >= s && now <= e) return now
  return parseYmd(term === TERM ? '2026-11-27' : a)
}
