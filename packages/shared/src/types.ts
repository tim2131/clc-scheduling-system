// 前後端共用的資料型別。欄位名稱沿用原型，方便對照移植。
import type { CourseStatus, CourseType, RequestStatus, Role, StudentType } from './constants'

export interface Course {
  id: string
  term: string
  type: CourseType
  name: string
  /** 級數 A–H；選修課為 "—" */
  level: string
  /** 1 = 週一 … 7 = 週日 */
  day: number
  /** 開始整點 8–17 */
  start: number
  /** 時數 1–4 */
  dur: number
  teacher: string
  room: string
  cap: number
  students: string[]
  repeat: string
  status: CourseStatus
  /** 以下三個欄位由 recode() 推導 */
  slot: number
  sec: number
  grp: string | null
  code: string
}

export type CourseInput = Omit<Course, 'id' | 'slot' | 'sec' | 'grp' | 'code'>

/** [季別, 科目, 級數] */
export type TeachHistory = [string, string, string]

export interface Teacher {
  id: string
  name: string
  title: string
  type: '專任' | '兼任'
  /** 每週時數上限 */
  base: number
  /** 可授級數 */
  lv: string[]
  /** 開課志願 1–3；null = 無回應 */
  wishes: string[] | null
  others: string[]
  /** 可上課時段，格式 "星期-整點"，例如 "1-8" */
  avail: string[]
  hist: TeachHistory[]
  active: boolean
  /** 不在本系統排的其他課時數（原型的 EXTRA） */
  extra: number
}

export interface ForcedSlot {
  slot: string
  why: string
}

/** [分類, 內容] */
export type StudentNote = [string, string]

export interface Student {
  id: string
  zh: string
  en: string
  nat: string
  level: string
  sec: number
  code: string
  type: StudentType
  /** 回流生空了幾季 */
  gap: number
  special: string
  enroll: string
  pref: string
  forced: ForcedSlot | null
  notes: StudentNote[]
  tests: { listen: number; read: number; total: number }
  hours: number
  att: number
  /** [季別, 級數] */
  hist: [string, string][]
  judge: string
  sug: string
  active: boolean
  entry: string
  renew: string
}

export interface Room {
  id: string
  name: string
  cap: number
  bld: string
  eq: string[]
  open: string
  st: '正常' | '維護中' | '停用'
}

export interface LogEntry {
  id: number
  at: string
  user: string
  action: string
  detail: string
  ip: string
}

export interface Account {
  id: number
  username: string
  name: string
  role: Role
  teacherId: string | null
  status: '啟用' | '停用' | '首次登入待變更密碼' | '鎖定中'
  lastLoginAt: string | null
}

export interface Me {
  username: string
  name: string
  role: Role
  teacherId: string | null
  /** 學生帳號對應的學號 */
  studentId?: string | null
  mustChangePassword: boolean
}

export interface Settings {
  sort: 'enroll' | 'id' | 'name' | 'custom'
  sortCustomCont: boolean
  idleMinutes: number
  nextTermPublished: boolean
  [k: string]: unknown
}

/** 進入系統時一次取回的沙盒資料 */
export interface Bootstrap {
  me: Me
  courses: Course[]
  teachers: Teacher[]
  students: Student[]
  rooms: Room[]
  settings: Settings
  /** 學生調整時段申請（只有管理者會拿到，老師是空陣列） */
  requests: StudentRequest[]
  /** 給目前登入老師的通知（管理者是空陣列） */
  notices: Notice[]
  sandbox: { id: string; expiresAt: string }
}

export interface Conflict {
  a: Course
  b: Course
  kind: '教室重複' | '教師重複' | '學生重複'
  /** 學生重複時的學號 */
  who?: string[]
}

/** 學生在學生端提出的「調整時段」申請 */
export interface StudentRequest {
  id: number
  student: string
  zh: string
  en: string
  /** 申請當下的偏好時段代碼 */
  from: string
  /** 想調整到的時段代碼 */
  want: string
  reason: string
  status: RequestStatus
  reply: string
  createdAt: string
  decidedAt: string | null
  decidedBy: string
}

/** 學生端首頁資料（只有自己的資料，不含其他學生） */
export interface StudentHome {
  student: {
    id: string
    zh: string
    en: string
    nat: string
    special: string
    level: string
    type: StudentType
    code: string
    forced: ForcedSlot | null
  }
  term: string
  courses: {
    id: string
    /** 班別代碼，例如 A1-2 */
    code: string
    name: string
    type: CourseType
    level: string
    day: number
    start: number
    dur: number
    room: string
    roomName: string
    teacher: string
  }[]
  requests: StudentRequest[]
  notices: Notice[]
}

/** 站內通知（學生、老師各自看得到自己的） */
export interface Notice {
  id: number
  kind: string
  title: string
  body: string
  sender: string
  createdAt: string
  read: boolean
}
