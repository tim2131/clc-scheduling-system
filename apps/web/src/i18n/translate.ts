// 中文 → 英文。內容都在 en.json：
//   "儲存課程": "Save course"                       一般文字
//   "已排入 {0} 老師": "{0} assigned"               {0}、{1} 是變數，會各自再翻譯
//   "衝堂 {0} 筆": "{0} conflict{0|s}"              {0|s}：數字不是 1 的時候加 s
import EN from './en.json'
import { names } from './index'
import { formatDay, formatInline } from './format'
import { initial, romanize } from './names'

const TEXT = EN as Record<string, string>
export const CJK = /[\u4e00-\u9fff]/
/** 中文字或全形標點 */
export const ZH = /[\u4e00-\u9fff、，。；：・／（）「」～　？！＋]/

/* ---------- 夾帶變數的句子：固定字數多的先比對，越明確越優先 ---------- */
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const PATTERNS = Object.entries(TEXT)
  .filter(([k]) => /\{\d+\}/.test(k))
  .map(([k, out]) => {
    const parts = k.split(/\{(\d+)\}/)
    return {
      re: new RegExp('^' + parts.map((x, i) => (i % 2 ? '(.*?)' : escape(x))).join('') + '$'),
      slots: parts.filter((_, i) => i % 2),
      out,
      fixed: k.replace(/\{\d+\}/g, '').trim().length,
    }
  })
  .sort((a, b) => b.fixed - a.fixed)

function fill(out: string, slots: string[], values: string[]) {
  const at = (n: string) => values[slots.indexOf(n)] ?? ''
  return out
    .replace(/\{(\d+)\|(\w+)\}/g, (_, n, end) => (at(n).trim() === '1' ? '' : end))
    .replace(/\{(\d+)\}/g, (_, n) => {
      const v = at(n)
      return ZH.test(v) ? (translate(v) ?? v) : v
    })
}

/* ---------- 組合出來的字串（日誌、清單…）：拆成認得的詞再接起來 ---------- */
const PUNCT: Record<string, string> = {
  '、': ', ',
  '，': ', ',
  '。': '. ',
  '；': '; ',
  '：': ': ',
  '・': ' · ',
  '／': ' / ',
  '（': ' (',
  '）': ')',
  '「': '"',
  '」': '"',
  '～': '–',
  '　': ' ',
  '？': '?',
  '！': '!',
  '＋': ' + ',
}
const WORDS = Object.keys(TEXT).filter((k) => !k.includes('{'))
const LONGEST = Math.max(...WORDS.map((k) => k.length))
const known = (s: string) => (Object.hasOwn(names, s) ? names[s] : Object.hasOwn(TEXT, s) ? TEXT[s]!.trim() : undefined)

function compose(s: string): string | null {
  if (s.length > 200) return null
  // best[i]：從第 i 個字到結尾，用最少的詞拆完的結果
  const best: ({ cost: number; text: string; word: boolean } | null)[] = Array(s.length + 1).fill(null)
  best[s.length] = { cost: 0, text: '', word: false }
  for (let i = s.length - 1; i >= 0; i--) {
    const put = (len: number, text: string, cost: number, word: boolean) => {
      const rest = best[i + len]
      if (!rest || (best[i] && best[i]!.cost <= cost + rest.cost)) return
      const gap = word && rest.word && text && !/^[-–/:.]/.test(rest.text) ? ' ' : ''
      best[i] = { cost: cost + rest.cost, text: text + gap + rest.text, word }
    }
    const ch = s[i]!
    if (!CJK.test(ch)) {
      // 一整段英數字當成一個詞，標點換成英文的
      const run = /^[\w.\-–:/%+#@]+/.exec(s.slice(i))?.[0]
      if (run) put(run.length, run, 0, true)
      put(1, PUNCT[ch] ?? ch, run ? 1 : 0, false)
      continue
    }
    for (let n = Math.min(LONGEST, s.length - i); n > 0; n--) {
      const t = known(s.slice(i, i + n))
      if (t !== undefined) put(n, t, n === 1 ? 4 : 1, true)
    }
    for (const n of [2, 3, 4]) {
      const t = i + n <= s.length ? romanize(s.slice(i, i + n)) : ''
      if (t) put(n, t, n === 3 ? 2 : 3, true)
    }
  }
  return best[0]
    ? best[0].text
        .replace(/ {2,}/g, ' ')
        .replace(/ ([,.;:)])/g, '$1')
        .trim()
    : null
}

const ZH_ALL = new RegExp(ZH, 'g')
/** 沒有中文字，只剩全形標點：換成英文標點 */
const punct = (s: string) => (ZH.test(s) ? s.replace(ZH_ALL, (x) => PUNCT[x] ?? x).replace(/ {2,}/g, ' ') : s)
const cache = new Map<string, string | null>()
let from = names
/** 翻不出來（使用者自己打的內容）回傳 null */
export function translate(s: string): string | null {
  const v = s.trim()
  if (!CJK.test(v)) return punct(s)
  // 課程名稱改過（換了一份名單）就重新翻譯
  if (from !== names) {
    cache.clear()
    from = names
  }
  let r = cache.get(v)
  if (r === undefined) {
    r = find(v)
    if (cache.size > 8000) cache.clear()
    cache.set(v, r)
  }
  if (r === null) return null
  const at = s.indexOf(v)
  return s.slice(0, at) + r + s.slice(at + v.length)
}
function find(v: string): string | null {
  if (Object.hasOwn(names, v)) return names[v]!
  if (Object.hasOwn(TEXT, v)) return TEXT[v]!
  const small = initial(v) || formatDay(v) || romanize(v)
  if (small) return small
  const plain = formatInline(v)
  if (!CJK.test(plain)) return punct(plain)
  // 句型的固定文字太少時（例如「{0} 人」）很容易誤判：變數也要全部翻得出來才算
  for (const p of PATTERNS) {
    const m = v.match(p.re)
    if (!m) continue
    const r = fill(p.out, p.slots, m.slice(1))
    if (p.fixed > 3 || !CJK.test(r)) return r
  }
  // 用頓號列出來的幾項：一項一項翻
  if (plain.includes('、')) {
    const list = plain.split('、').map((x) => translate(x))
    if (list.every((x) => x !== null && !CJK.test(x))) return list.join(', ')
  }
  return compose(plain)
}
