// 七種匯入資料的欄位、範例與檢查規則。電子郵件、電話、護照／居留證等個資欄位一律略過，不讀取也不上傳
import {
  CLASS_MAX,
  conflicts,
  DEFAULT_REPEAT,
  LEVELS,
  NO_LEVEL,
  slotCodesOf,
  slotStart,
  slotTag,
  SPECIAL_STATUSES,
  subjectKind,
  TOUR_MAX,
  type Course,
  type ImportKind,
  type ImportRow,
} from '@sched/shared'
import { tr } from '../../i18n'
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
  /** 這個類型什麼時候用 */
  hint?: string
  /** 匯入完可以去哪裡看 */
  page: string
  to: string
  fields: ImportField[]
  template: { header: string[]; rows: Cell[][] }
  sample: (d: Data) => { name: string; header: string[]; rows: Cell[][] }
  /** 回傳錯誤文字；沒問題回傳空字串 */
  check: (v: Row, d: Data) => string
  toRow: (v: Row, d: Data) => ImportRow<K>
  /** 沒有錯誤的列匯入後會怎樣；warn 是提醒，不影響匯入 */
  notes?: (rows: CheckedRow[], d: Data) => Map<number, { text: string; warn?: string }>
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

/** 範例檔的學號：年度＋季別，每一季都不一樣，匯入到不同季別不會重複 */
const sampleId = (d: Data) => {
  const { cur } = d
  const l = d.termsOf(cur.program).filter((t) => t.year === cur.year)
  const no = { reg: 1, short: 5, tour: 7 }[cur.program] + l.findIndex((t) => t.id === cur.id)
  return (n: number) => `S${cur.year - 1911}9${no}0${n}`
}

const students: ImportType<'students'> = {
  kind: 'students',
  label: '學生基本資料',
  hint: '新生用，可以分好幾批匯入。舊生請改用「續讀調查結果」。',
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
  sample: (d) => {
    const id = sampleId(d)
    return {
      name: `${d.term}新生名單（範例）.xlsx`,
      header: ['Student ID', '中文姓名', 'English Name', 'Nationality', 'Level', 'Time Code', 'Email', 'Passport No.'],
      rows: [
        [id(1), '佐藤美咲', 'Misaki Sato', '日本', 'B', '3', 'misaki@example.com', 'TK0000001'],
        [id(2), '金敏俊', 'Minjun Kim', '韓國', 'A', '1', 'minjun@example.com', 'M00000002'],
        [id(3), '阮玲', 'Linh Nguyen', '越南', 'C', '3', 'linh@example.com', 'C0000003'],
        [id(2), '李承恩', 'Seungeun Lee', '韓國', 'A', '2', 'lee@example.com', 'M00000004'],
        [id(5), '艾瑪', 'Emma Brown', '美國', 'A', '4', 'emma@example.com', '500000005'],
        [id(6), '布迪', 'Budi Santoso', '印尼', 'Z', '2', 'budi@example.com', 'B0000006'],
        [id(7), '皮耶', 'Pierre Martin', '', 'B', '3', 'pierre@example.com', '0000007'],
        [id(8), '安娜', 'Anna Müller', '德國', 'D', '4', 'anna@example.com', 'C00000008'],
      ],
    }
  },
  check: (v, d) =>
    [
      v.id && !/^S\d{7}$/.test(v.id) && '學號格式不符（S 加 7 碼數字）',
      v.id && d.sById(v.id) && '學號已存在，舊生請改用「續讀調查結果」匯入',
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
        ? v.special || (d.cur.groups[0]?.name ?? '')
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

/* ---------- 續讀調查 ---------- */
/** 志願可以寫 2、時段2、10:00-12:00；一格寫好幾個（2、1、3）就依序拆開 */
function slotsIn(s: string, d: Data): string[] | null {
  if (!s) return []
  const codes = slotCodesOf(d.program)
  const out: string[] = []
  for (const x of s.split(/[、,，>→/;；\s]+(?!\d{1,2}:\d)/).filter(Boolean)) {
    const time = parseTime(x)
    const k = time
      ? Object.keys(codes).find((c) => slotStart(c, d.program) === time.start)
      : /^(?:時段|slot)?\s*([1-4])$/i.exec(x)?.[1]
    if (!k) return null
    out.push(k)
  }
  return out
}
const prefsOf = (v: Row, d: Data) => {
  const l = [v.p1, v.p2, v.p3, v.p4].map((x) => slotsIn(x ?? '', d))
  return l.includes(null) ? null : (l.flat() as string[])
}
const RENEW = [
  ['不續讀', /不續|不讀|不報|^(否|no|n|x)$/i],
  ['未回覆', /未回|未定|考慮|^$|^[-—]$/i],
  ['確定續讀', /續讀|續報|確定|^(是|yes|y|o|v)$/i],
] as const
const renewOf = (s: string) => RENEW.find(([, re]) => re.test(s.trim()))?.[0]

const renew: ImportType<'renew'> = {
  kind: 'renew',
  label: '續讀調查結果',
  hint: '舊生用。以學號對到本季學生，更新續讀意願和下一季的時段志願序，接著就能「自動分配下一季」。',
  page: '自動分配下一季',
  to: '/nextterm',
  fields: [
    { key: 'id', label: '學號', match: /student\s*id|學號|^id$/i, required: true },
    { key: 'renew', label: '續讀意願', match: /續讀|意願|renew/i, required: true },
    { key: 'p1', label: '第一志願時段', match: /第?一志願|志願\s*1|志願序|1st/i },
    { key: 'p2', label: '第二志願時段', match: /第?二志願|志願\s*2|2nd/i },
    { key: 'p3', label: '第三志願時段', match: /第?三志願|志願\s*3|3rd/i },
    { key: 'p4', label: '第四志願時段', match: /第?四志願|志願\s*4|4th/i },
  ],
  template: {
    header: ['學號', '續讀意願', '第一志願時段', '第二志願時段', '第三志願時段', '第四志願時段'],
    rows: [
      ['S1150201', '確定續讀', '2', '1', '', ''],
      ['S1150202', '不續讀', '', '', '', ''],
    ],
  },
  sample: (d) => {
    const old = d.students.filter((s) => s.active && s.type === 'cont')
    const say = ['確定續讀', '確定續讀', '確定續讀', '不續讀', '確定續讀', '確定續讀', '未回覆']
    const want = [['2', '1'], ['1', '3', '2'], ['3'], [], ['2', '2'], [], []]
    return {
      name: '續讀調查結果（範例）.xlsx',
      header: ['學號', '姓名', '續讀意願', '第一志願時段', '第二志願時段', '第三志願時段', '第四志願時段'],
      rows: [
        ...old.slice(0, say.length).map((s, i) => [s.id, s.zh, say[i]!, ...[0, 1, 2, 3].map((k) => want[i]![k] ?? '')]),
        ['S1159999', '查無此人', '確定續讀', '1', '', '', ''],
      ],
    }
  },
  check: (v, d) => {
    const p = prefsOf(v, d)
    return [
      v.id && !d.sById(v.id) && `${d.term}查無此學號，新生請用「學生基本資料」匯入`,
      v.renew && !renewOf(v.renew) && '續讀意願須為「確定續讀」「不續讀」或「未回覆」',
      !p && '時段志願須為 1–4，或上課時間（例如 10:00-12:00）',
      p && new Set(p).size !== p.length && '時段志願重複',
    ]
      .filter(Boolean)
      .join('、')
  },
  toRow: (v, d) => ({ id: v.id!, renew: renewOf(v.renew!)!, prefs: prefsOf(v, d) as '1'[] }),
  notes: (rows, d) =>
    new Map(
      rows.map((r) => {
        const say = renewOf(r.v.renew!)
        const p = prefsOf(r.v, d) ?? []
        const text =
          say !== '確定續讀'
            ? say!
            : p.length
              ? `依志願排：時段 ${p.join(' → ')}`
              : `沒填志願，保留原時段 ${d.sById(r.v.id!)?.code ?? ''}`
        return [r.line, { text }]
      }),
    ),
}

/* ---------- 時段意願 ---------- */
const slots: ImportType<'slots'> = {
  kind: 'slots',
  label: '學生時段意願',
  hint: '新生、舊生都可以。以學號對到這一季的學生，更新想上的時段，匯入後就能看每個時段的人數、決定開幾班。',
  page: '時段意願與開班',
  to: '/students/compare',
  fields: [
    { key: 'id', label: '學號', match: /student\s*id|學號|^id$/i, required: true },
    { key: 'code', label: '想上的時段', match: /time|code|時段/i, required: true },
  ],
  template: {
    header: ['學號', '中文姓名', '編號時段'],
    rows: [
      ['S1150201', '王小華', '1'],
      ['S1150202', '陳大文', '10:00-12:00'],
    ],
  },
  sample: (d) => {
    const seated = new Set(d.list.flatMap((c) => c.students))
    const free = d.students.filter((s) => s.active && !seated.has(s.id))
    const l = [...free.filter((s) => s.type === 'new').slice(0, 5), ...free.filter((s) => s.type !== 'new').slice(0, 4)]
    const other = (c: string) => (c === '1' ? '2' : '1')
    return {
      name: `${d.term}時段意願（範例）.xlsx`,
      header: ['學號', '中文姓名', '編號時段'],
      rows: [
        ...l.map((s, i) => [s.id, s.zh, i % 2 ? other(s.code) : s.code]),
        ['S1159997', '查無此人', '1'],
        ...(free[30] ? [[free[30].id, free[30].zh, '5']] : []),
        ...(free[31] ? [[free[31].id, free[31].zh, '']] : []),
      ],
    }
  },
  check: (v, d) =>
    [
      v.id && !d.sById(v.id) && `${d.term}查無此學號`,
      v.code && slotsIn(v.code, d)?.length !== 1 && '時段須為 1–4，或上課時間（例如 10:00-12:00）',
    ]
      .filter(Boolean)
      .join('、'),
  toRow: (v, d) => ({ id: v.id!, code: slotsIn(v.code!, d)![0] as '1' }),
  notes: (rows, d) =>
    new Map(
      rows.map((r) => {
        const s = d.sById(r.v.id!)!
        const code = slotsIn(r.v.code!, d)![0]!
        const text = s.code === code ? '和原本相同' : `${slotTag(s.code)} 改成 ${slotTag(code)}`
        return [r.line, { text }]
      }),
    ),
}

/* ---------- 開課總表 ---------- */
const DAY_CHARS = '一二三四五六日'
/** 週一至週五、一三五、1-5、一、三 → [1, 3]；看不懂回傳 null */
function parseDays(s: string): number[] | null {
  const t = s
    .replace(/星期|禮拜|週|周|\s/g, '')
    .replace(/天/g, '日')
    .replace(/[一二三四五六日]/g, (c) => String(DAY_CHARS.indexOf(c) + 1))
  const range = /^([1-7])[-–~～至到]([1-7])$/.exec(t)
  if (range) {
    const [a, b] = [Number(range[1]), Number(range[2])]
    return a <= b ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : null
  }
  const l = t.split(/[、,，/]|(?<=\d)(?=\d)/).filter(Boolean)
  if (!l.length || !l.every((x) => /^[1-7]$/.test(x))) return null
  return [...new Set(l.map(Number))].sort((a, b) => a - b)
}
/** 08:10-10:00、8-10 → 以整點計算（開始往前、結束往後取整） */
function parseTime(s: string): { start: number; dur: number } | null {
  const m = /^(\d{1,2})(?::?(\d{2}))?\s*[-–~～至到]\s*(\d{1,2})(?::?(\d{2}))?$/.exec(s.trim())
  if (!m) return null
  const start = Number(m[1])
  return { start, dur: Number(m[3]) + (Number(m[4] ?? 0) > 0 ? 1 : 0) - start }
}
const courseType = (v: Row, d: Data) =>
  !v.type
    ? !d.subjectNames(subjectKind('小班', d.program)).includes(v.name!) && d.subjectNames('elective').includes(v.name!)
      ? '選修'
      : '小班'
    : /選修|elective/i.test(v.type)
      ? '選修'
      : /小班|語言|團體|遊學|必修|class|group/i.test(v.type)
        ? '小班'
        : null
/** 有填上課資料的列才會建立課程；只有名稱的列只加進清單 */
const hasPlan = (v: Row) => !!(v.days || v.time || v.room || v.teacher)
const teacherOf = (v: Row, d: Data) => d.teachers.find((t) => t.id === v.teacher || t.name === v.teacher)
const roomOf = (v: Row, d: Data) => d.rooms.find((r) => r.id === v.room || r.name === v.room)
const planOf = (v: Row, d: Data) => {
  const type = courseType(v, d)!
  const time = parseTime(v.time!)!
  return {
    level: (type === '選修' ? '—' : d.program === 'tour' ? NO_LEVEL : v.level!.toUpperCase()) as 'A',
    days: parseDays(v.days!)!,
    ...time,
    teacher: teacherOf(v, d)?.id ?? null,
    room: roomOf(v, d)!.id,
    cap: v.cap ? Number(v.cap) : type === '選修' ? 15 : d.program === 'tour' ? TOUR_MAX : CLASS_MAX,
  }
}

const courses: ImportType<'courses'> = {
  kind: 'courses',
  label: '開課總表',
  hint: '清單沒有的課程名稱會自動新增。有填上課星期、時間、教室的列會建立課程，先存成草稿，排好學生再發布。',
  page: '課程管理',
  to: '/courses',
  fields: [
    { key: 'type', label: '課程類型', match: /類型|類別|type/i },
    { key: 'name', label: '課程名稱', match: /課程|科目|course|subject|^name$/i, required: true },
    { key: 'level', label: '級數', match: /level|級/i },
    { key: 'days', label: '上課星期', match: /星期|上課日|^週|days?/i },
    { key: 'time', label: '上課時間', match: /時間|節次|time/i },
    { key: 'teacher', label: '授課教師', match: /教師|老師|teacher/i },
    { key: 'room', label: '教室', match: /教室|room/i },
    { key: 'cap', label: '人數上限', match: /人數|cap/i },
  ],
  template: {
    header: ['課程類型', '課程名稱', '級數', '上課星期', '上課時間', '授課教師', '教室', '人數上限'],
    rows: [
      ['小班', '綜合聽讀', 'A', '週一至週五', '08:00-10:00', '', '26311', 13],
      ['選修', '新聞華語', '', '週三', '15:00-17:00', '', '301', 15],
      ['選修', '華語歌謠', '', '', '', '', '', ''],
    ],
  },
  sample: (d) => {
    const [r1, r2] = [d.rooms[0]!.id, d.rooms[d.rooms.length - 1]!.id]
    const t = d.teachers.filter((x) => x.active)
    const lv = d.program === 'tour' ? '' : 'B'
    const kind = d.program === 'tour' ? '團體' : '小班'
    const main = d.subjectNames(subjectKind('小班', d.program))[0] ?? '綜合聽讀'
    return {
      name: `${d.term}開課總表（範例）.xlsx`,
      header: ['課程類型', '課程名稱', '級數', '上課星期', '上課時間', '授課教師', '教室', '人數上限'],
      rows: [
        [kind, main, lv, '週一至週五', '08:00-10:00', t[t.length - 1]?.name ?? '', r1, '13'],
        [kind, '語法練習', lv, '週一至週五', '15:00-17:00', '', r2, '13'],
        ['選修', '新聞華語', '', '週二、週四', '16:00-17:00', t[t.length - 2]?.name ?? '', r2, '15'],
        ['選修', '華語歌謠', '', '', '', '', '', ''],
        ['選修', d.subjectNames('elective')[0] ?? '', '', '', '', '', '', ''],
        [kind, main, lv, '週一至週五', '18:00-20:00', '', r1, '13'],
        ['選修', '新聞華語', '', '週五', '13:00-15:00', '陳小明', r1, '15'],
      ],
    }
  },
  check: (v, d) => {
    const type = courseType(v, d)
    const plan = hasPlan(v)
    const time = v.time ? parseTime(v.time) : null
    return [
      v.name!.length > 20 && '課程名稱最多 20 個字',
      !type && '課程類型須為「小班」或「選修」',
      plan && !v.days && '上課星期缺漏',
      v.days && !parseDays(v.days) && '上課星期看不懂（例如：週一至週五、週二、週四）',
      plan && !v.time && '上課時間缺漏',
      v.time && !time && '上課時間格式不符（例如：08:00-10:00）',
      time && (time.dur < 1 || time.dur > 4) && '每次上課須為 1–4 小時',
      time && time.dur >= 1 && (time.start < 8 || time.start + time.dur > 18) && '上課時間須在 08:00–18:00 之間',
      plan && !v.room && '教室缺漏',
      v.room && !roomOf(v, d) && `查無教室「${v.room}」`,
      v.teacher && !teacherOf(v, d) && `查無教師「${v.teacher}」`,
      plan &&
        type === '小班' &&
        d.program !== 'tour' &&
        !(LEVELS as readonly string[]).includes(v.level!.toUpperCase()) &&
        (v.level ? LEVEL_HINT : '級數缺漏'),
      v.cap && !isInt(v.cap, 1, 60) && '人數上限須為 1–60 的數字',
    ]
      .filter(Boolean)
      .join('、')
  },
  toRow: (v, d) => ({ name: v.name!, type: courseType(v, d)!, plan: hasPlan(v) ? planOf(v, d) : null }),
  notes: (rows, d) => {
    // 先假裝這些課都建好了，看看會和誰衝堂
    const made = rows
      .filter((r) => hasPlan(r.v))
      .map((r): Course => {
        const { teacher, ...p } = planOf(r.v, d)
        return {
          ...p,
          teacher: teacher ?? '',
          id: 'row' + r.line,
          term: d.term,
          type: courseType(r.v, d)!,
          name: r.v.name!,
          students: [],
          repeat: DEFAULT_REPEAT,
          status: '草稿',
          slot: 0,
          sec: 0,
          grp: null,
          code: `第 ${r.line} 列`,
        }
      })
    const hit = conflicts([...d.list, ...d.others, ...made], d.terms, d.holidays)
    const seen = new Set(d.subjects.filter((s) => s.active).map((s) => s.kind + s.name))
    return new Map(
      rows.map((r) => {
        const key = subjectKind(courseType(r.v, d)!, d.program) + r.v.name
        const isNew = !seen.has(key)
        seen.add(key)
        const id = 'row' + r.line
        const cf = hit.filter((x) => x.a.id === id || x.b.id === id)
        const warn = cf
          .map((x) =>
            `${x.kind === '教室重複' ? '教室' : '教師'}和 ${x.a.id === id ? x.b.code : x.a.code} 衝堂`.replace(
              / (第 \d+ 列) /,
              '$1',
            ),
          )
          .filter((x, i, a) => a.indexOf(x) === i)
          .map(tr)
          .join('、')
        const text = hasPlan(r.v)
          ? isNew
            ? '新增名稱並建立課程'
            : '建立課程'
          : isNew
            ? '新增課程名稱'
            : '清單已經有，不重複新增'
        return [r.line, { text, warn }]
      }),
    )
  },
}

const IMPORT_TYPES = { renew, students, slots, scores, courses, teachers, rooms }
/** 遊學團不分級、照團別上課，不匯入分級測驗成績和時段意願；續讀調查只有四季班有，每一季各自匯入 */
export const importTypesOf = (d: Data) =>
  Object.values(IMPORT_TYPES).filter(
    (t) =>
      !(['scores', 'slots'].includes(t.kind) && d.program === 'tour') && !(t.kind === 'renew' && d.program !== 'reg'),
  ) as ImportType[]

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
