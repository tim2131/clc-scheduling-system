// 排課系統的基本常數（取自原型網站，供前後端共用）

export const DAYS = ['週一', '週二', '週三', '週四', '週五', '週六', '週日'] as const
/** 星期標籤底色：平日藍綠、週末橘 */
export const DAY_COLORS = ['#28737d', '#28737d', '#28737d', '#28737d', '#28737d', '#d35014', '#d35014'] as const

/** 每日可排課的整點（08:00–18:00） */
export const HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18] as const
/** 四個上課時段：[開始, 結束] */
export const SLOTS: ReadonlyArray<readonly [number, number]> = [
  [8, 10],
  [10, 12],
  [13, 15],
  [15, 17],
]

/** 小班課程的上課日：週一至週五每天上課 */
export const WEEKDAYS = [1, 2, 3, 4, 5] as const

export const LEVELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'] as const
export type Level = (typeof LEVELS)[number]
/** 遊學團不分級 */
export const NO_LEVEL = 'T'
/** 小班人數：6–13 人；低於 6 人會提醒 */
export const CLASS_MIN = 6
export const CLASS_MAX = 13
/** 遊學團每班人數上限 */
export const TOUR_MAX = 20
/** 同時段最多可開幾個平行班 */
export const MAX_PARALLEL = 4

/** 課程類別：課程與學生各自獨立，教師與教室共用（系統會一起檢查衝堂） */
export const PROGRAMS = {
  reg: { label: '四季班', desc: '冬、春、夏、秋四季，每季 10–11 週' },
  short: { label: '暑期短期班', desc: '暑期五週課程，分第一期與第二期' },
  tour: { label: '遊學團', desc: '依合作單位需求安排的短期課程，不分級、以團為單位' },
} as const
export type Program = keyof typeof PROGRAMS
export const PROGRAM_KEYS = Object.keys(PROGRAMS) as Program[]

/** 近兩年的四季班季別（學生入學季、學習歷程、教師授課紀錄用） */
export const SEASONS = [
  '2025夏季班',
  '2025秋季班',
  '2026冬季班',
  '2026春季班',
  '2026夏季班',
  '2026秋季班',
  '2027冬季班',
  '2027春季班',
] as const
/** 四季班一個年度的四季，依開課順序；冬季班跨年，前一年 12 月開課 */
export const QUARTERS = ['冬', '春', '夏', '秋'] as const

/** 編號時段：學生報名時選的上課時段，數字和班別代碼的第二碼相同（A1＝A 級第 1 時段） */
export const SLOT_CODES: Record<string, string> = {
  '1': '上午 08–10',
  '2': '上午 10–12',
  '3': '下午 13–15',
  '4': '下午 15–17',
}
export const SLOT_KEYS = ['1', '2', '3', '4'] as const
export type SlotKey = (typeof SLOT_KEYS)[number]
/** 遊學團一天只分上午、下午，每次 3 小時 */
export const TOUR_SLOTS: ReadonlyArray<readonly [number, number]> = [
  [9, 12],
  [13, 16],
]
export const TOUR_SLOT_CODES: Record<string, string> = {
  '1': '上午 09–12',
  '3': '下午 13–16',
}

export const SPECIAL_STATUSES = [
  '華語文獎學金',
  '臺灣獎學金',
  '自費生',
  '交換生',
  '僑生',
  '新南向獎學金',
  '外交部獎學金',
] as const
export const NATIONALITIES = [
  '日本',
  '韓國',
  '越南',
  '美國',
  '印尼',
  '泰國',
  '法國',
  '德國',
  '菲律賓',
  '馬來西亞',
  '加拿大',
  '西班牙',
] as const
/** 課程名稱的分類；名稱清單由管理者在「系統設定 › 課程名稱」維護，存在資料庫 */
export const SUBJECT_KINDS = { lang: '語言課程', elective: '選修課程', tour: '遊學團課程' } as const
export type SubjectKind = keyof typeof SUBJECT_KINDS
export const SUBJECT_KIND_KEYS = Object.keys(SUBJECT_KINDS) as [SubjectKind, ...SubjectKind[]]
export const EQUIPMENT = ['多媒體設備', '投影機', '電腦/筆電', '白板', '錄音設備'] as const
export const NOTE_CATEGORIES = ['教室需求', '時段需求', '醫療', '家庭', '工作', '其他'] as const

export const COURSE_TYPES = [
  ['小班', '小班課程'],
  ['選修', '選修課程'],
] as const
export type CourseType = (typeof COURSE_TYPES)[number][0]
export type CourseStatus = '正常' | '草稿'

export const STUDENT_TYPES = {
  new: { label: '新生', color: 'var(--new)', cls: 't-new' },
  cont: { label: '延續生', color: 'var(--cont)', cls: 't-cont' },
  ret: { label: '回流生', color: 'var(--ret)', cls: 't-ret' },
} as const
export type StudentType = keyof typeof STUDENT_TYPES

export const CALENDAR_MODES = [
  ['course', '課程行事曆'],
  ['class', '班級總課表'],
  ['teacher', '教師排課表'],
  ['room', '教室分配表'],
] as const
export type CalendarMode = (typeof CALENDAR_MODES)[number][0]

export const STUDENT_SORTS = {
  enroll: '報名時間先後',
  id: '學號',
  name: '姓名筆畫',
  custom: '續讀生優先＋報名時間',
} as const
export type StudentSort = keyof typeof STUDENT_SORTS

/** 四種身分；一個帳號可以同時有多種（例如老師兼分班老師），權限合併 */
export const ROLES = { admin: '管理者', teacher: '老師', placer: '分班老師', student: '學生' } as const
export type Role = keyof typeof ROLES
/** 可以在「帳號與權限」指派的身分 */
export const STAFF_ROLES = ['admin', 'teacher', 'placer'] as const
export type StaffRole = (typeof STAFF_ROLES)[number]
export const ROLE_DESC: Record<StaffRole, string> = {
  admin: '排課、設定、所有資料',
  teacher: '看自己的課表與課程、填志願',
  placer: '判定學生級數',
}

/** 開課志願：第一到第五志願（只選課程名稱），其他志願可再新增 */
export const MAX_WISHES = 5
export const MAX_OTHER_WISHES = 10
export const WISH_NAMES = ['第一志願', '第二志願', '第三志願', '第四志願', '第五志願'] as const

/** 密碼規則：至少 12 碼，需同時含英文字母、數字與符號（bcrypt 上限 72 bytes） */
export const PASSWORD_RULE = {
  minLength: 12,
  maxLength: 72,
  pattern: /^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,72}$/,
  hint: '至少 12 碼，需包含英文字母、數字與符號',
} as const

/**
 * 作品集示範帳號。每位訪客都有自己的沙盒，這組密碼刻意公開在登入頁，
 * 不是正式環境的密鑰；正式部署時請關閉示範模式並改用自己的帳號。
 */
export const DEMO_ACCOUNTS = [
  { username: 'lin.pj', password: 'Demo@Admin2026', label: '管理者', name: '林佩君' },
  { username: 'wang.dm', password: 'Demo@Teacher2026', label: '老師', name: '王大明' },
  { username: 'yang.sf', password: 'Demo@Placer2026', label: '分班老師', name: '楊淑芬' },
  { username: 'lee.ml', password: 'Welcome@2026!', label: '首次登入（需變更密碼）', name: '李美玲' },
  { username: 'S1150201', password: 'Demo@Student2026', label: '學生', name: '王小明' },
] as const

/** 學生調整時段申請的狀態 */
export const REQUEST_STATUSES = ['待審核', '已同意', '未同意'] as const
export type RequestStatus = (typeof REQUEST_STATUSES)[number]
