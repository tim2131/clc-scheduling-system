import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useTranslateDom } from './lib/i18n'
import { AppLayout, Header } from './layout/Layout'
import { Footer } from './layout/Footer'
import { useBootstrap } from './state/data'
import { useSession } from './state/session'
import { UiHost } from './ui/UiHost'
import { IdleLock } from './pages/account/IdleLock'
import { ForcePassword } from './pages/account/ForcePassword'
import { LoginPage } from './pages/LoginPage'

// 各模組分開打包，進入時才載入
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Courses = lazy(() => import('./pages/courses/CoursesPage'))
const Calendar = lazy(() => import('./pages/calendar/CalendarPage'))
const Builder = lazy(() => import('./pages/builder/BuilderPage'))
const Teachers = lazy(() => import('./pages/teachers/TeachersPage'))
const Students = lazy(() => import('./pages/students/StudentsPage'))
const Rooms = lazy(() => import('./pages/rooms/RoomsPage'))
const NextTerm = lazy(() => import('./pages/nextterm/NextTermPage'))
const Reports = lazy(() => import('./pages/reports/ReportsPage'))
const Settings = lazy(() => import('./pages/settings/SettingsPage'))
const Mine = lazy(() => import('./pages/teacher/MinePage'))
const MyWish = lazy(() => import('./pages/teacher/MyWishPage'))
const StudentApp = lazy(() => import('./pages/student/StudentApp'))

const ADMIN_ONLY = [
  'dashboard',
  'courses',
  'calendar',
  'builder',
  'edit',
  'teachers',
  'rooms',
  'nextterm',
  'reports',
  'settings',
]
const WIDE = ['calendar', 'builder', 'edit']

function Loading({ text = '載入中…' }: { text?: string }) {
  return (
    <div className="panel" style={{ textAlign: 'center', padding: 40 }} role="status">
      {text}
    </div>
  )
}

function Shell({ children }: { children: ReactNode }) {
  return <>{children}</>
}

export function App() {
  useTranslateDom()
  const session = useSession()
  const user = session.data?.user ?? null
  const ready = !!user && !user.mustChangePassword && user.role !== 'student'
  const boot = useBootstrap(ready)
  const loc = useLocation()

  if (session.isLoading)
    return (
      <>
        <Header logged={false} home="/login" />
        <main className="login">
          <Loading text="正在準備你的示範環境…" />
        </main>
        <UiHost />
      </>
    )

  if (session.isError)
    return (
      <>
        <Header logged={false} home="/login" />
        <main className="login">
          <div className="panel" style={{ textAlign: 'center', padding: 40 }}>
            <p>無法連線到伺服器，請稍後再試。</p>
            <button className="btn big pri" onClick={() => session.refetch()}>
              重新連線
            </button>
          </div>
        </main>
        <UiHost />
      </>
    )

  if (!user || user.mustChangePassword) {
    return (
      <>
        <Header logged={false} home="/login" />
        <main className="login">{user?.mustChangePassword ? <ForcePassword /> : <LoginPage />}</main>
        <Footer />
        <UiHost />
        {loc.pathname !== '/login' && <Navigate to="/login" replace state={{ from: loc.pathname }} />}
      </>
    )
  }

  // 學生帳號：獨立的學生端（只拿自己的資料，不載入整個沙盒）
  if (user.role === 'student')
    return (
      <Shell>
        <Suspense fallback={<Loading />}>
          <StudentApp me={user} />
        </Suspense>
        <UiHost />
      </Shell>
    )

  const isTeacher = user.role === 'teacher'
  const home = isTeacher ? '/mine' : '/dashboard'
  const seg = loc.pathname.split('/')[1] ?? ''
  if (!boot.data)
    return (
      <>
        <Header logged={false} home={home} />
        <main>{boot.isError ? <Loading text="資料載入失敗，請重新整理頁面" /> : <Loading />}</main>
        <UiHost />
      </>
    )

  // 老師只能進「我的課表／開課志願／學生」
  if (seg === 'login' || seg === '' || (isTeacher && ADMIN_ONLY.includes(seg))) return <Navigate to={home} replace />

  return (
    <Shell>
      <AppLayout wide={WIDE.includes(seg)} home={home}>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/courses" element={<Courses />} />
            <Route path="/calendar" element={<Calendar />} />
            <Route path="/builder" element={<Builder />} />
            <Route path="/edit/:id" element={<Builder />} />
            <Route path="/teachers" element={<Teachers />} />
            <Route path="/students" element={<Students />} />
            <Route path="/students/:tab" element={<Students />} />
            <Route path="/rooms" element={<Rooms />} />
            <Route path="/nextterm" element={<NextTerm />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/reports/:tab" element={<Reports />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/settings/:tab" element={<Settings />} />
            <Route path="/mine" element={<Mine />} />
            <Route path="/mywish" element={<MyWish />} />
            <Route path="*" element={<Navigate to={home} replace />} />
          </Routes>
        </Suspense>
      </AppLayout>
      <IdleLock minutes={boot.data.settings.idleMinutes} />
      <UiHost />
    </Shell>
  )
}
