// 各頁分開打包；登入後先載入首頁那一包，其他頁在閒置時預先載入，換頁不用等
import { lazy } from 'react'

export const LOADERS = {
  dashboard: () => import('./Dashboard'),
  courses: () => import('./courses/CoursesPage'),
  calendar: () => import('./calendar/CalendarPage'),
  builder: () => import('./builder/BuilderPage'),
  teachers: () => import('./teachers/TeachersPage'),
  students: () => import('./students/StudentsPage'),
  rooms: () => import('./rooms/RoomsPage'),
  nextterm: () => import('./nextterm/NextTermPage'),
  reports: () => import('./reports/ReportsPage'),
  settings: () => import('./settings/SettingsPage'),
  mine: () => import('./teacher/MinePage'),
  mycourses: () => import('./teacher/MyCoursesPage'),
  mywish: () => import('./teacher/MyWishPage'),
  placement: () => import('./students/PlacementPage'),
  my: () => import('./student/StudentApp'),
}
export type PageKey = keyof typeof LOADERS

export const Dashboard = lazy(LOADERS.dashboard)
export const Courses = lazy(LOADERS.courses)
export const Calendar = lazy(LOADERS.calendar)
export const Builder = lazy(LOADERS.builder)
export const Teachers = lazy(LOADERS.teachers)
export const Students = lazy(LOADERS.students)
export const Rooms = lazy(LOADERS.rooms)
export const NextTerm = lazy(LOADERS.nextterm)
export const Reports = lazy(LOADERS.reports)
export const Settings = lazy(LOADERS.settings)
export const Mine = lazy(LOADERS.mine)
export const MyCourses = lazy(LOADERS.mycourses)
export const MyWish = lazy(LOADERS.mywish)
export const Placement = lazy(LOADERS.placement)
export const StudentApp = lazy(LOADERS.my)

export const loadPage = (path: string) => {
  const k = path.split('/')[1] as PageKey
  return Object.hasOwn(LOADERS, k) ? LOADERS[k]().catch(() => null) : Promise.resolve(null)
}
/** 瀏覽器有空時把這個身分用得到的其他頁先載好 */
export function preloadPages(keys: PageKey[]) {
  const idle = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 800))
  const rest = [...keys]
  const next = () => {
    const k = rest.shift()
    if (k) LOADERS[k]().finally(() => idle(next))
  }
  idle(next)
}
