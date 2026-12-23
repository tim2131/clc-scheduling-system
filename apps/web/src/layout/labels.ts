// 選單與頁首的文字
export const LABEL = {
  dashboard: '總覽／儀表板',
  courses: '課程管理',
  teachers: '教師管理',
  students: '學生管理',
  rooms: '教室管理',
  calendar: '排課行事曆',
  builder: '建立新課程',
  nextterm: '自動分配下一季',
  reports: '報表匯出匯入',
  settings: '系統設定',
  search: '搜尋課程、教師、教室、學生',
  profile: '個人設定',
  logout: '登出',
  notif: '系統通知',
  mine: '我的課表',
  mywish: '開課志願與可授課級數',
  mycourses: '課程管理',
  placement: '學生級數',
} as const
export type NavKey = keyof typeof LABEL
