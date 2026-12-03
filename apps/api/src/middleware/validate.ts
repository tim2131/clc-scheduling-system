import type { z } from 'zod'
import type { Request } from 'express'
import { badRequest } from '../lib/errors'

/** 驗證請求內容，失敗時回 400 並附上每個欄位的訊息 */
export function body<S extends z.ZodType>(req: Request, schema: S): z.infer<S> {
  const r = schema.safeParse(req.body)
  if (!r.success) {
    const fields: Record<string, string> = {}
    for (const i of r.error.issues) fields[i.path.join('.') || '_'] ??= i.message
    throw badRequest(Object.values(fields)[0] ?? '資料格式不正確', fields)
  }
  return r.data
}

export const param = (req: Request, key: string) => {
  const v = req.params[key]
  if (typeof v !== 'string' || !/^[A-Za-z0-9_-]{1,16}$/.test(v)) throw badRequest('代碼格式不正確')
  return v
}
