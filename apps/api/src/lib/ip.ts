import type { Request } from 'express'

/** 日誌只保留遮罩後的 IP（IPv4 留前三段、IPv6 留前四段），兼顧稽核與個資 */
export function maskIp(ip: string | undefined) {
  if (!ip) return '—'
  const v4 = ip.replace(/^::ffff:/, '')
  if (/^\d+\.\d+\.\d+\.\d+$/.test(v4)) return v4.replace(/\.\d+$/, '.x')
  const parts = ip.split(':')
  return parts.length > 4 ? parts.slice(0, 4).join(':') + ':…' : ip
}

export const clientIp = (req: Request) => req.ip ?? req.socket.remoteAddress ?? ''
