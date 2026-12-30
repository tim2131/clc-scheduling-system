// 有固定格式的文字：季別、日期、星期、時間、時段。其他句子都寫在 en.json
const DAY: Record<string, string> = { 一: 'Mon', 二: 'Tue', 三: 'Wed', 四: 'Thu', 五: 'Fri', 六: 'Sat', 日: 'Sun' }
const MONTH = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const SEASON: Record<string, string> = { 春: 'Spring', 夏: 'Summer', 秋: 'Fall', 冬: 'Winter' }
const month = (s: string) => MONTH[Number(s)]!
const AMPM: Record<string, string> = { 上午: 'AM', 中午: 'PM', 下午: 'PM' }

/** 日期區間：跨年時兩邊都寫年份 */
const span = (y: string, m1: string, d1: string, m2: string, d2: string) =>
  Number(m2) < Number(m1)
    ? `${month(m1)} ${d1}, ${y} – ${month(m2)} ${d2}, ${Number(y) + 1}`
    : `${month(m1)} ${d1} – ${month(m2)} ${d2}, ${y}`

type Rule = [RegExp, (...m: string[]) => string]
/** 可以出現在句子中間的格式 */
const INLINE: Rule[] = [
  [/(\d{4})(春|夏|秋|冬)季遊學團/g, (_, y, s) => `${SEASON[s!]} ${y} Study Tour`],
  [/(\d{4})(春|夏|秋|冬)季班/g, (_, y, s) => `${SEASON[s!]} ${y}`],
  [/(\d{4})暑期短期班 ?(I+)/g, (_, y, n) => `Summer Short-term ${n} ${y}`],
  [/(春|夏|秋|冬)季遊學團/g, (_, s) => `${SEASON[s!]} study tour`],
  [/(春|夏|秋|冬)季班/g, (_, s) => `${SEASON[s!]} term`],
  [/(\d+) 年 (\d+) 月 (\d+) 日（週?(.)）/g, (_, y, m, d, w) => `${DAY[w!]}, ${month(m!)} ${d}, ${y}`],
  [/(\d+) 年 (\d+) 月 (\d+) 日 – (\d+) 月 (\d+) 日/g, (_, y, a, b, c, d) => span(y!, a!, b!, c!, d!)],
  [/(\d+) 年 (\d+) 月 (\d+) 日 – (\d+) 日/g, (_, y, m, a, b) => `${month(m!)} ${a} – ${b}, ${y}`],
  [/(\d+) 年 (\d+)\/(\d+) – (\d+)\/(\d+)/g, (_, y, a, b, c, d) => span(y!, a!, b!, c!, d!)],
  [/(\d+) 年 (\d+) 月/g, (_, y, m) => `${month(m!)} ${y}`],
  // 手機版省略年份
  [/(\d+) 月 (\d+) 日（週?(.)）/g, (_, m, d, w) => `${DAY[w!]}, ${month(m!)} ${d}`],
  [/(\d+) 月 (\d+) 日 – (\d+) 月 (\d+) 日/g, (_, a, b, c, d) => `${month(a!)} ${b} – ${month(c!)} ${d}`],
  [/(\d+) 月 (\d+) 日 – (\d+) 日/g, (_, m, a, b) => `${month(m!)} ${a} – ${b}`],
  [/(\d{4}\/\d\d\/\d\d)（(.)）/g, (_, d, w) => `${DAY[w!]} ${d}`],
  [/(\d+)月 1(?!\d)/g, (_, m) => `${month(m!)} 1`],
  [/每週([一二三四五六日])(?= \d)/g, (_, d) => `Every ${DAY[d!]}`],
  [/週([一二三四五六日])至週([一二三四五六日])/g, (_, a, b) => `${DAY[a!]}–${DAY[b!]}`],
  [/週([一二三四五六日])/g, (_, d) => DAY[d!]!],
  [/(?:上午|下午) (\d\d)–(\d\d)(?!:)/g, (_, a, b) => `${a}:00–${b}:00`],
  [/(上午|中午|下午) ?(\d\d:\d\d)(?!–)/g, (_, p, t) => `${t} ${AMPM[p!]}`],
  [/時段 ?(\d)[　 ]?/g, (_, n) => `Slot ${n} `],
  [/([A-I])級/g, (_, l) => `Level ${l}`],
  [/(\w[\w-]*) ?教室/g, (_, r) => `Room ${r}`],
]
/** 把句子裡的季別、日期、時間換成英文，其他部分不動 */
export const formatInline = (s: string) => INLINE.reduce((a, [re, f]) => a.replace(re, f), s)
/** 單獨一個字：一～日是星期 */
export const formatDay = (s: string) => DAY[s] ?? ''
