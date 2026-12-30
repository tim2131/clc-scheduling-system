// 日誌與學生紀錄顯示的是「中心當地時間」，不受伺服器所在時區影響
import { config } from '../config'

/** 回傳 APP_TIMEZONE 的當地時間，格式 YYYY-MM-DD HH:mm:ss */
export function localNow(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: config.APP_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  )
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`
}

/** 示範環境可以模擬日期：dayShift 是和實際日期差幾天 */
type Clock = { dayShift: number }
export const sandboxNow = (s: Clock) => localNow(new Date(Date.now() + s.dayShift * 864e5))
export const sandboxToday = (s: Clock) => sandboxNow(s).slice(0, 10)
