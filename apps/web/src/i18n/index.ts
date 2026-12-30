// 介面語言。程式一律寫中文；切換成英文時，由 jsx-runtime.ts 在畫面產生時換成 en.json 的英文
import { useSyncExternalStore } from 'react'

export type Lang = 'zh' | 'en'
let lang: Lang = 'zh'
let translator: ((s: string) => string | null) | null = null
const subs = new Set<() => void>()

type Named = { name: string; en: string }
/** 管理者自己取的名稱（課程名稱、遊學團梯次與團別、停課原因）：英文名稱存在資料庫，不在 en.json */
export let names: Record<string, string> = {}
export function setNames(
  subjects: readonly Named[],
  terms: readonly { id: string; en: string; groups: Named[] }[] = [],
  holidays: readonly Named[] = [],
) {
  const all = [...subjects, ...holidays, ...terms.flatMap((t) => [{ name: t.id, en: t.en }, ...t.groups])]
  names = Object.fromEntries(all.filter((x) => x.en).map((x) => [x.name, x.en]))
}

/** 目前語言的文字；用在 JSX 以外的地方（匯出 Excel、分頁標題…），JSX 裡不用呼叫 */
export const tr = (s: string) => (translator ? (translator(s) ?? s) : s)
export const isEnglish = () => !!translator

/** 翻譯檔下載好才切換，不會先閃一下中文 */
export async function setLang(v: Lang) {
  translator = v === 'en' ? (await import('./translate')).translate : null
  lang = v
  document.documentElement.lang = v === 'en' ? 'en' : 'zh-Hant'
  document.title = tr('智慧排課與分班系統')
  try {
    localStorage.setItem('lang', v)
  } catch {
    /* 無痕模式不能存，這次有效就好 */
  }
  subs.forEach((f) => f())
}
/** 進站時套用上次選的語言 */
export async function initLang() {
  try {
    if (localStorage.getItem('lang') === 'en') await setLang('en')
  } catch {
    /* 讀不到就用中文 */
  }
}
export const useLang = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f)
      return () => subs.delete(f)
    },
    () => lang,
  )
