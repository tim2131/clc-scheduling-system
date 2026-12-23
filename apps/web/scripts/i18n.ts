// 英文翻譯檢查：把原始碼裡的中文一條一條列出來，確認 en.json 都翻了。
//   npm run i18n:check   有漏翻就失敗（npm test 會一起跑）
//   npm run i18n:sync    把漏掉的補進 en.json（英文留空，填好即可）、刪掉用不到的、依出現順序排好
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { CJK, translate } from '../src/i18n/translate'

const ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const FILE = join(ROOT, 'apps/web/src/i18n/en.json')
// 畫面、共用規則、API 回傳的訊息；只給伺服器看的（設定、日誌、遷移）不用翻
const DIRS = ['apps/web/src', 'packages/shared/src', 'apps/api/src']
const SKIP = /\/i18n\/|apps\/api\/src\/(db|config|index|vercel|lib)|types\.ts$|\.test\.ts/

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
    f.isDirectory() ? files(join(dir, f.name)) : /\.tsx?$/.test(f.name) ? [join(dir, f.name)] : [],
  )

/** 和畫面顯示時同樣的規則：相鄰的文字和變數接成一句，變數寫成 {0}、{1} */
function collect() {
  const found = new Map<string, string>()
  const add = (text: string, where: string) => {
    const s = text.replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
    if (CJK.test(s) && !/\b(SELECT|UPDATE|DELETE FROM|INSERT INTO|WHERE)\b/.test(s) && !found.has(s))
      found.set(s, where)
  }
  for (const f of DIRS.flatMap((d) => files(join(ROOT, d))).sort()) {
    if (SKIP.test(f)) continue
    const where = relative(ROOT, f)
    const src = ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true)
    const jsxText = (t: string) =>
      t
        .split('\n')
        .map(
          (l, i, a) =>
            (i ? l.trimStart() : l) && (i < a.length - 1 ? (i ? l.trimStart() : l).trimEnd() : i ? l.trimStart() : l),
        )
        .filter(Boolean)
        .join(' ')
    const visit = (n: ts.Node) => {
      if (ts.isJsxElement(n) || ts.isJsxFragment(n)) {
        let run = ''
        let k = 0
        const flush = () => {
          add(run, where)
          run = ''
          k = 0
        }
        for (const c of n.children) {
          if (ts.isJsxText(c)) run += jsxText(c.text)
          else if (!ts.isJsxExpression(c)) flush()
          else if (c.expression) run += ts.isStringLiteral(c.expression) ? c.expression.text : `{${k++}}`
        }
        flush()
      }
      if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) add(n.text, where)
      if (ts.isTemplateExpression(n))
        add(n.head.text + n.templateSpans.map((s, i) => `{${i}}${s.literal.text}`).join(''), where)
      ts.forEachChild(n, visit)
    }
    visit(src)
  }
  // 示範資料：科目、國籍、身分、備註…（姓名用拼音，不列）
  const seed = JSON.parse(readFileSync(join(ROOT, 'apps/api/src/db/seed.json'), 'utf8'))
  const walk = (x: unknown, key = '') => {
    if (typeof x === 'string' && !/^(zh|name|judgeBy|user)$/.test(key)) add(x, 'seed.json')
    else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) walk(v, Array.isArray(x) ? key : k)
  }
  walk(seed)
  return found
}

/** 變數換成幾種可能的內容，都翻得出來才算有翻 */
const done = (s: string) =>
  ['3', 'A1-1', ''].some((v) => {
    const t = translate(s.replace(/\{\d+\}/g, v))
    return t !== null && !CJK.test(t)
  })

const en: Record<string, string> = JSON.parse(readFileSync(FILE, 'utf8'))
const found = collect()
// 語言按鈕上的「中文」不用翻
const missing = [...found].filter(([s]) => s !== '中文' && !Object.hasOwn(en, s) && !done(s))
/** 英文不需要的量詞，刻意留空：8 人 → 8 */
const BLANK = ['人', '位', '級', '每']
const empty = Object.keys(en).filter((k) => !en[k] && !BLANK.includes(k))
const slots = (s: string) => [...new Set(s.match(/\{\d+/g) ?? [])]
const broken = Object.entries(en).filter(([k, v]) => slots(v).some((x) => !slots(k).includes(x)))

if (process.argv.includes('--sync')) {
  const out: Record<string, string> = {}
  for (const [s] of found) if (Object.hasOwn(en, s)) out[s] = en[s]!
  for (const [s] of missing) out[s] = ''
  // 程式裡沒有原句、但用來拼出其他句子的詞也要留著
  for (const [k, v] of Object.entries(en)) if (!Object.hasOwn(out, k)) out[k] = v
  writeFileSync(FILE, JSON.stringify(out, null, 2) + '\n')
  console.log(`en.json：${Object.keys(out).length} 條，新增 ${missing.length} 條待翻譯`)
} else {
  for (const [s, where] of missing) console.error(`沒有翻譯  ${where}\n          ${s}`)
  for (const k of empty) console.error(`英文是空的  ${k}`)
  for (const [k, v] of broken) console.error(`變數對不上  ${k} → ${v}`)
  console.log(`檢查 ${found.size} 條中文：${missing.length + empty.length + broken.length} 個問題`)
  if (missing.length + empty.length + broken.length) process.exit(1)
}
