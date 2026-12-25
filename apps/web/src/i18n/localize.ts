// 產生 HTML 元素時，把文字和提示屬性換成目前的語言
import { isEnglish, tr } from './index'

const CJK = /[\u4e00-\u9fff、，。；：・／（）「」～　？！＋]/ // 中文字與全形標點
// data-l：手機上表格改成卡片時，每一格前面的欄位名稱（app.css 的 attr(data-l)）
const ATTRS = ['placeholder', 'title', 'aria-label', 'alt', 'data-l'] as const
type Props = Record<string, unknown>

const isText = (x: unknown) => typeof x === 'string' || typeof x === 'number' || x == null || typeof x === 'boolean'
const toText = (x: unknown) => (typeof x === 'string' || typeof x === 'number' ? String(x) : '')

/** 「已提醒 {n} 位老師」在 React 裡是三段文字，要接起來才是一句話；翻好放在第一段，其餘清空 */
function children(c: unknown): unknown {
  if (typeof c === 'string') return CJK.test(c) ? tr(c) : c
  if (!Array.isArray(c)) return c
  const out = [...c]
  for (let i = 0; i < c.length; i++) {
    if (Array.isArray(c[i])) out[i] = children(c[i])
    if (!isText(c[i])) continue
    let end = i
    while (end < c.length && isText(c[end])) end++
    const text = c.slice(i, end).map(toText).join('')
    if (CJK.test(text)) {
      out[i] = tr(text)
      for (let k = i + 1; k < end; k++) out[k] = ''
    }
    i = end - 1
  }
  return out
}

/** 使用者正在打字的欄位，內容和狀態一致 */
const typing = (value: string) => {
  const el = document.activeElement
  return el instanceof HTMLInputElement && el.value === value
}

export function localize(type: unknown, props: Props): Props {
  if (!isEnglish()) return props
  let p = props
  const set = (k: string, v: unknown) => {
    if (p === props) p = { ...props }
    p[k] = v
  }
  // 同一個字在不同地方意思不同時（「日」檢視＝Day），用 data-en 直接指定
  if (typeof props['data-en'] === 'string') set('children', props['data-en'])
  else if ('children' in props) {
    const c = children(props.children)
    if (c !== props.children) set('children', c)
  }
  for (const k of ATTRS) {
    const v = props[k]
    if (typeof v === 'string' && CJK.test(v)) set(k, tr(v))
  }
  // <optgroup label>；元件自己的 label 屬性不換，最後放進 HTML 時才換
  if (type === 'optgroup' && typeof props.label === 'string') set('label', tr(props.label))
  // 欄位裡的資料也顯示英文。只換畫面：沒改就儲存，資料庫裡還是原本的中文；正在輸入的那一格不動
  if (type === 'input' && typeof props.value === 'string' && CJK.test(props.value) && !typing(props.value))
    set('value', tr(props.value))
  return p
}
