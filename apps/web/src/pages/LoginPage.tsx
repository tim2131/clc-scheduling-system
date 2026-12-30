import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { loginSchema } from '@sched/shared'
import { api, ApiError } from '../lib/api'
import { run } from '../state/data'
import { canOpen, homeOf } from '../state/roles'
import { useSession, useSignIn } from '../state/session'
import { FormBody } from '../ui/FormBody'
import { Icon } from '../ui/Icon'
import { openModal, toast } from '../ui/store'
import { isEnglish } from '../i18n'
import { FieldError } from './common'

// 首次登入改密碼時要用到剛輸入的密碼；只存在記憶體，重新整理就消失
let lastPw = ''
export const lastLoginPassword = () => lastPw

/** 系統不存 Email、不寄信：送出申請，管理者重設後直接給臨時密碼 */
function ForgotForm({ initial }: { initial: string }) {
  const [u, setU] = useState(initial)
  const [err, setErr] = useState('')
  return (
    <FormBody
      saveText="送出申請"
      onSave={async () => {
        if (!u.trim()) {
          setErr('請輸入帳號')
          return false
        }
        const r = await run(api.post<{ message: string }>('/auth/forgot', { username: u }), setErr)
        if (!r) return false
        toast(r.message)
      }}
    >
      <p>輸入帳號後送出申請。管理者重設後會直接給你一組臨時密碼，登入後再改成自己的新密碼。</p>
      <div className="fld">
        <label htmlFor="fgU">帳號</label>
        <input
          className={'in' + (err ? ' bad' : '')}
          id="fgU"
          value={u}
          autoComplete="username"
          onChange={(e) => {
            setU(e.target.value)
            setErr('')
          }}
        />
        <FieldError msg={err} />
      </div>
    </FormBody>
  )
}

type RoleTab = 'admin' | 'teacher' | 'placer' | 'student'
/** [身分, 分頁名稱, 對應的示範帳號序號, 說明] */
const ROLE_TABS: [RoleTab, string, number, string][] = [
  ['admin', '管理者', 0, '排課老師：排課、管理師生與教室、審核學生的調整申請'],
  ['teacher', '老師', 1, '授課老師：查看自己的課表與課程、填寫開課志願與可授課級數'],
  ['placer', '分班老師', 2, '分班老師：依測驗成績判定、批次修改學生級數'],
  ['student', '學生', 4, '學生：查看自己的分班結果與課表、申請調整上課時段'],
]

/** 英文版頁籤用短名稱，四個才排得進同一行；完整說明在頁籤下方那行 */
const TAB_EN: Partial<Record<RoleTab, string>> = { admin: 'Admin', placer: 'Placement' }

export function LoginPage() {
  const session = useSession()
  const signIn = useSignIn()
  const nav = useNavigate()
  const loc = useLocation()
  const demo = session.data?.demoAccounts ?? []
  // 依身分分頁登入（管理者／老師／分班老師／學生），每個分頁都已帶入示範帳號，按「登入」即可
  const [tab, setTab] = useState<RoleTab>('admin')
  const acc = (t: RoleTab) => demo[ROLE_TABS.find((x) => x[0] === t)![2]]
  const [u, setU] = useState<string>(() => acc('admin')?.username ?? '')
  const [p, setP] = useState<string>(() => acc('admin')?.password ?? '')
  const pick = (t: RoleTab) => {
    setTab(t)
    setU(acc(t)?.username ?? '')
    setP(acc(t)?.password ?? '')
    setErr('')
  }
  const [remember, setRemember] = useState(true)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const login = async (username = u, password = p) => {
    const v = loginSchema.safeParse({ username, password })
    if (!v.success) return setErr(v.error.issues[0]!.message)
    setBusy(true)
    setErr('')
    try {
      // 改密碼的畫面要用，先記著（失敗也無妨，下次登入會蓋掉）
      lastPw = password
      const me = await signIn(username, password)
      try {
        if (remember) localStorage.setItem('rememberUser', username)
        else localStorage.removeItem('rememberUser')
      } catch {
        /* 略過 */
      }
      if (!me.mustChangePassword) {
        const from = (loc.state as { from?: string } | null)?.from
        const student = me.roles.includes('student')
        // 原本要去的頁面，這個身分進得去才帶過去
        const back = from && !student && canOpen(me, from.split('/')[1] ?? '') ? from : ''
        nav(student ? '/my' : back || homeOf(me), { replace: true })
        setTimeout(() => toast(`歡迎回來，${me.name} ${student ? '同學' : '老師'}`), 200)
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
        <div className="tabs login-tabs" role="tablist" aria-label="登入身分">
          {ROLE_TABS.map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              id={'lgTab-' + k}
              aria-selected={tab === k}
              className={tab === k ? 'on' : ''}
              onClick={() => pick(k)}
            >
              {(isEnglish() && TAB_EN[k]) || label}
            </button>
          ))}
        </div>
        <p className="small muted" style={{ margin: '-6px 0 14px' }}>
          {ROLE_TABS.find((x) => x[0] === tab)![3]}
        </p>
        <div className="fld" style={{ marginBottom: 16 }}>
          <label htmlFor="lgU">{tab === 'student' ? '學號' : '帳號'}</label>
          <input className="in" id="lgU" value={u} onChange={(e) => setU(e.target.value)} autoComplete="username" />
        </div>
        <div className="fld" style={{ marginBottom: 10 }}>
          <label htmlFor="lgP">密碼</label>
          <input
            className="in"
            id="lgP"
            type="password"
            value={p}
            placeholder={
              demo.some((a) => a.username === u && !a.password) ? '這個帳號改過密碼，請輸入新的密碼' : undefined
            }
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
              // 學生的帳號密碼由教務單位發給，不走這個申請
              if (tab === 'student')
                return openModal({
                  title: '忘記密碼',
                  cls: 'sm',
                  body: <p>學生的密碼由教務單位發給，請帶學生證到教務單位辦理重設。</p>,
                })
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
                const t = ROLE_TABS.find((x) => demo[x[2]]?.username === a.username)
                if (t) setTab(t[0])
                setU(a.username)
                setP(a.password)
                if (a.password) login(a.username, a.password)
                else document.getElementById('lgP')?.focus()
              }}
            >
              <span>
                {a.name}・{a.label}
              </span>
              <span className="mono small">
                {a.username} / {a.password || '密碼已改過'}
              </span>
            </button>
          ))}
          <p className="small muted" style={{ margin: '10px 0 0' }}>
            學生帳號是學號，密碼由教務單位發給學生。每位訪客都有自己的示範資料，改什麼都不會影響別人；閒置 24
            小時後自動清除。首次登入強制變更密碼；閒置 15 分鐘自動鎖定。
          </p>
        </div>
      </form>
    </div>
  )
}
