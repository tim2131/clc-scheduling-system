// 搜尋比對：不分大小寫；英文介面看到的是英文課名、拼音姓名，所以英文也要找得到
import { isEnglish, tr } from '../i18n'

const norm = (s: string) => s.toLowerCase().replace(/\u2011/g, '-')

export function found(q: string, ...fields: (string | null | undefined)[]) {
  const k = norm(q.trim())
  if (!k) return true
  return fields.some((x) => !!x && (norm(x).includes(k) || (isEnglish() && norm(tr(x)).includes(k))))
}
