import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { DAYS, hl, timeLabel } from '@sched/shared'
import { api } from '../lib/api'
import { setLang, t, useLang, type NavKey } from '../lib/i18n'
import type { IconName } from '../lib/icons'
import { useData } from '../state/data'
import { useSession, useSetUser } from '../state/session'
import { Icon } from '../ui/Icon'
import { closeDrawer, closeModal, confirmBox, toast } from '../ui/store'
import { openCourseView } from '../pages/calendar/CourseView'
import { openStudentEdit } from '../pages/students/StudentEdit'
import { openTeacherEdit } from '../pages/teachers/TeacherEdit'
import { openPasswordModal, openProfileModal } from '../pages/account/AccountModals'
import { StudentInfoPop, typeLabel } from '../pages/common'
import { Footer } from './Footer'
import { Logo } from './Logo'

const NAV: [NavKey, IconName][] = [
  ['dashboard', 'gauge'],
  ['courses', 'book'],
  ['teachers', 'teacherBoard'],
  ['students', 'grad'],
  ['rooms', 'school'],
  ['calendar', 'calendar'],
  ['reports', 'excel'],
  ['settings', 'gear'],
]
const NAV_T: [NavKey, IconName][] = [
  ['mine', 'calendar'],
  ['mywish', 'list'],
  ['students', 'grad'],
]
/** 子頁面對應到哪個選單項目 */
const NAVMAP: Record<string, string> = { builder: 'calendar', edit: 'courses', nextterm: 'courses' }

export function Header({
  logged,
  home,
  onMenu,
  menuOpen,
}: {
  logged: boolean
  home: string
  onMenu?: () => void
  menuOpen?: boolean
}) {
  return (
    <header className="top">
      <Link className="logo" to={home} aria-label="示範大學 華語中心 排課系統首頁">
        <Logo />
      </Link>
      <span className="sp" />
      {logged && (
        <button className="hamb" id="menuBtn" aria-label="功能選單" aria-expanded={menuOpen} onClick={onMenu}>
          <i />
          <i />
          <i />
          <span className="hdot" aria-hidden="true" />
        </button>
      )}
    </header>
  )
}

function GlobalSearch({ onPick }: { onPick: () => void }) {
  const d = useData()
  const [v, setV] = useState('')
  const [open, setOpen] = useState(false)
  const nav = useNavigate()
  const q = v.trim()
  const lq = q.toLowerCase()
  const res: { to: string; icon: IconName; label: string; sub: string; open?: () => void }[] = q
    ? [
        ...d.courses
          .filter((c) => (c.name + c.code + c.room).includes(q))
          .slice(0, 5)
          .map((c) => ({
            to: '/courses',
            icon: 'book' as const,
            label: `${c.name} ${c.code}`,
            sub: timeLabel(c),
            open: () => openCourseView(c.id),
          })),
        ...d.teachers
          .filter((x) => x.name.includes(q) || x.id.includes(q))
          .slice(0, 4)
          .map((x) => ({
            to: '/teachers',
            icon: 'teacherBoard' as const,
            label: x.name + ' 老師',
            sub: x.type,
            open: () => openTeacherEdit(x.id),
          })),
        ...d.rooms
          .filter((x) => x.name.includes(q))
          .slice(0, 3)
          .map((x) => ({ to: '/rooms', icon: 'school' as const, label: x.name, sub: '容納 ' + x.cap + ' 人' })),
        ...d.students
          .filter((x) => (x.zh + x.en + x.id).toLowerCase().includes(lq))
          .slice(0, 5)
          .map((x) => ({
            to: '/students',
            icon: 'grad' as const,
            label: `${x.zh} / ${x.en}`,
            sub: typeLabel(x),
            open: () => openStudentEdit(x.id),
          })),
      ]
    : []
  const isTeacher = d.me.role === 'teacher'
  return (
    <div className="np-search gsearch">
      <Icon n="search" />
      <input
        id="gq"
        placeholder={t('search')}
        autoComplete="off"
        value={v}
        aria-label={t('search')}
        onChange={(e) => {
          setV(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      <div className={'gres' + (open && q ? ' on' : '')} id="gres">
        {res.length ? (
          res.map((r, i) => (
            <a
              key={i}
              href={r.to}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.preventDefault()
                onPick()
                setV('')
                if (!isTeacher || r.to === '/students') nav(r.to)
                if (r.open && !isTeacher) setTimeout(r.open, 60)
              }}
            >
              <Icon n={r.icon} />
              {r.label}
              <small>{r.sub}</small>
            </a>
          ))
        ) : (
          <a>查無結果</a>
        )}
      </div>
    </div>
  )
}

function NavPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const d = useData()
  const lang = useLang()
  const loc = useLocation()
  const nav = useNavigate()
  const setUser = useSetUser()
  const session = useSession()
  const me = d.me
  const T_ = me.role === 'teacher'
  const items = T_ ? NAV_T : NAV
  const seg = loc.pathname.split('/')[1] ?? ''
  const cur = NAVMAP[seg] ?? seg
  const noReply = d.teachers.filter((x) => x.active && !x.wishes)
  const cf = d.conflicts
  const reqs = d.requests.filter((r) => r.status === '待審核')

  const logout = async () => {
    onClose()
    await api.post('/auth/logout').catch(() => null)
    setUser(null)
    nav('/login')
    toast('已安全登出')
  }
  // 作品集示範：一鍵切換成另一個示範帳號
  const switchRole = async () => {
    onClose()
    const acc = session.data?.demoAccounts[T_ ? 0 : 1]
    if (!acc) return
    try {
      await api.post('/auth/logout')
      const r = await api.post<{ user: typeof me }>('/auth/login', { username: acc.username, password: acc.password })
      setUser(r.user)
      nav(T_ ? '/dashboard' : '/mine')
      toast(T_ ? `已切換回管理者：${acc.name} 老師` : `已切換為老師視角：${acc.name} 老師`)
    } catch (e) {
      toast(e instanceof Error ? e.message : '切換失敗')
      setUser(null)
    }
  }
  // 作品集示範：切換成學生帳號，看學生端
  const switchStudent = async () => {
    onClose()
    const acc = session.data?.demoAccounts[3]
    if (!acc) return
    try {
      await api.post('/auth/logout')
      const r = await api.post<{ user: typeof me }>('/auth/login', { username: acc.username, password: acc.password })
      setUser(r.user)
      nav('/my')
      toast(`已切換為學生視角：${acc.name} 同學`)
    } catch (e) {
      toast(e instanceof Error ? e.message : '切換失敗')
      setUser(null)
    }
  }
  const reset = async () => {
    onClose()
    const ok = await confirmBox({
      title: '還原示範資料',
      msg: '這個示範環境只有你看得到。還原後會回到初始資料，你做的修改都會清除，並需要重新登入。',
      okText: '確認還原',
      kind: 'danger',
    })
    if (!ok) return
    await api.post('/sandbox/reset')
    setUser(null)
    nav('/login')
    toast('已還原示範資料')
  }

  return (
    <>
      <div className="navmask" id="navMask" hidden={!open} onClick={onClose} />
      <nav className="navpanel" id="navPanel" hidden={!open} aria-label="功能選單">
        <div className="np-user">
          <span className="av">{me.name[0]}</span>
          <div className="np-who">
            <b>{me.name} 老師</b>
            <small>{T_ ? t('roleT') : t('role')}</small>
          </div>
          <div className="lang2" role="group" aria-label="介面語言">
            {(['zh', 'en'] as const).map((l) => (
              <button
                key={l}
                className={lang === l ? 'on' : ''}
                onClick={() => {
                  setLang(l)
                  toast(l === 'en' ? 'Interface switched to English (menus & headers)' : '已切換為中文介面')
                  if (l === 'zh') location.reload()
                }}
              >
                {l === 'zh' ? '中文' : 'EN'}
              </button>
            ))}
          </div>
        </div>
        <GlobalSearch onPick={onClose} />
        <div className="np-links">
          {items.map(([k, i]) => (
            <NavLink key={k} to={'/' + k} className={cur === k ? 'on' : ''} onClick={onClose}>
              <Icon n={i} />
              {t(k)}
            </NavLink>
          ))}
        </div>
        {!T_ && (
          <details className="np-sec">
            <summary>
              <Icon n="bell" />
              {t('notif')}
              <span className="cnt">{(noReply.length ? 1 : 0) + (cf.length ? 1 : 0) + (reqs.length ? 1 : 0) + 1}</span>
            </summary>
            {reqs.length > 0 && (
              <div className="nt">
                <b>{reqs.length} 筆學生調整時段申請待審核</b>
                <small>{reqs.map((r) => r.zh).join('、')}</small>
              </div>
            )}
            {noReply.length > 0 && (
              <div className="nt">
                <b>{noReply.length} 位老師開課意願無回應</b>
                <small>{noReply.map((x) => x.name).join('、')}</small>
              </div>
            )}
            {cf.length > 0 && (
              <div className="nt">
                <b>偵測到衝堂 {cf.length} 筆</b>
                <small>
                  {cf
                    .slice(0, 2)
                    .map((x) => `${DAYS[x.a.day - 1]} ${hl(x.a.start)} ${x.a.room}（${x.a.code}、${x.b.code}）`)
                    .join('；')}
                </small>
              </div>
            )}
            <div className="nt">
              <b>每日增量備份完成</b>
              <small>今日 02:00</small>
            </div>
          </details>
        )}
        <div className="np-links np-sm">
          <a
            href="#"
            onClick={(e) => {
              e.preventDefault()
              onClose()
              openProfileModal(me)
            }}
          >
            <Icon n="user" />
            {t('profile')}
          </a>
          <a
            href="#"
            onClick={(e) => {
              e.preventDefault()
              onClose()
              openPasswordModal(setUser)
            }}
          >
            <Icon n="lock" />
            變更密碼
          </a>
        </div>
        <div className="np-links np-sm np-demo">
          <span className="np-cap">示範用</span>
          <a
            href="#"
            onClick={(e) => {
              e.preventDefault()
              switchRole()
            }}
          >
            <Icon n="swap" />
            {T_ ? '切換回管理者（林佩君）' : '切換為老師視角（王大明）'}
          </a>
          <a
            href="#"
            onClick={(e) => {
              e.preventDefault()
              switchStudent()
            }}
          >
            <Icon n="grad" />
            切換為學生視角（王小明）
          </a>
          <a
            href="#"
            onClick={(e) => {
              e.preventDefault()
              reset()
            }}
          >
            <Icon n="refresh" />
            還原示範資料
          </a>
        </div>
        <div className="np-links np-sm np-out">
          <a
            href="#"
            onClick={(e) => {
              e.preventDefault()
              logout()
            }}
          >
            <Icon n="logout" />
            {t('logout')}
          </a>
        </div>
      </nav>
    </>
  )
}

/** 登入後的版面：頁首、漢堡選單、內容、頁尾、回到頂端 */
export function AppLayout({ children, wide, home }: { children: ReactNode; wide: boolean; home: string }) {
  const [open, setOpen] = useState(false)
  const loc = useLocation()
  const first = useRef(true)

  useEffect(() => {
    // 換頁：關掉選單、彈窗、抽屜，捲回頂端（與原型相同）
    setOpen(false)
    if (first.current) {
      first.current = false
      return
    }
    closeModal()
    closeDrawer()
    window.scrollTo(0, 0)
  }, [loc.pathname])

  useEffect(() => {
    if (open) {
      const sb = window.innerWidth - document.documentElement.clientWidth
      const z = parseFloat(document.documentElement.style.zoom) || 1
      document.documentElement.style.setProperty('--sbw', sb / z + 'px')
    }
    document.documentElement.classList.toggle('navopen', open)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <>
      <Header logged home={home} onMenu={() => setOpen((v) => !v)} menuOpen={open} />
      <NavPanel open={open} onClose={() => setOpen(false)} />
      <main id="main" className={wide ? 'wide' : ''}>
        {children}
      </main>
      <Footer />
      <StudentInfoPop />
      <button
        className="totop noprint"
        id="totop"
        aria-label="回到頂端"
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      >
        <Icon n="up" c="#d35014" style={{ width: '100%', height: '100%' }} />
      </button>
    </>
  )
}
