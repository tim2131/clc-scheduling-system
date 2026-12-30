// 前後端共用的資料型別。欄位名稱沿用原型，方便對照移植。
import type {
  CourseStatus,
  CourseType,
  Program,
  RequestStatus,
  Role,
  SlotKey,
  StaffRole,
  StudentType,
  SubjectKind,
} from './constants'

/** 遊學團的一團；en 沒填時英文版顯示原名 */
export interface TermGroup {
  name: string
  en: string
}

/** 季別／期別：四季班的一季、暑期短期班的一期、遊學團的一梯。本季、下一季、已結束都由日期推算 */
export interface Term {
  /** 名稱同時是編號，例如「2027冬季班」 */
  id: string
  program: Program
  /** 年度：12 月開課的冬季班算在下一個年度 */
  year: number
  /** 開課日、結束日（含），YYYY-MM-DD；管理者可在「季別行事曆」修改 */
  start: string
  end: string
  weeks: number
  /** 由哪一季自動分配發佈過來的；null = 還沒有 */
  from: string | null
  /** 英文名稱，只有遊學團梯次可以自訂 */
  en: string
  /** 遊學團的團別；其他類別是空陣列 */
  groups: TermGroup[]
}

/** 課程名稱清單的一筆：排課、開課志願、匯入開課總表都從這裡選 */
export interface Subject {
  id: string
  name: string
  /** 英文名稱；沒填時英文版顯示中文 */
  en: string
  kind: SubjectKind
  /** 停用後不能再選，已經排好的課不受影響 */
  active: boolean
}

/** 重複設定；until、count 都是 null 時跟著季別行事曆的結束日 */
export interface Repeat {
  rule: '每週' | '每兩週' | '不重複'
  /** 開始日期；null＝這一季的開課日 */
  from: string | null
  until: string | null
  count: number | null
}

export interface Course {
  id: string
  /** 所屬季別（Term.id） */
  term: string
  type: CourseType
  name: string
  /** 級數 A–I；遊學團為 "T"；選修課為 "—" */
  level: string
  /** 上課日，1 = 週一 … 7 = 週日；小班課程是 [1,2,3,4,5] */
  days: number[]
  /** 開始整點 8–17 */
  start: number
  /** 每次上課時數 1–4 */
  dur: number
  /** 空字串 = 還沒排；只有草稿可以是空的 */
  teacher: string
  /** 空字串 = 還沒排；只有草稿可以是空的 */
  room: string
  cap: number
  students: string[]
  repeat: Repeat
  status: CourseStatus
  /** 以下四個欄位由 recode() 推導 */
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
  /** 每週基本授課時數；超過會提醒 */
  base: number
  /** 每週總時數上限 */
  max: number
  /** 可配合線上授課 */
  online: boolean
  /** 可授課級數（A–I，可複選） */
  lv: string[]
  /** 開課志願 1–5，只記課程名稱；null = 無回應，空陣列 = 只填了其他志願 */
  wishes: string[] | null
  /** 其他志願（不限科目清單） */
  others: string[]
  /** 志願送出時間；管理者代填時為 null */
  wishAt: string | null
  /** 換季後重新收集：上一次填的志願，先帶進表單讓老師確認 */
  last: { wishes: string[]; others: string[] } | null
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

/** 學生在某一季的資料：基本資料來自 students，其餘來自該季的 enrollments */
export interface Student {
  id: string
  zh: string
  en: string
  nat: string
  /** 特殊身分；遊學團為團別 */
  special: string
  /** 報名時間 */
  enroll: string
  notes: StudentNote[]
  /** [季別, 級數]，新到舊 */
  hist: [string, string][]
  /** 入學季度 */
  entry: string
  active: boolean
  /** 以下是這一季的報名資料 */
  term: string
  /** 判定級數；"—" = 尚未判定，"T" = 遊學團不分級 */
  level: string
  /** 編號時段 1–4 */
  code: string
  type: StudentType
  /** 回流生空了幾季 */
  gap: number
  forced: ForcedSlot | null
  tests: { listen: number; read: number; total: number }
  hours: number
  att: number
  /** 系統依測驗成績建議的級數 */
  sug: string
  judge: '尚未判定' | '待判定' | '判定完成' | '已同步'
  /** 判定紀錄：誰、什麼時候、改判原因（和建議不同才有） */
  judgeBy: string
  judgeAt: string | null
  judgeWhy: string
  /** 續讀意願（續讀調查） */
  renew: string
  /** 下一季的時段志願序，例如 ['2', '1']；空陣列 = 沒填，保留原時段 */
  prefs: SlotKey[]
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
  roles: StaffRole[]
  teacherId: string | null
  status: '啟用' | '停用' | '首次登入待變更密碼' | '鎖定中'
  /** 本人送出重設密碼申請，等管理者處理 */
  resetRequested: boolean
  lastLoginAt: string | null
}

export interface Me {
  username: string
  name: string
  /** 可以有多種身分，權限合併 */
  roles: Role[]
  teacherId: string | null
  /** 學生帳號對應的學號 */
  studentId?: string | null
  mustChangePassword: boolean
}

export interface Settings {
  sort: 'enroll' | 'id' | 'name' | 'custom'
  sortCustomCont: boolean
  idleMinutes: number
  /** 下一季規則：確定續讀自動分配、空 2 季以上重新分級 */
  autoAssign: boolean
  regradeGap: boolean
  /** 志願序收集：正在收集哪一季、開始日、截止日、是否開放 */
  wishTerm: string
  wishStart: string
  wishEnd: string
  wishOpen: boolean
  /** 時段意願與開班的決定：鍵為「季別|級數|時段」，值為班數、x（不開班）或 m＋時段（併入） */
  openDecisions: Record<string, string>
  /** 決定開班時選的課程名稱，鍵和 openDecisions 相同 */
  openSubjects: Record<string, string>
  /** 各季最近一次匯入時段意願的時間 */
  slotsAt: Record<string, string>
  /** 估算建議班數時，每班以幾人計算 */
  planSize: number
}

/** 按過「請忽略」的提醒 */
export interface IgnoredIssue {
  key: string
  label: string
  by: string
  at: string
}

/** 進入系統時一次取回的沙盒資料 */
/** 教室借用：管理者登記；start、end 是日期，from、to 是整點（13 到 15） */
export interface Loan {
  id: number
  room: string
  start: string
  end: string
  from: number
  to: number
  /** 借用單位、事由 */
  who: string
  why: string
}

/** 停課日：國定假日、颱風…，全中心共用；不補課，季別的結束日不變。日期是 YYYY-MM-DD */
export interface DayOff {
  id: number
  start: string
  end: string
  name: string
  en: string
}

export interface Bootstrap {
  me: Me
  /** 中心當地的今天（YYYY-MM-DD）；示範環境可以模擬日期，dayShift 是和實際日期差幾天 */
  today: string
  dayShift: number
  /** 全部季別，以及這次回傳的學生名單屬於哪一季 */
  terms: Term[]
  term: string
  holidays: DayOff[]
  /** 教室借用；只有管理者看得到 */
  loans: Loan[]
  /** 管理者拿到全部課程；老師只有自己的；分班老師只有班別對照需要的欄位 */
  courses: Course[]
  teachers: Teacher[]
  /** 目前季別的學生；老師只拿到自己班上的學生 */
  students: Student[]
  rooms: Room[]
  /** 各季的學生人數；遊學團再依團別分開（group），其他類別 group 是空字串 */
  headcount: { term: string; group: string; n: number }[]
  /** 課程名稱清單（含停用的），依設定的順序 */
  subjects: Subject[]
  settings: Settings
  ignored: IgnoredIssue[]
  /** 分班小組成員（學生級數頁顯示） */
  placers: string[]
  /** 學生調整時段申請（只有管理者會拿到，老師是空陣列） */
  requests: StudentRequest[]
  /** 申請重設密碼、等管理者處理的人（只有管理者會拿到） */
  pwRequests: string[]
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
  /** 和其他類別（例如遊學團）共用教師、教室而衝堂 */
  cross?: boolean
}

/** 學生在學生端提出的「調整時段」申請 */
export interface StudentRequest {
  id: number
  student: string
  zh: string
  en: string
  /** 哪一季的申請 */
  term: string
  /** 申請當下的編號時段 */
  from: string
  /** 想調整到的編號時段 */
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
  dayShift: number
  term: Term
  /** 這一季已經結束，不能再申請調整 */
  ended: boolean
  /** 這一季的停課日 */
  holidays: DayOff[]
  courses: {
    id: string
    /** 班別代碼，例如 A1-2 */
    code: string
    name: string
    type: CourseType
    level: string
    days: number[]
    start: number
    dur: number
    room: string
    roomName: string
    teacher: string
  }[]
  requests: StudentRequest[]
  notices: Notice[]
  /** 課程名稱的英文（英文版用） */
  subjects: Pick<Subject, 'name' | 'en'>[]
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
