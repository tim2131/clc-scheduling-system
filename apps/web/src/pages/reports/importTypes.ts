// 四種匯入資料的欄位、範例與檢查規則。電子郵件、電話、護照／居留證等個資欄位一律略過，不讀取也不上傳
import { LEVELS, SPECIAL_STATUSES, slotCodesOf, type ImportKind, type ImportRow } from '@sched/shared'
import type { Cell } from '../../lib/export'
import type { Data } from '../../state/data'

export interface ImportField {
  key: string
  label: string
  /** 依 Excel 標題自動對應 */
  match: RegExp
  /** 缺漏時的處理：必填 */
  required?: boolean
}
type Row = Record<string, string>
export interface ImportType<K extends ImportKind = ImportKind> {
  kind: K
  label: string
  /** 匯入完可以去哪裡看 */
  page: string
  to: string
  fields: ImportField[]
  template: { header: string[]; rows: Cell[][] }
  sample: (d: Data) => { name: string; header: string[]; rows: Cell[][] }
  /** 回傳錯誤文字；沒問題回傳空字串 */
  check: (v: Row, d: Data) => string
  toRow: (v: Row, d: Data) => ImportRow<K>
}

/** 個資欄位：系統不蒐集、不保存 */
export const isPersonal = (h: string) =>
  /passport|護照|居留|arc\b|身分證|e-?mail|信箱|郵件|phone|tel|電話|手機|mobile/i.test(h)

const split = (s: string) =>
  s
    .toUpperCase()
    .split(/[、,，/\s]+/)
    .filter(Boolean)
const isInt = (s: string, min: number, max: number) => /^\d+$/.test(s) && Number(s) >= min && Number(s) <= max
const LEVEL_HINT = `級數格式不符（須為 ${LEVELS[0]}–${LEVELS[LEVELS.length - 1]}）`

const students: ImportType<'students'> = {
  kind: 'students',
  label: '學生基本資料',
  page: '學生管理',
  to: '/students',
  fields: [
    { key: 'id', label: '學號', match: /student\s*id|學號|^id$/i },
    { key: 'zh', label: '中文姓名', match: /中文/, required: true },
    { key: 'en', label: '英文姓名', match: /english|英文|^name$/i, required: true },
    { key: 'nat', label: '國籍', match: /nation|國籍/i, required: true },
    { key: 'level', label: '級數', match: /level|級/i },
    { key: 'code', label: '編號時段', match: /time|code|時段/i, required: true },
    { key: 'special', label: '特殊身分', match: /special|status|身分|團別/i },
  ],
  template: {
    header: ['Student ID', '中文姓名', 'English Name', 'Nationality', 'Level', 'Time Code', 'Special Status'],
    rows: [
      ['S1151401', '王小華', 'Hana Wang', '日本', 'A', '1', '自費生'],
      ['', '陳大文', 'David Chen', '美國', '', '3', '交換生'],
    ],
  },
  sample: () => ({
    name: '新生名單（範例）.xlsx',
    header: ['Student ID', '中文姓名', 'English Name', 'Nationality', 'Level', 'Time Code', 'Email', 'Passport No.'],
    rows: [
      ['S1151301', '佐藤美咲', 'Misaki Sato', '日本', 'B', '3', 'misaki@example.com', 'TK0000001'],
      ['S1151302', '金敏俊', 'Minjun Kim', '韓國', 'A', '1', 'minjun@example.com', 'M00000002'],
      ['S1151303', '阮玲', 'Linh Nguyen', '越南', 'C', '3', 'linh@example.com', 'C0000003'],
      ['S1151302', '李承恩', 'Seungeun Lee', '韓國', 'A', '2', 'lee@example.com', 'M00000004'],
      ['S1151305', '艾瑪', 'Emma Brown', '美國', 'A', '4', 'emma@example.com', '500000005'],
      ['S1151306', '布迪', 'Budi Santoso', '印尼', 'Z', '2', 'budi@example.com', 'B0000006'],
      ['S1151307', '皮耶', 'Pierre Martin', '', 'B', '3', 'pierre@example.com', '0000007'],
      ['S1151308', '安娜', 'Anna Müller', '德國', 'D', '4', 'anna@example.com', 'C00000008'],
    ],
  }),
  check: (v, d) =>
    [
      v.id && !/^S\d{7}$/.test(v.id) && '學號格式不符（S 加 7 碼數字）',
      v.id && d.sById(v.id) && '學號已存在於系統',
      v.level && !(LEVELS as readonly string[]).includes(v.level.toUpperCase()) && LEVEL_HINT,
      v.code && !slotCodesOf(d.program)[v.code] && '編號時段不正確',
      (v.zh!.length > 16 || v.en!.length > 32) && '姓名太長',
    ]
      .filter(Boolean)
      .join('、'),
  toRow: (v, d) => ({
    ...(v.id ? { id: v.id } : {}),
    zh: v.zh!,
    en: v.en!,
    nat: v.nat!,
    code: v.code as '1',
    level: (v.level ? v.level.toUpperCase() : '—') as 'A',
    special:
      d.program === 'tour'
        ? v.special || (d.students[0]?.special ?? '')
        : (SPECIAL_STATUSES as readonly string[]).includes(v.special!)
          ? v.special!
          : '自費生',
  }),
}

const teachers: ImportType<'teachers'> = {
  kind: 'teachers',
  label: '教師基本資料',
  page: '教師管理',
  to: '/teachers',
  fields: [
    { key: 'id', label: '教師編號', match: /teacher\s*id|編號|^id$/i, required: true },
    { key: 'name', label: '姓名', match: /姓名|^name$/i, required: true },
    { key: 'type', label: '專兼任', match: /type|專兼|身分/i, required: true },
    { key: 'base', label: '基本授課時數', match: /hour|時數/i, required: true },
    { key: 'lv', label: '可授課級數', match: /level|級/i },
  ],
  template: {
    header: ['Teacher ID', '姓名', 'Type', 'Base Hours', 'Levels'],
    rows: [['T201', '王老師', '專任', 18, 'A、B']],
  },
  sample: () => ({
    name: '教師名單（範例）.xlsx',
    header: ['Teacher ID', '姓名', 'Type', 'Base Hours', 'Levels', 'Email', 'Phone'],
    rows: [
      ['T101', '周怡君', '專任', '18', 'A、B', 'chou@example.com', '0900-000-001'],
      ['T102', '蔡明哲', '兼任', '12', 'C', 'tsai@example.com', '0900-000-002'],
      ['T103', '何佳穎', '', '12', 'A', 'ho@example.com', '0900-000-003'],
      ['T104', '郭子豪', '兼任', 'abc', 'B、C', 'kuo@example.com', '0900-000-004'],
    ],
  }),
  check: (v, d) =>
    [
      v.id && !/^T\d{3}$/.test(v.id) && '教師編號格式不符（T 加 3 碼數字）',
      d.tById(v.id!) && '教師編號已存在',
      v.type && !['專任', '兼任'].includes(v.type) && '專兼任須為「專任」或「兼任」',
      v.base && !isInt(v.base, 1, 40) && '基本授課時數須為 1–40 的數字',
      split(v.lv!).some((x) => !(LEVELS as readonly string[]).includes(x)) && LEVEL_HINT,
    ]
      .filter(Boolean)
      .join('、'),
  toRow: (v) => ({
    id: v.id!,
    name: v.name!,
    type: v.type as '專任',
    base: Number(v.base),
    lv: split(v.lv!) as 'A'[],
  }),
}

const rooms: ImportType<'rooms'> = {
  kind: 'rooms',
  label: '教室基本資料',
  page: '教室管理',
  to: '/rooms',
  fields: [
    { key: 'id', label: '教室編號', match: /room\s*no|編號|^id$/i, required: true },
    { key: 'name', label: '教室名稱', match: /名稱|^name$/i, required: true },
    { key: 'cap', label: '容納人數', match: /cap|人數/i, required: true },
    { key: 'bld', label: '地點／大樓', match: /build|地點|大樓/i },
  ],
  template: {
    header: ['Room No.', '教室名稱', 'Capacity', 'Building'],
    rows: [['26401', '26401 教室', 20, '本部校區 教學大樓 4F']],
  },
  sample: () => ({
    name: '教室清單（範例）.xlsx',
    header: ['Room No.', '教室名稱', 'Capacity', 'Building'],
    rows: [
      ['26312', '26312 教室', '20', '本部校區 教學大樓 3F'],
      ['26313', '26313 教室', '15', '本部校區 教學大樓 3F'],
      ['26303', '26303 教室', '25', '本部校區 教學大樓 3F'],
    ],
  }),
  check: (v, d) =>
    [
      v.id && !/^[A-Za-z0-9_-]{1,16}$/.test(v.id) && '教室編號只能用英文、數字',
      d.rById(v.id!) && '教室編號已存在',
      v.cap && !isInt(v.cap, 1, 200) && '容納人數須為 1–200 的數字',
    ]
      .filter(Boolean)
      .join('、'),
  toRow: (v) => ({ id: v.id!, name: v.name!, cap: Number(v.cap), bld: v.bld! }),
}

const scores: ImportType<'scores'> = {
  kind: 'scores',
  label: '學生測驗成績',
  page: '學生管理',
  to: '/students',
  fields: [
    { key: 'id', label: '學號', match: /student\s*id|學號|^id$/i, required: true },
    { key: 'listen', label: '聽力', match: /listen|聽力/i, required: true },
    { key: 'read', label: '閱讀', match: /read|閱讀/i, required: true },
    { key: 'total', label: '綜合聽讀', match: /total|綜合/i, required: true },
  ],
  template: { header: ['Student ID', 'Listening', 'Reading', 'Total'], rows: [['S1150230', 320, 305, 312]] },
  sample: (d) => ({
    name: '分級測驗成績（範例）.xlsx',
    header: ['Student ID', 'Listening', 'Reading', 'Total'],
    rows: [
      ...d.students
        .filter((s) => s.active && s.level === '—')
        .slice(0, 4)
        .map((s, i) => [s.id, String(210 + i * 48), String(228 + i * 41), String(219 + i * 45)]),
      ['S1159999', '305', '312', '309'],
      [d.students[0]?.id ?? 'S1150201', '', '288', '290'],
    ],
  }),
  check: (v, d) =>
    [
      v.id && !d.sById(v.id) && `${d.term}查無此學號`,
      ...(['listen', 'read', 'total'] as const).map((k) => v[k] && !isInt(v[k]!, 0, 1200) && '成績須為 0–1200 的數字'),
    ]
      .filter((x, i, a) => x && a.indexOf(x) === i)
      .join('、'),
  toRow: (v) => ({ id: v.id!, listen: Number(v.listen), read: Number(v.read), total: Number(v.total) }),
}

export const IMPORT_TYPES = { students, teachers, rooms, scores }
/** 遊學團不分級，不匯入分級測驗成績 */
export const importTypesOf = (d: Data) =>
  Object.values(IMPORT_TYPES).filter((t) => !(t.kind === 'scores' && d.program === 'tour')) as ImportType[]

export interface CheckedRow {
  /** Excel 裡的第幾列 */
  line: number
  v: Row
  err: string
}
export function checkRows(t: ImportType, rows: Cell[][], map: string[], d: Data): CheckedRow[] {
  const seen = new Map<string, number>()
  return rows.map((r, i) => {
    const v: Row = Object.fromEntries(t.fields.map((f) => [f.key, '']))
    map.forEach((k, j) => {
      if (k) v[k] = String(r[j] ?? '').trim()
    })
    const line = i + 2
    const errs = t.fields.filter((f) => f.required && !v[f.key]).map((f) => `${f.label}缺漏`)
    if (v.id && seen.has(v.id)) errs.push(`${t.fields[0]!.label}重複（第 ${seen.get(v.id)} 列）`)
    else if (v.id) seen.set(v.id, line)
    const e = t.check(v, d)
    if (e) errs.push(e)
    return { line, v, err: errs.join('、') }
  })
}
export const guess = (t: ImportType, header: string[]) => {
  const used = new Set<string>()
  return header.map((h) => {
    if (isPersonal(h)) return ''
    const f = t.fields.find((x) => !used.has(x.key) && x.match.test(h.trim()))
    if (f) used.add(f.key)
    return f?.key ?? ''
  })
}
