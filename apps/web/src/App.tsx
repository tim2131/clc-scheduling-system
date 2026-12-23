import { Suspense, useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AppLayout, Header } from './layout/Layout'
import { Footer } from './layout/Footer'
import { useBootstrap } from './state/data'
import { canOpen, homeOf } from './state/roles'
import { useSession } from './state/session'
import { UiHost } from './ui/UiHost'
import { IdleLock } from './pages/account/IdleLock'
import { ForcePassword } from './pages/account/ForcePassword'
import { LoginPage } from './pages/LoginPage'
import {
  Builder,
  Calendar,
  Courses,
  Dashboard,
  LOADERS,
  Mine,
  MyCourses,
  MyWish,
  NextTerm,
  Placement,
  preloadPages,
  Reports,
  Rooms,
  Settings,
  StudentApp,
  Students,
  Teachers,
  type PageKey,
} from './pages/loaders'
import type { Me } from '@sched/shared'

const WIDE = ['calendar', 'builder', 'edit']

/** 等待畫面：0.3 秒內就好的話不會出現，避免一閃而過 */
function Loading({ text = '載入中…' }: { text?: string }) {
  return (
    <div className="panel loadp" role="status">
      {text}
    </div>
  )
}

function Splash({ text, retry }: { text?: string; retry?: () => void }) {
  return (
    <>
      <Header logged={false} home="/login" />
      <main className="login">
        {retry ? (
          <div className="panel" style={{ textAlign: 'center', padding: 40 }} role="alert">
            <p>{text}</p>
            <button type="button" className="btn big pri" onClick={retry}>
              重新連線
            </button>
          </div>
        ) : (
          <Loading text={text} />
        )}
      </main>
      <UiHost />
    </>
  )
}

export function App() {
  const session = useSession()
  const user = session.data?.user ?? null
  const loc = useLocation()

  if (session.isLoading) return <Splash />
  if (session.isError) return <Splash text="無法連線到伺服器，請稍後再試。" retry={() => session.refetch()} />

  if (!user || user.mustChangePassword)
    return (
      <>
        <Header logged={false} home="/login" />
        <main className="login">{user?.mustChangePassword ? <ForcePassword /> : <LoginPage />}</main>
        <Footer />
        <UiHost />
        {loc.pathname !== '/login' && <Navigate to="/login" replace state={{ from: loc.pathname }} />}
      </>
    )

  // 學生帳號：獨立的學生端（只拿自己的資料，不載入整個沙盒）
  if (user.roles.includes('student'))
    return (
      <Suspense fallback={<Splash />}>
        <StudentApp me={user} />
        <UiHost />
      </Suspense>
    )
  // 換帳號時整個重來，不會留著前一個人的畫面
  return <StaffApp key={user.username} user={user} />
}

function StaffApp({ user }: { user: Me }) {
  const boot = useBootstrap(true)
  const loc = useLocation()
  const home = homeOf(user)
  // 只能進自己身分看得到的頁面；進不去的一律到首頁（直接畫出首頁，網址隨後更新，中間不會空白）
  const allowed = canOpen(user, loc.pathname.split('/')[1] ?? '')
  const at = allowed ? loc : { ...loc, pathname: home, search: '' }
  const seg = at.pathname.split('/')[1] ?? ''
  const ready = !!boot.data
  const roles = user.roles.join()
  useEffect(() => {
    if (!ready) return
    const me = { roles: roles.split(',') as Me['roles'] }
    preloadPages((Object.keys(LOADERS) as PageKey[]).filter((k) => canOpen(me, k)))
  }, [ready, roles])

  if (!boot.data) return boot.isError ? <Splash text="資料載入失敗。" retry={() => boot.refetch()} /> : <Splash />

  return (
    <>
      {!allowed && <Navigate to={home} replace />}
      <AppLayout wide={WIDE.includes(seg)} home={home} page={seg}>
        <Suspense fallback={<Loading />}>
          <Routes location={at}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/courses" element={<Courses />} />
            <Route path="/calendar" element={<Calendar />} />
            <Route path="/builder" element={<Builder />} />
            <Route path="/edit/:id" element={<Builder />} />
            <Route path="/teachers" element={<Teachers />} />
            <Route path="/teachers/:tab" element={<Teachers />} />
            <Route path="/students" element={<Students />} />
            <Route path="/students/:tab" element={<Students />} />
            <Route path="/rooms" element={<Rooms />} />
            <Route path="/nextterm" element={<NextTerm />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/reports/:tab" element={<Reports />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/settings/:tab" element={<Settings />} />
            <Route path="/mine" element={<Mine />} />
            <Route path="/mycourses" element={<MyCourses />} />
            <Route path="/mywish" element={<MyWish />} />
            <Route path="/placement" element={<Placement />} />
            <Route path="*" element={<Navigate to={home} replace />} />
          </Routes>
        </Suspense>
      </AppLayout>
      <IdleLock minutes={boot.data.settings.idleMinutes} />
      <UiHost />
    </>
  )
}
