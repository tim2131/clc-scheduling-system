// 學生端：登入後只看得到自己的課表與分班結果，可以提出／撤回調整時段申請
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import {
  DAYS,
  hs,
  SLOT_CODES,
  STUDENT_TYPES,
  studentRequestSchema,
  type Me,
  type StudentHome,
  type StudentRequest,
} from '@sched/shared'
import { api } from '../../lib/api'
import { greet } from '../../lib/date'
import { Header } from '../../layout/Layout'
import { Footer } from '../../layout/Footer'
import { useSession, useSetUser } from '../../state/session'
import { run } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { NoticeList } from '../../ui/NoticeList'
import { closeModal, confirmBox, toast } from '../../ui/store'
import { openPasswordModal, openProfileModal } from '../account/AccountModals'
import { Options } from '../common'

const KEY = ['my']
const useHome = () => useQuery({ queryKey: KEY, queryFn: () => api.get<StudentHome>('/my'), staleTime: 30e3 })

const levelText = (lv: string) => (/^[A-H]$/.test(lv) ? `${lv} 級` : '分級中')
const slotText = (code: string) => (SLOT_CODES[code] ? `${code}・${SLOT_CODES[code]}` : code || '未填寫')
const STATUS_CHIP: Record<StudentRequest['status'], string> = { 待審核: 'amb', 已同意: '', 未同意: 'red' }

function Loading({ text = '載入中…' }: { text?: string }) {
  return (
    <div className="panel" style={{ textAlign: 'center', padding: 40 }} role="status">
      {text}
    </div>
  )
}

/** 一週課表：列＝整點、欄＝週一到週五（有週六的課才多一欄） */
function WeekTable({ courses }: { courses: StudentHome['courses'] }) {
  const days = courses.some((c) => c.day === 6) ? 6 : 5
  const hours = Array.from({ length: 10 }, (_, i) => 8 + i)
  const at = (day: number, h: number) => courses.find((c) => c.day === day && c.start === h)
  const covered = (day: number, h: number) => courses.some((c) => c.day === day && h > c.start && h < c.start + c.dur)
  return (
    <div className="scroll stu-week">
      <table className="stu-tt" aria-label="本季每週課表">
        <thead>
          <tr>
            <th>時段</th>
            {DAYS.slice(0, days).map((d) => (
              <th key={d}>{d}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {hours.map((h) => (
            <tr key={h} className={h === 12 ? 'lunch' : ''}>
              <th>{hs(h)}</th>
              {Array.from({ length: days }, (_, i) => i + 1).map((day) => {
                if (covered(day, h)) return null
                const c = at(day, h)
                if (!c) return <td key={day} />
                return (
                  <td key={day} rowSpan={c.dur} className={'has ' + (c.type === '選修' ? 'el' : '')}>
                    <b>{c.name}</b>
                    <span>{c.code}</span>
                    <small>
                      {c.roomName}・{c.teacher}
                    </small>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function RequestItem({ r, onCancel }: { r: StudentRequest; onCancel?: () => void }) {
  return (
    <div className={'stu-req ' + (r.status === '待審核' ? 'wait' : r.status === '已同意' ? 'ok' : 'no')}>
      <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        <span className={'chip ' + STATUS_CHIP[r.status]}>{r.status}</span>
        <b>
          {slotText(r.from)} → {slotText(r.want)}
        </b>
        <span className="small muted right">申請時間 {r.createdAt}</span>
      </div>
      <p className="small" style={{ margin: '8px 0 0' }}>
        原因：{r.reason}
      </p>
      {r.status !== '待審核' ? (
        <div className="stu-reply">
          <Icon n="notes" c="#28737d" />
          <div>
            <b>承辦回覆</b>（{r.decidedBy}・{r.decidedAt}）
            <br />
            {r.reply}
          </div>
        </div>
      ) : (
        <div className="row" style={{ marginTop: 10, justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <span className="small muted">承辦人員通常會在 2 個工作天內回覆，結果會顯示在這裡。</span>
          {onCancel && (
            <button className="btn sm ol" id="reqCancel" onClick={onCancel}>
              <Icon n="undo" /> 撤回申請
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function HomePage({ h }: { h: StudentHome }) {
  const qc = useQueryClient()
  const s = h.student
  const seen = useCallback(async () => {
    const d = await api.post<StudentHome>('/my/notices/read').catch(() => null)
    if (d) qc.setQueryData(KEY, d)
  }, [qc])
  const hours = h.courses.reduce((n, c) => n + c.dur, 0)
  const last = h.requests[0]
  return (
    <>
      <div className="ph">
        {s.zh}（{s.en}）同學，{greet()}
        <span className="sub">{h.term}</span>
      </div>
      <div className="kpi">
        <div>
          <span>分班級數</span>
          <b>{levelText(s.level)}</b>
          <small>依分級測驗與老師判定</small>
        </div>
        <div>
          <span>身分</span>
          <b style={{ fontSize: 26 }}>{STUDENT_TYPES[s.type].label}</b>
          <small>
            {s.nat}
            {s.special ? `・${s.special}` : ''}
          </small>
        </div>
        <div>
          <span>本季課程</span>
          <b>{h.courses.length}</b>
          <small>每週 {hours} 小時</small>
        </div>
        <div>
          <span>上課時段</span>
          <b style={{ fontSize: 22 }}>{s.code || '—'}</b>
          <small>{SLOT_CODES[s.code] ?? '尚未安排'}</small>
        </div>
      </div>
      {last && last.status !== '待審核' && (
        <div
          className={'note ' + (last.status === '已同意' ? 'ok' : 'red')}
          style={{ marginBottom: 18 }}
          id="reqResult"
        >
          <Icon n={last.status === '已同意' ? 'check' : 'info'} c={last.status === '已同意' ? '#28737d' : '#b83a2e'} />
          <div>
            <b>
              你的調整時段申請{last.status}：{slotText(last.want)}
            </b>
            <br />
            承辦回覆：{last.reply}
            <div style={{ marginTop: 8 }}>
              <Link className="btn sm ol" to="/my/requests">
                查看申請紀錄
              </Link>
            </div>
          </div>
        </div>
      )}
      {last && last.status === '待審核' && (
        <div className="note" style={{ marginBottom: 18 }} id="reqPending">
          <Icon n="clockFill" c="#28737d" />
          <div>
            <b>調整時段申請審核中：{slotText(last.want)}</b>
            <br />
            承辦人員回覆後，結果會顯示在這裡。
          </div>
        </div>
      )}
      <NoticeList list={h.notices} onSeen={seen} />
      <div className="panel">
        <h2>
          [本季課表] <span className="sub">每週固定上課時間</span>
        </h2>
        {h.courses.length ? (
          <>
            <WeekTable courses={h.courses} />
            <div className="stu-list">
              {h.courses.map((c) => (
                <div key={c.id} className="stu-card">
                  <div className="row" style={{ gap: 8 }}>
                    <span className={'chip ' + (c.type === '選修' ? 'gy' : '')}>{c.type}</span>
                    <b>{c.name}</b>
                    <span className="mono small">{c.code}</span>
                  </div>
                  <p>
                    <Icon n="clock" c="#4a5b66" /> {DAYS[c.day - 1]} {hs(c.start)}–{hs(c.start + c.dur)}（{c.dur} 小時）
                  </p>
                  <p>
                    <Icon n="room" c="#4a5b66" /> {c.roomName}
                  </p>
                  <p>
                    <Icon n="user" c="#4a5b66" /> {c.teacher} 老師
                  </p>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="note blue">
            <Icon n="info" c="#4a5b66" />
            <div>
              <b>本季課表尚未排定</b>
              <br />
              承辦人員完成排課後，你的課表會出現在這裡。
            </div>
          </div>
        )}
      </div>
      <div className="panel">
        <h2>[時段與需求]</h2>
        <div className="stu-pref">
          <div>
            <span className="small muted">報名時的偏好時段</span>
            <b>{slotText(s.code)}</b>
          </div>
          <div>
            <span className="small muted">已確認的時段需求</span>
            {s.forced ? (
              <b>
                <Icon n="flag" c="#d35014" /> 必排：{s.forced.slot}
                <small className="muted" style={{ display: 'block', fontWeight: 400 }}>
                  {s.forced.why}
                </small>
              </b>
            ) : (
              <b className="muted">無</b>
            )}
          </div>
        </div>
        <div className="row" style={{ marginTop: 14, justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <span className="small muted">時段不方便嗎？提出申請後由承辦人員審核，審核結果會通知你。</span>
          <Link className="btn pri" to="/my/requests" id="goReq">
            <Icon n="swap" /> 申請調整時段
          </Link>
        </div>
      </div>
    </>
  )
}

function RequestsPage({ h }: { h: StudentHome }) {
  const qc = useQueryClient()
  const s = h.student
  const pending = h.requests.find((r) => r.status === '待審核')
  const options = Object.keys(SLOT_CODES).filter((k) => k !== s.code)
  const [want, setWant] = useState('')
  const [reason, setReason] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (d: StudentHome) => qc.setQueryData(KEY, d)

  const submit = async () => {
    const v = studentRequestSchema.safeParse({ want, reason })
    if (!v.success) return setErr(v.error.issues[0]!.message)
    setErr('')
    setBusy(true)
    const r = await run(api.post<StudentHome>('/my/requests', v.data), setErr)
    setBusy(false)
    if (r) {
      set(r)
      setWant('')
      setReason('')
      toast('已送出調整時段申請，審核結果會顯示在這裡')
    }
  }
  const cancel = async (r: StudentRequest) => {
    const ok = await confirmBox({
      title: '撤回申請',
      msg: `確定要撤回「改到 ${slotText(r.want)}」的申請嗎？`,
      okText: '確認撤回',
    })
    if (!ok) return
    const d = await run(api.del<StudentHome>(`/my/requests/${r.id}`, {}))
    if (d) {
      set(d)
      toast('已撤回申請')
    }
  }

  return (
    <>
      <div className="panel">
        <h2>[申請調整時段]</h2>
        <div className="stu-pref" style={{ marginBottom: 18 }}>
          <div>
            <span className="small muted">目前的上課時段</span>
            <b>{slotText(s.code)}</b>
          </div>
          <div>
            <span className="small muted">本季課程</span>
            <b>{h.courses.map((c) => c.code).join('、') || '尚未排定'}</b>
          </div>
        </div>
        {pending ? (
          <div className="note" id="reqLocked">
            <Icon n="clockFill" c="#28737d" />
            <div>
              <b>你有一筆申請正在審核中</b>
              <br />
              同一時間只能有一筆待審核的申請。要改內容的話，請先在下方撤回原本的申請。
            </div>
          </div>
        ) : (
          <form
            className="stu-form"
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            <div className="fld">
              <label htmlFor="rqWant">想調整到的時段</label>
              <select className="in" id="rqWant" value={want} onChange={(e) => setWant(e.target.value)}>
                <option value="">請選擇時段</option>
                <Options items={options.map((k) => [k, slotText(k)] as [string, string])} />
              </select>
            </div>
            <div className="fld">
              <label htmlFor="rqWhy">原因</label>
              <textarea
                className="in"
                id="rqWhy"
                rows={4}
                maxLength={200}
                placeholder="例如：上午要打工、需要配合獎學金規定的上課時段…"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              <span className="small muted" style={{ textAlign: 'right' }}>
                {reason.trim().length} / 200
              </span>
            </div>
            {err && (
              <div className="note red" role="alert" style={{ margin: 0 }}>
                <Icon n="warn" c="#b83a2e" />
                <div>{err}</div>
              </div>
            )}
            <p className="small muted" style={{ margin: 0 }}>
              送出後由承辦人員依各時段的人數與教室安排審核；同意後如果該時段有同級的班，會直接幫你轉班，請以最新課表為準。
            </p>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn big pri" id="rqGo" type="submit" disabled={busy}>
                <Icon n="confirm" /> {busy ? '送出中…' : '送出申請'}
              </button>
            </div>
          </form>
        )}
      </div>
      <div className="panel">
        <h2>[申請紀錄]</h2>
        {h.requests.length ? (
          h.requests.map((r) => (
            <RequestItem key={r.id} r={r} onCancel={r.status === '待審核' ? () => cancel(r) : undefined} />
          ))
        ) : (
          <p className="muted">目前沒有申請紀錄。</p>
        )}
      </div>
    </>
  )
}

function StudentNav({ open, onClose, me }: { open: boolean; onClose: () => void; me: Me }) {
  const nav = useNavigate()
  const loc = useLocation()
  const setUser = useSetUser()
  const session = useSession()
  const qc = useQueryClient()
  const logout = async () => {
    onClose()
    await api.post('/auth/logout').catch(() => null)
    qc.removeQueries({ queryKey: KEY })
    setUser(null)
    nav('/login')
    toast('已安全登出')
  }
  const switchAdmin = async () => {
    onClose()
    const acc = session.data?.demoAccounts[0]
    if (!acc) return
    try {
      await api.post('/auth/logout')
      qc.removeQueries({ queryKey: KEY })
      const r = await api.post<{ user: Me }>('/auth/login', { username: acc.username, password: acc.password })
      setUser(r.user)
      nav('/students/requests')
      toast(`已切換為管理者：${acc.name} 老師`)
    } catch (e) {
      toast(e instanceof Error ? e.message : '切換失敗')
      setUser(null)
    }
  }
  const items: [string, Parameters<typeof Icon>[0]['n'], string][] = [
    ['/my', 'calendar', '我的課表與分班'],
    ['/my/requests', 'swap', '申請調整時段'],
  ]
  const link = (label: string, icon: Parameters<typeof Icon>[0]['n'], fn: () => void) => (
    <a
      href="#"
      onClick={(e) => {
        e.preventDefault()
        onClose()
        fn()
      }}
    >
      <Icon n={icon} />
      {label}
    </a>
  )
  return (
    <>
      <div className="navmask" id="navMask" hidden={!open} onClick={onClose} />
      <nav className="navpanel" id="navPanel" hidden={!open} aria-label="功能選單">
        <div className="np-user">
          <span className="av">{me.name[0]}</span>
          <div className="np-who">
            <b>{me.name} 同學</b>
            <small>學生・{me.username}</small>
          </div>
        </div>
        <div className="np-links">
          {items.map(([to, i, label]) => (
            <NavLink key={to} to={to} end className={loc.pathname === to ? 'on' : ''} onClick={onClose}>
              <Icon n={i} />
              {label}
            </NavLink>
          ))}
        </div>
        <div className="np-links np-sm">
          {link('個人設定', 'user', () => openProfileModal(me))}
          {link('變更密碼', 'lock', () => openPasswordModal(setUser))}
        </div>
        <div className="np-links np-sm np-demo">
          <span className="np-cap">示範用</span>
          {link('切換為管理者（林佩君）', 'swap', switchAdmin)}
        </div>
        <div className="np-links np-sm np-out">{link('登出', 'logout', logout)}</div>
      </nav>
    </>
  )
}

function StudentLayout({ me, children }: { me: Me; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const loc = useLocation()
  useEffect(() => {
    setOpen(false)
    closeModal()
    window.scrollTo(0, 0)
  }, [loc.pathname])
  useEffect(() => {
    document.documentElement.classList.toggle('navopen', open)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])
  return (
    <>
      <Header logged home="/my" onMenu={() => setOpen((v) => !v)} menuOpen={open} />
      <StudentNav open={open} onClose={() => setOpen(false)} me={me} />
      <main id="main" className="stu-main">
        {children}
      </main>
      <Footer />
    </>
  )
}

export default function StudentApp({ me }: { me: Me }) {
  const q = useHome()
  let body: ReactNode
  if (q.isError) body = <Loading text={q.error instanceof Error ? q.error.message : '資料載入失敗，請重新整理頁面'} />
  else if (!q.data) body = <Loading />
  else
    body = (
      <Routes>
        <Route path="/my" element={<HomePage h={q.data} />} />
        <Route path="/my/requests" element={<RequestsPage h={q.data} />} />
        <Route path="*" element={<Navigate to="/my" replace />} />
      </Routes>
    )
  return <StudentLayout me={me}>{body}</StudentLayout>
}
