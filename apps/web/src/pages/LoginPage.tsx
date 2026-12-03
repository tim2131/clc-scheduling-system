import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { loginSchema } from '@sched/shared'
import { api, ApiError } from '../lib/api'
import { useSession, useSetUser } from '../state/session'
import { Icon } from '../ui/Icon'
import { closeModal, openModal, toast } from '../ui/store'
import type { Me } from '@sched/shared'

// 首次登入改密碼時要用到剛輸入的密碼；只存在記憶體，重新整理就消失
let lastPw = ''
export const lastLoginPassword = () => lastPw

function ForgotForm({ initial }: { initial: string }) {
  const [u, setU] = useState(initial)
  return (
    <>
      <div className="mb">
        <p>請輸入帳號，系統將寄送重設連結至學校公務信箱（不另存個人 Email）。</p>
        <div className="fld">
          <label htmlFor="fgU">帳號</label>
          <input className="in" id="fgU" value={u} onChange={(e) => setU(e.target.value)} autoComplete="username" />
        </div>
      </div>
      <div className="mf">
        <button
          className="btn big ok"
          id="fg"
          onClick={async () => {
            try {
              const r = await api.post<{ message: string }>('/auth/forgot', { username: u })
              closeModal()
              toast(r.message)
            } catch (e) {
              toast(e instanceof Error ? e.message : '送出失敗')
            }
          }}
        >
          送出
        </button>
        <button className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回
        </button>
      </div>
    </>
  )
}

export function LoginPage() {
  const session = useSession()
  const setUser = useSetUser()
  const nav = useNavigate()
  const loc = useLocation()
  const demo = session.data?.demoAccounts ?? []
  const [u, setU] = useState(() => {
    try {
      return localStorage.getItem('rememberUser') ?? demo[0]?.username ?? ''
    } catch {
      return demo[0]?.username ?? ''
    }
  })
  const [p, setP] = useState('')
  const [remember, setRemember] = useState(true)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const login = async (username = u, password = p) => {
    const v = loginSchema.safeParse({ username, password })
    if (!v.success) return setErr(v.error.issues[0]!.message)
    setBusy(true)
    setErr('')
    try {
      const r = await api.post<{ user: Me }>('/auth/login', v.data)
      try {
        if (remember) localStorage.setItem('rememberUser', username)
        else localStorage.removeItem('rememberUser')
      } catch {
        /* 略過 */
      }
      lastPw = password
      setUser(r.user)
      if (!r.user.mustChangePassword) {
        const from = (loc.state as { from?: string } | null)?.from
        nav(from && from !== '/login' ? from : r.user.role === 'teacher' ? '/mine' : '/dashboard', { replace: true })
        setTimeout(() => toast(`歡迎回來，${r.user.name} 老師`), 200)
      }
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '登入失敗')
      if (e instanceof ApiError && e.code === 'NO_SANDBOX') session.refetch()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal" style={{ animation: 'none' }}>
      <header>排課系統登入</header>
      <form
        className="mb"
        onSubmit={(e) => {
          e.preventDefault()
          login()
        }}
      >
        <div className="fld" style={{ marginBottom: 16 }}>
          <label htmlFor="lgU">帳號</label>
          <input className="in" id="lgU" value={u} onChange={(e) => setU(e.target.value)} autoComplete="username" />
        </div>
        <div className="fld" style={{ marginBottom: 10 }}>
          <label htmlFor="lgP">密碼</label>
          <input
            className="in"
            id="lgP"
            type="password"
            value={p}
            onChange={(e) => setP(e.target.value)}
            autoComplete="current-password"
          />
        </div>
        {err && (
          <div className="note red" style={{ margin: '0 0 12px' }} role="alert">
            <Icon n="warn" c="#b83a2e" />
            <div>{err}</div>
          </div>
        )}
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 18 }}>
          <label className="cb">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> 記住帳號
          </label>
          <a
            href="#"
            id="forgot"
            onClick={(e) => {
              e.preventDefault()
              openModal({ title: '忘記密碼', cls: 'sm', raw: true, body: <ForgotForm initial={u} /> })
            }}
          >
            忘記密碼？
          </a>
        </div>
        <button className="btn big pri" style={{ width: '100%' }} id="lgBtn" type="submit" disabled={busy}>
          {busy ? '登入中…' : '登入'}
        </button>

        <div className="demoacc">
          <p className="small" style={{ margin: '18px 0 8px', fontWeight: 600 }}>
            作品集示範帳號（點一下直接登入）
          </p>
          {demo.map((a) => (
            <button
              type="button"
              key={a.username}
              className="btn sm ol"
              style={{ width: '100%', justifyContent: 'space-between', marginBottom: 8 }}
              disabled={busy}
              onClick={() => {
                setU(a.username)
                setP(a.password)
                login(a.username, a.password)
              }}
            >
              <span>
                {a.name}・{a.label}
              </span>
              <span className="mono small">
                {a.username} / {a.password}
              </span>
            </button>
          ))}
          <p className="small muted" style={{ margin: '10px 0 0' }}>
            每位訪客都有自己的示範資料，改什麼都不會影響別人；閒置 24 小時後自動清除。首次登入強制變更密碼；閒置 15
            分鐘自動鎖定。
          </p>
        </div>
      </form>
    </div>
  )
}
