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

export const LEVELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const
export type Level = (typeof LEVELS)[number]

export const SEASONS = [
  '114年春季班',
  '114年夏季班',
  '114年秋季班',
  '114年冬季班',
  '115年春季班',
  '115年夏季班',
  '115年秋季班',
  '115年冬季班',
] as const
/** 目前季別在 SEASONS 中的索引（115年秋季班） */
export const CURRENT_SEASON_INDEX = 6

export const TERM = '115學年度第一學期（115年秋季班）'
export const NEXT_TERM = '115年冬季班'
export const TERM_SHORT = '115學年度第一學期'
/** 學期起訖（含） */
export const TERM_DATES: Record<string, readonly [string, string]> = {
  [TERM]: ['2026-09-28', '2026-12-18'],
  [NEXT_TERM]: ['2027-01-04', '2027-03-26'],
}

/** 學生偏好時段代碼：第一碼上下午、第二碼時段、第三碼星期組合 */
export const SLOT_CODES: Record<string, string> = {
  '111': '上午 08–10（一三五）',
  '112': '上午 08–10（二四）',
  '121': '上午 10–12（一三五）',
  '122': '上午 10–12（二四）',
  '231': '下午 13–15（一三五）',
  '232': '下午 13–15（二四）',
  '341': '下午 15–17（一三五）',
  '342': '下午 15–17（二四）',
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
export const SUBJECTS = ['綜合聽讀', '閱讀寫作', '會話', '發音', '生活詞語'] as const
export const ELECTIVES = ['書法與文化', '商用華語', '華語影視賞析', '台語入門'] as const
export const EQUIPMENT = ['多媒體設備', '投影機', '電腦/筆電', '白板', '錄音設備'] as const
export const NOTE_CATEGORIES = ['教室需求', '時段需求', '醫療', '家庭', '工作', '其他'] as const

export const COURSE_TYPES = [
  ['必修', '一般課程'],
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

export const ROLES = { admin: '管理者（排課老師）', teacher: '老師', student: '學生' } as const
export type Role = keyof typeof ROLES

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
  { username: 'lin.pj', password: 'Demo@Admin2026', label: '管理者（排課老師）', name: '林佩君' },
  { username: 'wang.dm', password: 'Demo@Teacher2026', label: '老師', name: '王大明' },
  { username: 'lee.ml', password: 'Welcome@2026!', label: '首次登入（需變更密碼）', name: '李美玲' },
  { username: 'S1150201', password: 'Demo@Student2026', label: '學生', name: '王小明' },
] as const

/** 學生調整時段申請的狀態 */
export const REQUEST_STATUSES = ['待審核', '已同意', '未同意'] as const
export type RequestStatus = (typeof REQUEST_STATUSES)[number]
