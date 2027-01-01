import { useEffect, useRef, useState, type MouseEvent as RMouse, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { conflictLabel, ROLES, timeLabel, type Me } from '@sched/shared'
import { api, ApiError } from '../lib/api'
import { slash } from '../lib/date'
import { setLang, useLang } from '../i18n'
import type { IconName } from '../lib/icons'
import { makeRoom } from '../lib/makeRoom'
import { useData, type Data } from '../state/data'
import { useLogout, useSession, useSetUser, useSignIn } from '../state/session'
import { homeOf, NAVMAP, navGroups } from '../state/roles'
import { setViewTerm } from '../state/view'
import { Icon } from '../ui/Icon'
import { closeDrawer, closeModal, confirmBox, toast } from '../ui/store'
import { openCourseView } from '../pages/calendar/CourseView'
import { openIgnored } from '../pages/issues'
import { openGradeEdit } from '../pages/students/levels'
import { openStudentEdit } from '../pages/students/StudentEdit'
import { openTeacherEdit } from '../pages/teachers/TeacherEdit'
import { openPasswordModal, openProfileModal } from '../pages/account/AccountModals'
import { StudentInfoPop, typeLabel } from '../pages/common'
import { Footer } from './Footer'
import { LABEL } from './labels'
import { Logo } from './Logo'
import { forgetTerm, ProgramBar, RollNotice } from './ProgramBar'
import { found } from '../lib/search'

const roleText = (me: Pick<Me, 'roles'>) => me.roles.map((r) => ROLES[r]).join('、')

/** 系統通知：依身分整理出需要處理的事 */
function notices(d: Data): { title: string; sub: string; to?: string }[] {
  const out: { title: string; sub: string; to?: string }[] = []
  if (d.can('admin')) {
    if (d.pwRequests.length)
      out.push({
        title: `${d.pwRequests.length} 個帳號申請重設密碼`,
        sub: d.pwRequests.join('、'),
        to: '/settings/acct',
      })
    const reqs = d.requests.filter((r) => r.status === '待審核')
    if (reqs.length)
      out.push({
        title: `${reqs.length} 筆學生換時段申請待審核`,
        sub: reqs.map((r) => r.zh).join('、'),
        to: '/students/requests',
      })
    const none = d.teachers.filter((x) => x.active && !x.wishes)
    if (d.wishState === '尚未設定')
      out.push({
        title: `${d.wishFor.id}的開課志願還沒開始收集`,
        sub: '請到教師管理「志願序收集」設定期間',
        to: '/teachers/wish',
      })
    else if (none.length)
      out.push({
        title: `${none.length} 位老師開課意願無回應`,
        sub: none.map((x) => x.name).join('、'),
        to: '/teachers/wish',
      })
    const cf = d.openConflicts
    if (cf.length)
      out.push({
        title: `偵測到衝堂 ${cf.length} 筆`,
        sub: cf.slice(0, 3).map(conflictLabel).join('；'),
        to: '/calendar',
      })
  }
  if (d.can('admin', 'placer') && d.program !== 'tour' && !d.locked) {
    const n = d.students.filter((s) => s.active && s.level === '—').length
    if (n)
      out.push({
        title: `${n} 位學生等待判定級數`,
        sub: d.can('placer') ? '請到「學生級數」處理' : '由分班小組判定，也可以在學生管理處理',
        to: d.can('placer') ? '/placement' : '/students?wait=1',
      })
  }
  if (d.can('teacher')) {
    const me = d.tById(d.me.teacherId ?? '')
    if (me)
      out.push({
        title: me.wishes ? '開課志願已送出' : d.collecting ? '請填寫開課志願' : '開課志願',
        sub: d.collecting
          ? `${slash(d.settings.wishEnd)} 截止${me.wishes ? '前都可以修改' : ''}`
          : d.wishState === '已截止'
            ? '志願收集已截止，如需修改請聯絡排課老師'
            : '志願收集還沒開始，開始後會通知你填寫',
        to: '/mywish',
      })
    const cf = d.conflicts.filter((x) => [x.a.teacher, x.b.teacher].includes(d.me.teacherId ?? '-'))
    if (cf.length && !d.can('admin'))
      out.push({
        title: '您的課程有衝堂，排課老師處理中',
        sub: cf.map(conflictLabel).join('；'),
        to: '/mycourses',
      })
    // 排課老師發來的提醒和通知：最新的排最前面，看過就不再列出
    const unread = d.notices.filter((n) => !n.read)
    out.unshift(...unread.slice(0, 3).map((n) => ({ title: n.title, sub: n.body, to: '/mine' })))
    if (unread.length > 3) out.splice(3, 0, { title: `還有 ${unread.length - 3} 則未讀通知`, sub: '', to: '/mine' })
  }
  return out
}

const act = (fn: () => void) => (e: RMouse) => {
  e.preventDefault()
  fn()
}

function LangSwitch({ className }: { className: string }) {
  const lang = useLang()
  return (
    <div className={className} role="group" aria-label="介面語言">
      {(['zh', 'en'] as const).map((l) => (
        <button
          key={l}
          type="button"
          className={lang === l ? 'on' : ''}
          aria-pressed={lang === l}
          onClick={() => {
            if (l === lang) return
            setLang(l).then(() => toast(l === 'en' ? 'Interface switched to English' : '已切換為中文介面'))
          }}
        >
          {l === 'zh' ? '中文' : 'EN'}
        </button>
      ))}
    </div>
  )
}

function Notifications({ list, onPick }: { list: ReturnType<typeof notices>; onPick: () => void }) {
  const d = useData()
  const nav = useNavigate()
  return (
    <>
      {list.map((x, i) => (
        <a
          key={i}
          className="nt"
          href={x.to}
          onClick={act(() => {
            onPick()
            if (x.to) nav(x.to)
          })}
        >
          <b>{x.title}</b>
          <small>{x.sub}</small>
        </a>
      ))}
      {!list.length && (
        <div className="nt">
          <small>目前沒有需要處理的事</small>
        </div>
      )}
      {d.can('admin') && (
        <button
          type="button"
          className="ntign"
          onClick={() => {
            onPick()
            openIgnored()
          }}
        >
          <Icon n="bell" /> 已忽略的提醒（{d.ignored.length}）
        </button>
      )}
    </>
  )
}

/** 帳號選單：個人設定、改密碼、示範身分切換、登出（桌機在右上角，手機在漢堡選單） */
function useAccountActions() {
  const nav = useNavigate()
  const setUser = useSetUser()
  const signIn = useSignIn()
  const signOut = useLogout()
  const session = useSession()
  const me = session.data?.user ?? null
  const demo = session.data?.demoAccounts ?? []
  // 作品集示範：一鍵換成另一個示範帳號
  const switchTo = async (username: string) => {
    const acc = demo.find((a) => a.username === username)
    if (!acc) return
    if (!acc.password) return toast('這個示範帳號改過密碼，請登出後用新的密碼登入')
    try {
      const u = await signIn(acc.username, acc.password)
      nav(u.roles.includes('student') ? '/my' : homeOf(u))
      toast(`已切換為${acc.label}：${acc.name}`)
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) toast('這個示範帳號改過密碼，請登出後用新的密碼登入')
      else toast(e instanceof Error ? e.message : '切換失敗')
    }
  }
  return {
    switches: demo.filter((a) => a.username !== me?.username && !a.label.startsWith('首次')),
    switchTo,
    profile: () => me && openProfileModal(me, setUser),
    password: () => openPasswordModal(setUser),
    async reset() {
      const ok = await confirmBox({
        title: '還原示範資料',
        msg: '這個示範環境只有你看得到。還原後會回到初始資料，你做的修改都會清除，並需要重新登入。',
        okText: '確認還原',
        kind: 'danger',
      })
      if (!ok) return
      try {
        await api.post('/sandbox/reset')
      } catch (e) {
        return toast(e instanceof Error ? e.message : '還原失敗')
      }
      setViewTerm('')
      forgetTerm()
      setUser(null)
      nav('/login')
      toast('已還原示範資料')
    },
    async logout() {
      await signOut()
      nav('/login')
      toast('已安全登出')
    },
  }
}
const ROLE_ICON: Record<string, IconName> = { 管理者: 'gauge', 老師: 'teacherBoard', 分班老師: 'award', 學生: 'grad' }

/** 個人設定、改密碼、示範身分切換、登出（桌機下拉選單、手機選單共用） */
function AccountLinks({ onPick, part }: { onPick: () => void; part: 'self' | 'demo' | 'out' }) {
  const a = useAccountActions()
  const item = (icon: IconName, label: ReactNode, fn: () => void, key?: string, cls?: string) => (
    <a
      key={key}
      href="#"
      className={cls}
      onClick={act(() => {
        onPick()
        fn()
      })}
    >
      <Icon n={icon} />
      <span>{label}</span>
    </a>
  )
  if (part === 'self')
    return (
      <>
        {item('user', LABEL.profile, a.profile)}
        {item('lock', '變更密碼', a.password)}
      </>
    )
  if (part === 'out') return item('logout', LABEL.logout, a.logout, undefined, 'out')
  return (
    <>
      {a.switches.map((x) =>
        item(ROLE_ICON[x.label] ?? 'swap', `切換為${x.label}（${x.name}）`, () => a.switchTo(x.username), x.username),
      )}
      {item('refresh', '還原示範資料', a.reset)}
    </>
  )
}

/** 頁首右側的下拉選單：點旁邊、按 Esc、換頁都會關閉 */
function useDropdown<K extends string>() {
  const [dd, setDd] = useState<K | ''>('')
  const box = useRef<HTMLDivElement>(null)
  const loc = useLocation()
  useEffect(() => setDd(''), [loc.pathname])
  useEffect(() => {
    if (!dd) return
    const off = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setDd('')
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setDd('')
    document.addEventListener('mousedown', off)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('mousedown', off)
      document.removeEventListener('keydown', key)
    }
  }, [dd])
  return { dd, setDd, box }
}

function MeMenu({
  name,
  role,
  open,
  onToggle,
  onClose,
}: {
  name: string
  role: string
  open: boolean
  onToggle: () => void
  onClose: () => void
}) {
  return (
    <div className="hdwrap">
      <button type="button" className="me" aria-label="帳號選單" aria-expanded={open} onClick={onToggle}>
        <span className="av">{name[0]}</span>
        <span className="who">
          <b>{name}</b>
          <small>{role}</small>
        </span>
        <Icon n="chev" />
      </button>
      <div className={'dd' + (open ? ' on' : '')}>
        <AccountLinks part="self" onPick={onClose} />
        <div className="ddsep">示範用</div>
        <AccountLinks part="demo" onPick={onClose} />
        <AccountLinks part="out" onPick={onClose} />
      </div>
    </div>
  )
}

/** 學生端頁首右側：中英切換與帳號 */
export function StudentTools({ me }: { me: Me }) {
  const { dd, setDd, box } = useDropdown<'me'>()
  return (
    <div className="hdtools" ref={box}>
      <LangSwitch className="lang" />
      <MeMenu
        name={me.name + ' 同學'}
        role={`學生・${me.username}`}
        open={dd === 'me'}
        onToggle={() => setDd(dd ? '' : 'me')}
        onClose={() => setDd('')}
      />
    </div>
  )
}

/** 桌機頁首右側：搜尋、中英切換、通知、帳號 */
function HeaderTools() {
  const d = useData()
  const { dd, setDd, box } = useDropdown<'find' | 'bell' | 'me'>()
  const list = notices(d)
  return (
    <div className="hdtools" ref={box}>
      <HeaderSearch open={dd === 'find'} onOpen={() => setDd('find')} onClose={() => setDd('')} />
      <LangSwitch className="lang" />
      <div className="hdwrap">
        <button
          type="button"
          className="tbtn"
          aria-label={`${LABEL.notif}（${list.length}）`}
          aria-expanded={dd === 'bell'}
          onClick={() => setDd(dd === 'bell' ? '' : 'bell')}
        >
          <Icon n="bell" />
          {list.length > 0 && <span className="dot">{list.length}</span>}
        </button>
        <div className={'dd ddbell' + (dd === 'bell' ? ' on' : '')}>
          <h5>{LABEL.notif}</h5>
          <Notifications list={list} onPick={() => setDd('')} />
        </div>
      </div>
      <MeMenu
        name={d.me.name + ' 老師'}
        role={roleText(d.me)}
        open={dd === 'me'}
        onToggle={() => setDd(dd === 'me' ? '' : 'me')}
        onClose={() => setDd('')}
      />
    </div>
  )
}

export function Header({
  logged,
  home,
  onMenu,
  menuOpen,
  tools,
  dot,
}: {
  logged: boolean
  home: string
  onMenu?: () => void
  menuOpen?: boolean
  tools?: ReactNode
  /** 有未處理的通知：漢堡選單上顯示小圓點 */
  dot?: boolean
}) {
  return (
    <header className="top">
      <Link className="logo" to={home} aria-label="智慧排課與分班系統 首頁">
        <Logo />
      </Link>
      <span className="sp" />
      {tools}
      {logged && (
        <button className="hamb" id="menuBtn" aria-label="功能選單" aria-expanded={menuOpen} onClick={onMenu}>
          <i />
          <i />
          <i />
          {dot && <span className="hdot" aria-hidden="true" />}
        </button>
      )}
    </header>
  )
}

/** 桌機頁首的搜尋：平常是放大鏡，點了才展開；點旁邊、按 × 或 Esc 收起 */
function HeaderSearch({ open, onOpen, onClose }: { open: boolean; onOpen: () => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const byKey = useRef(false)
  useEffect(() => {
    // 用 × 或 Esc 收起時，焦點回到放大鏡
    if (!open && byKey.current) btn.current?.focus()
    byKey.current = false
    if (!open) return
    const off = (e: MouseEvent) => !box.current?.contains(e.target as Node) && onClose()
    document.addEventListener('mousedown', off)
    return () => document.removeEventListener('mousedown', off)
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => {
    byKey.current = true
    onClose()
  }
  return (
    <div className="gsearch" ref={box}>
      {open ? (
        <GlobalSearch id="gqH" cls="gsf" onPick={onClose} onClose={close} />
      ) : (
        <button
          type="button"
          ref={btn}
          className="tbtn"
          id="gsBtn"
          aria-label={LABEL.search}
          title={LABEL.search}
          aria-expanded={false}
          onClick={onOpen}
        >
          <Icon n="search" />
        </button>
      )}
    </div>
  )
}

function GlobalSearch({
  onPick,
  id,
  cls,
  onClose,
}: {
  onPick: () => void
  id: string
  cls: string
  /** 可以收起的搜尋框（桌機頁首）：打開時游標直接在裡面 */
  onClose?: () => void
}) {
  const d = useData()
  const [v, setV] = useState('')
  const [open, setOpen] = useState(false)
  const nav = useNavigate()
  const q = v.trim()
  const admin = d.can('admin')
  const mine = (id: string) => id === d.me.teacherId
  const res: { to: string; icon: IconName; label: string; sub: string; open?: () => void }[] = q
    ? [
        ...d.list
          .filter(
            (c) =>
              (admin || (d.can('teacher') && mine(c.teacher))) && found(q, c.name, c.code, c.room, c.name + c.code),
          )
          .slice(0, 5)
          .map((c) => ({
            to: admin ? '/courses' : '/mycourses',
            icon: 'book' as const,
            label: `${c.name} ${c.code}`,
            sub: timeLabel(c),
            open: () => openCourseView(c.id),
          })),
        ...(admin ? d.teachers : [])
          .filter((x) => found(q, x.name, x.id))
          .slice(0, 4)
          .map((x) => ({
            to: '/teachers',
            icon: 'teacherBoard' as const,
            label: x.name + ' 老師',
            sub: x.type,
            open: () => openTeacherEdit(x.id),
          })),
        ...(admin ? d.rooms : [])
          .filter((x) => found(q, x.name))
          .slice(0, 3)
          .map((x) => ({ to: '/rooms', icon: 'school' as const, label: x.name, sub: '容納 ' + x.cap + ' 人' })),
        ...(d.can('admin', 'placer') ? d.students : [])
          .filter((x) => found(q, x.zh, x.en, x.id))
          .slice(0, 5)
          .map((x) => ({
            to: admin ? '/students' : '/placement',
            icon: 'grad' as const,
            label: `${x.zh} / ${x.en}`,
            sub: typeLabel(x),
            open: () => (admin ? openStudentEdit(x.id) : openGradeEdit(x.id)),
          })),
      ]
    : []
  return (
    <div className={cls}>
      <Icon n="search" />
      <input
        id={id}
        placeholder={LABEL.search}
        autoComplete="off"
        value={v}
        autoFocus={!!onClose}
        aria-label={LABEL.search}
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || !onClose) return
          e.stopPropagation()
          onClose()
        }}
        onChange={(e) => {
          setV(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      {onClose && (
        <button type="button" className="gsx" aria-label="關閉搜尋" onClick={onClose}>
          ×
        </button>
      )}
      <div className={'gres' + (open && q ? ' on' : '')}>
        {res.length ? (
          res.map((r, i) => (
            <a
              key={i}
              href={r.to}
              onMouseDown={(e) => e.preventDefault()}
              onClick={act(() => {
                onPick()
                setV('')
                nav(r.to)
                if (r.open) setTimeout(r.open, 60)
              })}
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

function NavLinks({ me, onPick, span }: { me: Pick<Me, 'roles'>; onPick?: () => void; span?: boolean }) {
  const seg = useLocation().pathname.split('/')[1] ?? ''
  const cur = NAVMAP[seg] ?? seg
  const groups = navGroups(me)
  return (
    <>
      {groups.map((g) => (
        <div key={g.role} className="navgrp">
          {groups.length > 1 && <span className="navcap">{ROLES[g.role]}</span>}
          {g.items.map(([k, i]) => (
            <NavLink
              key={k}
              to={'/' + k}
              className={cur === k ? 'on' : ''}
              aria-current={cur === k ? 'page' : undefined}
              onClick={onPick}
            >
              <Icon n={i} />
              {span ? <span>{LABEL[k]}</span> : LABEL[k]}
            </NavLink>
          ))}
        </div>
      ))}
    </>
  )
}

/** 平板、手機的漢堡選單（教職員端、學生端共用外框） */
export function MenuPanel({
  open,
  onClose,
  name,
  role,
  children,
}: {
  open: boolean
  onClose: () => void
  name: string
  role: string
  children: ReactNode
}) {
  return (
    <>
      <div className="navmask" id="navMask" hidden={!open} onClick={onClose} />
      <nav className="navpanel" id="navPanel" hidden={!open} aria-label="功能選單">
        <div className="np-user">
          <span className="av">{name[0]}</span>
          <div className="np-who">
            <b>{name}</b>
            <small>{role}</small>
          </div>
          <LangSwitch className="lang2" />
        </div>
        {children}
        <div className="np-links np-sm">
          <AccountLinks part="self" onPick={onClose} />
        </div>
        <div className="np-links np-sm np-demo">
          <span className="np-cap">示範用</span>
          <AccountLinks part="demo" onPick={onClose} />
        </div>
        <div className="np-links np-sm np-out">
          <AccountLinks part="out" onPick={onClose} />
        </div>
      </nav>
    </>
  )
}

function NavPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const d = useData()
  const list = notices(d)
  return (
    <MenuPanel open={open} onClose={onClose} name={d.me.name + ' 老師'} role={roleText(d.me)}>
      <GlobalSearch id="gq" cls="np-search" onPick={onClose} />
      <div className="np-links">
        <NavLinks me={d.me} onPick={onClose} />
      </div>
      <details className="np-sec">
        <summary>
          <Icon n="bell" />
          {LABEL.notif}
          <span className="cnt">{list.length}</span>
        </summary>
        <Notifications list={list} onPick={onClose} />
      </details>
    </MenuPanel>
  )
}

/** 桌機左側選單：可收合，下次進來維持上次的狀態 */
const SIDE_KEY = 'sched-side'
const readSide = () => {
  try {
    return localStorage.getItem(SIDE_KEY) !== '0'
  } catch {
    return true
  }
}
export function Side({ children }: { children: ReactNode }) {
  const [on, setOn] = useState(readSide)
  const set = (v: boolean) => {
    setOn(v)
    try {
      localStorage.setItem(SIDE_KEY, v ? '1' : '0')
    } catch {
      /* 無痕模式不能存，這次有效就好 */
    }
    // 收合動畫結束後，行事曆等版面依新的寬度重算
    setTimeout(() => window.dispatchEvent(new Event('resize')), 260)
  }
  return (
    <>
      <nav className={'side' + (on ? '' : ' off')} id="side" aria-label="功能選單">
        <div className="sidehd">
          <span>功能選單</span>
          <button
            type="button"
            className="sidetg"
            aria-label="收合功能選單"
            title="收合選單，讓內容使用全寬"
            onClick={() => set(false)}
          >
            <Icon n="chev" />
          </button>
        </div>
        {children}
      </nav>
      <button
        type="button"
        className="sideopen noprint"
        aria-label="展開功能選單"
        hidden={on}
        onClick={() => set(true)}
      >
        <Icon n="chev" />
        <span>選單</span>
      </button>
    </>
  )
}

function SideNav() {
  const d = useData()
  return (
    <Side>
      <NavLinks me={d.me} span />
    </Side>
  )
}

/** 開關漢堡選單：鎖住背景捲動、按 Esc 關閉，並補上捲軸寬度讓版面不跳動 */
export function useMenu() {
  const [open, setOpen] = useState(false)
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
  return [open, setOpen] as const
}

/** 登入後的版面：頁首、漢堡選單、內容、頁尾、回到頂端 */
export function AppLayout({
  children,
  wide,
  home,
  page,
}: {
  children: ReactNode
  wide: boolean
  home: string
  page: string
}) {
  const d = useData()
  const [open, setOpen] = useMenu()
  const [top, setTop] = useState(false)
  useEffect(() => makeRoom('.totop'), []) // 不壓到頁尾的字和按鈕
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
  }, [loc.pathname, setOpen])

  // 捲動一段後才出現「回到頂端」
  useEffect(() => {
    const on = () => setTop(window.scrollY > 300)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])

  return (
    <>
      <Header
        logged
        home={home}
        onMenu={() => setOpen((v) => !v)}
        menuOpen={open}
        dot={notices(d).length > 0}
        tools={<HeaderTools />}
      />
      <NavPanel open={open} onClose={() => setOpen(false)} />
      <div className="shell">
        <SideNav />
        <main id="main" className={wide ? 'wide' : ''}>
          <ProgramBar page={page} />
          {children}
        </main>
      </div>
      <Footer />
      <RollNotice />
      <StudentInfoPop />
      <button
        type="button"
        className={'totop noprint' + (top ? ' on' : '')}
        id="totop"
        aria-label="回到頂端"
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      >
        <Icon n="up" c="#d35014" style={{ width: '100%', height: '100%' }} />
      </button>
    </>
  )
}
