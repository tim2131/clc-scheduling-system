import { describe, expect, it } from 'vitest'
import type { Request } from 'express'
import { config } from '../src/config'
import { clientIp, maskIp } from '../src/lib/ip'
import { localNow } from '../src/lib/time'

const fakeReq = (headers: Record<string, string>, ip = '10.0.0.1') =>
  ({ ip, socket: {}, get: (h: string) => headers[h.toLowerCase()] }) as unknown as Request

describe('工具函式', () => {
  it('日誌時間換成中心當地時間（台北 UTC+8）', () => {
    expect(localNow(new Date('2026-12-03T05:01:09Z'))).toBe('2026-12-03 13:01:09')
    expect(localNow(new Date('2026-12-31T16:30:00Z'))).toBe('2027-01-01 00:30:00')
  })

  it('有設定 CDN 標頭時使用它，格式不對就退回 Express 判斷的 IP', () => {
    const saved = config.clientIpHeaders
    config.clientIpHeaders = ['cf-connecting-ip']
    try {
      expect(clientIp(fakeReq({ 'cf-connecting-ip': '60.248.142.180' }))).toBe('60.248.142.180')
      expect(clientIp(fakeReq({ 'cf-connecting-ip': 'not-an-ip' }))).toBe('10.0.0.1')
      expect(clientIp(fakeReq({}))).toBe('10.0.0.1')
    } finally {
      config.clientIpHeaders = saved
    }
  })

  it('沒設定時忽略訪客自己帶的標頭（避免偽造）', () => {
    expect(clientIp(fakeReq({ 'cf-connecting-ip': '1.2.3.4' }))).toBe('10.0.0.1')
  })

  it('IP 遮罩', () => {
    expect(maskIp('60.248.142.180')).toBe('60.248.142.x')
    expect(maskIp('::ffff:10.1.2.3')).toBe('10.1.2.x')
  })
})
