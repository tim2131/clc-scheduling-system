// 英文介面（原型規格 1b）：以字典轉換畫面上的中文短字串
import { useEffect, useSyncExternalStore } from 'react'

/* prettier-ignore */
export const NAV_TEXT = {
  "zh": {
    "dashboard": "總覽／儀表板",
    "courses": "課程管理",
    "teachers": "教師管理",
    "students": "學生管理",
    "rooms": "教室管理",
    "calendar": "排課行事曆",
    "builder": "建立新課程",
    "nextterm": "自動分配下一季",
    "reports": "報表匯出匯入",
    "settings": "系統設定",
    "search": "搜尋課程、教師、教室、學生",
    "main": "主要功能",
    "sched": "排課作業",
    "sys": "系統",
    "profile": "個人設定",
    "logout": "登出",
    "notif": "系統通知",
    "role": "管理者（排課老師）",
    "roleT": "老師",
    "mine": "我的課表",
    "mywish": "開課志願與偏好時段"
  },
  "en": {
    "dashboard": "Dashboard",
    "courses": "Courses",
    "teachers": "Teachers",
    "students": "Students & Placement",
    "rooms": "Classrooms",
    "calendar": "Schedule Calendar",
    "builder": "New Course (Drag & Drop)",
    "nextterm": "Next-term Auto Allocation",
    "reports": "Import / Export",
    "settings": "Settings",
    "search": "Search courses, teachers, rooms, students",
    "main": "Main",
    "sched": "Scheduling",
    "sys": "System",
    "profile": "Profile",
    "logout": "Sign out",
    "notif": "Notifications",
    "role": "Administrator (Scheduler)",
    "roleT": "Teacher",
    "mine": "My Timetable",
    "mywish": "Course Preferences & Time"
  }
} as const
export type NavKey = keyof (typeof NAV_TEXT)['zh']

/* prettier-ignore */
const EN_DICT: [string, string][] = [
[
"115學年度第一學期（115年秋季班）",
"AY115 Term 1 (Fall 2026)"
],
[
"匯出 Excel / PDF",
"Export Excel / PDF"
],
[
"教師授課意願與時數監控中心",
"Teacher Preferences & Hours Monitor"
],
[
"教室借用／排課狀態對照表",
"Classroom Booking Matrix"
],
[
"智慧分班與判定控制中心",
"Smart Placement Center"
],
[
"人數超過教室容納上限",
"Over room capacity"
],
[
"Excel 批次匯入",
"Excel Import"
],
[
"115學年度第一學期",
"AY115 Term 1"
],
[
"一鍵自動整理志願序",
"Auto-sort preferences"
],
[
"選課／配班歷史紀錄",
"Enrolment History"
],
[
"開課志願與偏好時段",
"Preferences & Time"
],
[
"資料預覽與格式檢查",
"Preview & Validation"
],
[
"115-1 秋季班",
"115-1 Fall"
],
[
"教室篩選與空缺查詢",
"Classroom Filter & Vacancy"
],
[
"自動分配下一季課程",
"Next-term Auto Allocation"
],
[
"新舊生時段意願比對",
"New vs. Returning Time Preferences"
],
[
"學生名單／智慧分班",
"Students / Placement"
],
[
"會議修改與規格對照",
"Meeting Changes & Spec Checklist"
],
[
"選修（不排學生）",
"Elective (no students)"
],
[
"必要設備(複選)",
"Equipment"
],
[
"批次排入勾選學生",
"Add checked students"
],
[
"批次修改判定級數",
"Batch Edit Level"
],
[
"老師最終判定級數",
"Final Level"
],
[
"時數／人數上限",
"Hours / Capacity"
],
[
"僅此時段可授課",
"Available at this time"
],
[
"自動分配下一季",
"Next-term allocation"
],
[
"志願序批次編輯",
"Batch edit preferences"
],
[
"115年秋季班",
"Fall 2026"
],
[
"115年冬季班",
"Winter 2026"
],
[
"同時段班級比對",
"Same-slot Class Comparison"
],
[
"可授課教師清單",
"Available Teachers"
],
[
"可使用教室清單",
"Available Classrooms"
],
[
"確認建立並發布",
"Create & Publish"
],
[
"同時段開班數",
"Parallel classes"
],
[
"報名時間先後",
"Enrolment time"
],
[
"時段衝突偵測",
"Conflict detection"
],
[
"學習歷程換算",
"Learning History"
],
[
"學習等級判定",
"Level Assessment"
],
[
"可授課程等級",
"Levels"
],
[
"本季授課清單",
"My Courses"
],
[
"開放使用時段",
"Open Hours"
],
[
"教師時數警示",
"Hour alerts"
],
[
"林佩君 老師",
"Ms. Lin Cheng-Fen"
],
[
"王大明 老師",
"Mr. Wang Da-Ming"
],
[
"報表匯出匯入",
"Import / Export"
],
[
"本季學生組成",
"Student Mix"
],
[
"教師時數監控",
"Teacher Hours"
],
[
"超過教室容納",
"Over room capacity"
],
[
"匯入學生成績",
"Import Scores"
],
[
"執行智慧判定",
"Run Placement"
],
[
"編輯教師資料",
"Edit Teacher"
],
[
"查看衝突時段",
"View Conflicts"
],
[
"開課意願回應",
"Preference Reply"
],
[
"系統建議級數",
"Suggested Level"
],
[
"老師最終判定",
"Final Level"
],
[
"判定狀態篩選",
"Result Status"
],
[
"開課志願序",
"Course Preferences"
],
[
"專兼任狀態",
"Employment"
],
[
"帳號與權限",
"Accounts & Roles"
],
[
"密碼與安全",
"Password & Security"
],
[
"地點／大樓",
"Building"
],
[
"本週使用率",
"Utilisation"
],
[
"建立新課程",
"New Course"
],
[
"待處理事項",
"To-do"
],
[
"課程行事曆",
"Course Calendar"
],
[
"班級總課表",
"Class Timetable"
],
[
"教師排課表",
"Teacher Timetable"
],
[
"教室分配表",
"Room Allocation"
],
[
"同時段多班",
"Parallel classes"
],
[
"同步至系統",
"Sync"
],
[
"衝堂檢核",
"Conflict check"
],
[
"上課教師",
"Teacher"
],
[
"上課教室",
"Classroom"
],
[
"上課學生",
"Students"
],
[
"重複設定",
"Repeat"
],
[
"重複星期",
"Repeat on"
],
[
"一般課程",
"Regular"
],
[
"直到日期",
"Until date"
],
[
"重複次數",
"Times"
],
[
"人數上限",
"Capacity"
],
[
"排序依據",
"Sort by"
],
[
"全部人數",
"Capacity"
],
[
"可選人數",
"Available"
],
[
"已選數量",
"Selected"
],
[
"本頁全選",
"Select page"
],
[
"批次操作",
"Batch"
],
[
"一鍵提醒",
"Remind"
],
[
"全部狀態",
"All"
],
[
"測驗成績",
"Test Scores"
],
[
"偏好時段",
"Preferred Time"
],
[
"基本資料",
"Basic Info"
],
[
"排課設定",
"Scheduling"
],
[
"教師編號",
"Teacher ID"
],
[
"我的課表",
"My Timetable"
],
[
"排課規則",
"Scheduling Rules"
],
[
"系統日誌",
"Audit Log"
],
[
"匯出報表",
"Export"
],
[
"欄位對映",
"Field Mapping"
],
[
"教室名稱",
"Room"
],
[
"教室編號",
"Room ID"
],
[
"容納人數",
"Capacity"
],
[
"設備清單",
"Equipment"
],
[
"維護狀態",
"Maintenance"
],
[
"本季課程",
"Courses"
],
[
"已排學生",
"Placed"
],
[
"編輯課程",
"Edit Course"
],
[
"課程篩選",
"Course Filter"
],
[
"系統設定",
"Settings"
],
[
"可用資源",
"Resources"
],
[
"排課畫布",
"Scheduling Canvas"
],
[
"學生列表",
"Student List"
],
[
"選課熱度",
"Demand"
],
[
"較少人選",
"Low"
],
[
"人數適中",
"Medium"
],
[
"熱門時段",
"High"
],
[
"儲存草稿",
"Save Draft"
],
[
"取消建立",
"Cancel"
],
[
"清除資料",
"Clear"
],
[
"確認篩選",
"Apply"
],
[
"儲存變更",
"Save Changes"
],
[
"返回取消",
"Cancel"
],
[
"儲存修改",
"Save"
],
[
"儲存判定",
"Save Result"
],
[
"一鍵同步",
"Sync All"
],
[
"新增課程",
"New Course"
],
[
"新增教師",
"New Teacher"
],
[
"新增學生",
"New Student"
],
[
"新增教室",
"New Room"
],
[
"匯出課程",
"Export"
],
[
"一鍵列印",
"Print"
],
[
"編輯級數",
"Edit Level"
],
[
"上課時段",
"Time"
],
[
"課程名稱",
"Course"
],
[
"課程代碼",
"Code"
],
[
"課程類型",
"Type"
],
[
"科目名稱",
"Subject"
],
[
"學生人數",
"Students"
],
[
"上課教室",
"Room"
],
[
"授課教師",
"Teacher"
],
[
"開課狀態",
"Status"
],
[
"操作項目",
"Actions"
],
[
"教師身分",
"Employment"
],
[
"授課狀態",
"Load Status"
],
[
"開課意願",
"Preference"
],
[
"判定狀態",
"Result"
],
[
"學生類型",
"Student Type"
],
[
"班別梯次",
"Intake"
],
[
"編班狀態",
"Placement"
],
[
"中文姓名",
"Chinese Name"
],
[
"英文姓名",
"English Name"
],
[
"編號時段",
"Time Code"
],
[
"特殊身分",
"Status"
],
[
"入學季度",
"Entry Term"
],
[
"最近就讀",
"Last Term"
],
[
"續讀意願",
"Re-enrol"
],
[
"特殊狀況",
"Special notes"
],
[
"時數監控",
"Hours"
],
[
"狀態標籤",
"Status"
],
[
"意願統計",
"Preferences"
],
[
"第一志願",
"1st choice"
],
[
"第二志願",
"2nd choice"
],
[
"第三志願",
"3rd choice"
],
[
"其他志願",
"Other"
],
[
"接近上限",
"Near limit"
],
[
"上限警示",
"Over limit"
],
[
"判定完成",
"Done"
],
[
"尚未判定",
"Not judged"
],
[
"顯示資料",
"Showing"
],
[
"每兩週",
"Bi-weekly"
],
[
"不重複",
"Once"
],
[
"已停用",
"Disabled"
],
[
"選修課",
"Elective"
],
[
"延續生",
"Continuing"
],
[
"回流生",
"Returning"
],
[
"無回應",
"No reply"
],
[
"已同步",
"Synced"
],
[
"待判定",
"Pending"
],
[
"上午:",
"AM "
],
[
"下午:",
"PM "
],
[
"中午:",
"Noon "
],
[
"前一頁",
"Prev"
],
[
"下一頁",
"Next"
],
[
"每週",
"Weekly"
],
[
"全部",
"All"
],
[
"備註",
"Remarks"
],
[
"職稱",
"Title"
],
[
"姓名",
"Name"
],
[
"列印",
"Print"
],
[
"匯出",
"Export"
],
[
"登入",
"Sign in"
],
[
"帳號",
"Account"
],
[
"變更密碼",
"Change password"
],
[
"示範用",
"Demo"
],
[
"切換為老師視角",
"Switch to teacher view"
],
[
"切換為學生視角",
"Switch to student view"
],
[
"切換回管理者",
"Switch back to admin"
],
[
"還原示範資料",
"Reset demo data"
],
[
"學生調整時段申請待審核",
"student time-change requests pending"
],
[
"學生調整申請",
"Student requests"
],
[
"密碼",
"Password"
],
[
"備份",
"Backup"
],
[
"衝堂",
"Conflict"
],
[
"查看",
"View"
],
[
"編輯",
"Edit"
],
[
"刪除",
"Delete"
],
[
"停用",
"Disable"
],
[
"啟用",
"Enable"
],
[
"執行",
"Run"
],
[
"學期",
"Term"
],
[
"級數",
"Level"
],
[
"班別",
"Class"
],
[
"國籍",
"Nationality"
],
[
"學號",
"Student ID"
],
[
"新生",
"New"
],
[
"必排",
"Fixed"
],
[
"正常",
"Normal"
],
[
"草稿",
"Draft"
],
[
"週一",
"Mon"
],
[
"週二",
"Tue"
],
[
"週三",
"Wed"
],
[
"週四",
"Thu"
],
[
"週五",
"Fri"
],
[
"週六",
"Sat"
],
[
"週日",
"Sun"
],
[
"上午",
"AM "
],
[
"下午",
"PM "
],
[
"中午",
"Noon "
],
[
"全選",
"Select all"
],
[
"共",
"Total "
],
[
"筆",
""
]
]
EN_DICT.sort((a, b) => b[0].length - a[0].length)

export type Lang = 'zh' | 'en'
let lang: Lang = 'zh'
try {
  if (localStorage.getItem('lang') === 'en') lang = 'en'
} catch {
  /* 私密模式可能無法存取 */
}
const subs = new Set<() => void>()
export function setLang(v: Lang) {
  lang = v
  try {
    localStorage.setItem('lang', v)
  } catch {
    /* 略過 */
  }
  subs.forEach((f) => f())
}
export const useLang = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f)
      return () => subs.delete(f)
    },
    () => lang,
  )
export const t = (k: NavKey) => NAV_TEXT[lang][k] ?? k

const trText = (s: string) => {
  for (const [z, e] of EN_DICT) if (s.includes(z)) s = s.split(z).join(e)
  return s
}
const CJK = /[\u4e00-\u9fff]/
const EXACT: Record<string, string> = { 月: 'Month', 週: 'Week', 日: 'Day', 列表: 'List' }

function translate(root: Node) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const p = n.parentElement
    if (!p || p.closest('script,style,.nolang,input,textarea')) continue
    const v = n.nodeValue ?? ''
    if (!CJK.test(v)) continue
    const k = v.trim()
    if (p.closest('.seg') && EXACT[k]) {
      n.nodeValue = EXACT[k]
      continue
    }
    if (k.replace(/[\s：:]/g, '').length > 16) continue
    const nv = trText(v)
    if (nv !== v) n.nodeValue = nv
  }
  if (root instanceof Element || root instanceof Document) {
    root.querySelectorAll<HTMLInputElement>('input[placeholder],textarea[placeholder]').forEach((i) => {
      const p = i.getAttribute('placeholder') ?? ''
      if (CJK.test(p))
        i.setAttribute('placeholder', trText(p.replace('請輸入', 'Search ').replace('請選擇', 'Select ')))
    })
  }
}

/** 英文模式時持續把畫面上的中文轉成英文（只轉短字串，長段說明維持中文） */
export function useTranslateDom() {
  const l = useLang()
  useEffect(() => {
    if (l !== 'en') return
    let queued = false
    translate(document.body)
    const mo = new MutationObserver(() => {
      if (queued) return
      queued = true
      requestAnimationFrame(() => {
        queued = false
        translate(document.body)
      })
    })
    mo.observe(document.body, { childList: true, subtree: true, characterData: true })
    return () => mo.disconnect()
  }, [l])
}
