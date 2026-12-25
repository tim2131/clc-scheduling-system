import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  accountCreateSchema,
  PROGRAMS,
  ROLE_DESC,
  ROLES,
  SLOT_CODES,
  STAFF_ROLES,
  STUDENT_SORTS,
  STUDENT_TYPES,
  type Account,
  type LogEntry,
  type Settings,
  type StaffRole,
  type Term,
} from '@sched/shared'
import { api } from '../../lib/api'
import { slash } from '../../lib/date'
import { downloadCsv } from '../../lib/export'
import { run, useData, usePatch } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { FormBody } from '../../ui/FormBody'
import { closeModal, confirmBox, openModal, toast } from '../../ui/store'
import { Tabs } from '../../ui/Tabs'
import { FieldError, Options, usePager } from '../common'
import { SubjectsTab } from './SubjectsTab'

const TABS = [
  ['acct', '帳號與權限'],
  [
    'subj',
    <span key="subj" data-en="Course names">
      課程名稱
    </span>,
  ],
  ['terms', '季別行事曆'],
  ['rule', '排課規則'],
  ['sec', '密碼與安全'],
  ['log', '系統日誌'],
  ['bak', '備份'],
] as const
type Tab = (typeof TABS)[number][0]

const useAccounts = () =>
  useQuery({
    queryKey: ['accounts'],
    queryFn: () => api.get<{ accounts: Account[] }>('/accounts').then((r) => r.accounts),
  })

const STAFF_COLOR: Record<StaffRole, string> = { admin: 'rl0', teacher: 'rl1', placer: 'rl2' }

/** 臨時密碼只在建立成功時顯示一次 */
function TempPassword({ username, temp }: { username: string; temp: string }) {
  return (
    <>
      <div className="mb">
        <div className="note blue">
          <Icon n="check" c="#28737d" />
          <div>
            帳號 <b>{username}</b> 已建立。請將臨時密碼交給本人，首次登入會被要求變更密碼。
            <br />
            <span className="small muted">臨時密碼只會顯示這一次。</span>
          </div>
        </div>
        <p className="temppw">{temp}</p>
      </div>
      <div className="mf">
        <button
          type="button"
          className="btn big pri"
          onClick={() => navigator.clipboard?.writeText(temp).then(() => toast('已複製臨時密碼'))}
        >
          <Icon n="copy" /> 複製密碼
        </button>
        <button type="button" className="btn big grey" onClick={closeModal}>
          關閉
        </button>
      </div>
    </>
  )
}

/** 建立／編輯帳號：同一個人可以同時有多種身分，權限會合併 */
function AccountForm({ a }: { a?: Account }) {
  const d = useData()
  const qc = useQueryClient()
  const self = a?.username === d.me.username
  const [v, setV] = useState({
    username: a?.username ?? '',
    name: a?.name ?? '',
    roles: a?.roles ?? (['teacher'] as StaffRole[]),
    teacherId: a?.teacherId ?? '',
    status: (a?.status === '停用' ? '停用' : '啟用') as '啟用' | '停用',
  })
  const [err, setErr] = useState<Record<string, string>>({})
  const [temp, setTemp] = useState('')
  if (temp) return <TempPassword username={v.username} temp={temp} />
  const isTeacher = v.roles.includes('teacher')
  const done = (r: { accounts: Account[] }) => qc.setQueryData(['accounts'], r.accounts)
  const save = async () => {
    const teacherId = isTeacher ? v.teacherId || null : null
    const r0 = accountCreateSchema.safeParse({ ...v, teacherId })
    const e: Record<string, string> = {}
    if (!r0.success) for (const i of r0.error.issues) e[String(i.path[0])] ??= i.message
    if (isTeacher && !teacherId) e.teacherId = '請選擇對應的教師資料'
    if (Object.keys(e).length) return setErr(e)
    const names = v.roles.map((r) => ROLES[r]).join('、')
    if (a) {
      const body = { name: v.name, roles: v.roles, teacherId, status: v.status }
      const r = await run(api.patch<{ accounts: Account[] }>('/accounts/' + a.id, body))
      if (!r) return
      done(r)
      closeModal()
      toast(`已更新帳號：${v.name}（${names}）`)
    } else {
      const r = await run(api.post<{ accounts: Account[]; tempPassword: string }>('/accounts', r0.data), (m) =>
        setErr({ username: m }),
      )
      if (!r) return
      done(r)
      setTemp(r.tempPassword)
    }
  }
  return (
    <>
      <div className="mb">
        <div className="grid2">
          <div className="fld">
            <label htmlFor="acN">姓名：</label>
            <input
              className={'in' + (err.name ? ' bad' : '')}
              id="acN"
              value={v.name}
              maxLength={16}
              onChange={(e) => setV({ ...v, name: e.target.value })}
            />
            <FieldError msg={err.name} />
          </div>
          <div className="fld">
            <label htmlFor="acU">帳號：</label>
            <input
              className={'in' + (err.username ? ' bad' : '')}
              id="acU"
              value={v.username}
              maxLength={32}
              readOnly={!!a}
              placeholder="小寫英文、數字與 . _ -"
              autoComplete="off"
              onChange={(e) => setV({ ...v, username: e.target.value.toLowerCase() })}
            />
            <FieldError msg={err.username} />
          </div>
        </div>
        <fieldset className="plain" style={{ marginTop: 18 }}>
          <legend className="lab">身分（可複選）：</legend>
          <div className="rolep">
            {STAFF_ROLES.map((r) => (
              <label key={r}>
                <input
                  type="checkbox"
                  checked={v.roles.includes(r)}
                  disabled={self && r === 'admin'}
                  onChange={(e) =>
                    setV({ ...v, roles: STAFF_ROLES.filter((x) => (x === r ? e.target.checked : v.roles.includes(x))) })
                  }
                />
                <span>
                  <b>{ROLES[r]}</b>
                  <small>{ROLE_DESC[r]}</small>
                </span>
              </label>
            ))}
          </div>
          <FieldError msg={err.roles} />
        </fieldset>
        {(isTeacher || a) && (
          <div className="grid2" style={{ marginTop: 18 }}>
            {isTeacher && (
              <div className="fld">
                <label htmlFor="acT">對應教師資料：</label>
                <select
                  className={'in' + (err.teacherId ? ' bad' : '')}
                  id="acT"
                  value={v.teacherId}
                  onChange={(e) => setV({ ...v, teacherId: e.target.value })}
                >
                  <Options
                    placeholder="請選擇"
                    items={d.teachers.map((t) => [t.id, `${t.name}（${t.id}）`] as const)}
                  />
                </select>
                <FieldError msg={err.teacherId} />
              </div>
            )}
            {a && (
              <div className="fld">
                <label htmlFor="acS">狀態：</label>
                <select
                  className="in"
                  id="acS"
                  value={v.status}
                  disabled={self}
                  onChange={(e) => setV({ ...v, status: e.target.value as '啟用' | '停用' })}
                >
                  <Options items={['啟用', '停用']} />
                </select>
              </div>
            )}
          </div>
        )}
        <p className="small muted" style={{ marginTop: 14 }}>
          {!a
            ? '建立後以臨時密碼登入，首次登入強制變更密碼。'
            : self
              ? '不能移除自己的管理者身分，也不能停用自己。'
              : '變更身分或停用後，這個帳號目前的登入會立即失效。'}
        </p>
      </div>
      <div className="mf">
        <button type="button" className="btn big pri" id="acGo" onClick={save}>
          <Icon n="save" /> {a ? '儲存' : '建立'}
        </button>
        <button type="button" className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回取消
        </button>
      </div>
    </>
  )
}

/** 功能 → 管理者、老師、分班老師 */
const PERMS = [
  ['排課、建立／編輯／刪除課程', 1, 0, 0],
  ['查看自己的課表與課程（含學生名單）', 1, 1, 0],
  ['填寫開課志願與可授課級數', 1, 1, 0],
  ['志願序收集、設定截止日', 1, 0, 0],
  ['判定、批次修改學生級數', 1, 0, 1],
  ['建立帳號與指定身分', 1, 0, 0],
  ['維護課程名稱、匯入開課總表', 1, 0, 0],
  ['系統設定、系統日誌', 1, 0, 0],
  ['報表匯出匯入', 1, 0, 0],
] as const

function AccountsTab() {
  const q = useAccounts()
  const qc = useQueryClient()
  const accounts = q.data ?? []
  return (
    <>
      <div className="row" style={{ marginBottom: 14 }}>
        <button
          className="btn sm lime"
          id="aAdd"
          onClick={() => openModal({ title: '建立帳號', cls: 'mid', raw: true, body: <AccountForm /> })}
        >
          <Icon n="userPlus" /> 建立帳號
        </button>
      </div>
      <div className="scroll">
        <table className="tbl z">
          <thead>
            <tr>
              <th>姓名</th>
              <th>帳號</th>
              <th>身分</th>
              <th>狀態</th>
              <th>最後登入</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {q.isLoading && (
              <tr>
                <td colSpan={6}>載入中…</td>
              </tr>
            )}
            {accounts.map((a) => (
              <tr key={a.id}>
                <td>
                  <b>{a.name}</b>
                </td>
                <td>{a.username}</td>
                <td>
                  <div className="row" style={{ gap: 6 }}>
                    {a.roles.map((r) => (
                      <span key={r} className={'chip ' + STAFF_COLOR[r]}>
                        {ROLES[r]}
                      </span>
                    ))}
                  </div>
                </td>
                <td>
                  <span
                    data-en={a.status === '啟用' ? 'Active' : undefined}
                    className={'pill ' + (a.status === '啟用' ? 'p-ok' : a.status === '停用' ? 'p-draft' : 'p-amb')}
                    style={{ fontSize: 12.5 }}
                  >
                    {a.status}
                  </span>
                </td>
                <td>{a.lastLoginAt ?? '—'}</td>
                <td>
                  <div className="ops">
                    <button
                      className="btn xs"
                      style={{ background: 'var(--teal)', color: '#fff' }}
                      onClick={() =>
                        openModal({ title: '編輯帳號 - ' + a.name, cls: 'mid', raw: true, body: <AccountForm a={a} /> })
                      }
                    >
                      <Icon n="pencil" /> 編輯
                    </button>
                    <button
                      className="btn xs"
                      style={{ background: '#9e9e9e', color: '#fff' }}
                      onClick={async () => {
                        const ok = await confirmBox({
                          title: '重設密碼',
                          okText: '寄送重設連結',
                          msg: `將寄送密碼重設連結給 ${a.username}，並解除登入失敗鎖定。`,
                        })
                        if (!ok) return
                        const r = await run(
                          api.post<{ accounts: Account[]; message: string }>(`/accounts/${a.id}/reset-password`),
                        )
                        if (!r) return
                        qc.setQueryData(['accounts'], r.accounts)
                        toast(r.message)
                      }}
                    >
                      <Icon n="lock" /> 重設密碼
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3 style={{ marginTop: 32 }}>三種身分的權限</h3>
      <div className="scroll">
        <table className="tbl c permt">
          <thead>
            <tr>
              <th style={{ textAlign: 'left' }}>功能</th>
              {STAFF_ROLES.map((r) => (
                <th key={r}>{ROLES[r]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PERMS.map(([f, ...on]) => (
              <tr key={f}>
                <td style={{ textAlign: 'left' }}>{f}</td>
                {on.map((x, i) => (
                  <td key={i}>
                    {x ? (
                      <>
                        <Icon n="check" c="#28737d" />
                        <span className="vh">可以</span>
                      </>
                    ) : (
                      <span className="muted">
                        <span aria-hidden="true">—</span>
                        <span className="vh">不可以</span>
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small muted">
        同一位老師可以同時是老師和分班老師，權限會合併。學生用學號登入學生端，只看得到自己的課表與申請。
      </p>
    </>
  )
}

const RULES = [
  ['regradeGap', '回流生空 2 季以上建議重新分級測驗'],
  ['autoAssign', '續讀生確定續讀時自動分配下一季'],
] as const

function TermForm({ t }: { t: Term }) {
  const patch = usePatch()
  const [v, setV] = useState({ start: t.start, end: t.end, weeks: t.weeks })
  const [err, setErr] = useState('')
  const set = (p: Partial<typeof v>) => {
    setV({ ...v, ...p })
    setErr('')
  }
  const save = async () => {
    const e = !v.start
      ? '請填開課日'
      : !v.end
        ? '請填結束日'
        : v.end <= v.start
          ? '結束日要晚於開課日'
          : !(Number.isInteger(v.weeks) && v.weeks > 0 && v.weeks <= 20)
            ? '週數要在 1–20 之間'
            : ''
    setErr(e)
    if (e) return false
    const r = await run(api.patch<{ terms: Term[] }>('/terms', { terms: [{ id: t.id, ...v }] }))
    if (!r) return false
    patch.terms(r.terms)
    toast(`已儲存${t.id}的日期`)
  }
  const bad = err ? ' bad' : ''
  return (
    <FormBody onSave={save}>
      <div className="fld">
        <label htmlFor="tfStart">開課日：</label>
        <input
          className={'in' + bad}
          type="date"
          id="tfStart"
          value={v.start}
          onChange={(e) => set({ start: e.target.value })}
        />
      </div>
      <div className="fld" style={{ marginTop: 14 }}>
        <label htmlFor="tfEnd">結束日：</label>
        <input
          className={'in' + bad}
          type="date"
          id="tfEnd"
          value={v.end}
          onChange={(e) => set({ end: e.target.value })}
        />
      </div>
      <div className="fld" style={{ marginTop: 14 }}>
        <label htmlFor="tfWeeks">週數：</label>
        <input
          className={'in' + bad}
          type="number"
          id="tfWeeks"
          min={1}
          max={20}
          value={v.weeks || ''}
          onChange={(e) => set({ weeks: Number(e.target.value) })}
        />
        <FieldError msg={err} />
      </div>
    </FormBody>
  )
}

/** 季別行事曆：日期有調整時在這裡改，行事曆、重複課程、衝堂檢查都會跟著更新 */
function TermsTab() {
  const d = useData()
  // 過去的季別只留紀錄，不開放修改
  const rows = d.terms.filter((t) => t.program !== 'reg' || t.start >= d.base.start)
  return (
    <>
      <p className="muted" style={{ margin: '0 0 14px' }}>
        日期有調整時按「編輯」修改，行事曆、重複課程與衝堂檢查都會跟著更新。
      </p>
      <div className="scroll">
        <table className="tbl z nw">
          <thead>
            <tr>
              <th>季別</th>
              <th>類別</th>
              <th>開課日</th>
              <th>結束日</th>
              <th>週數</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id}>
                <td>
                  <b>{t.id}</b>
                  {t.id === d.base.id && (
                    <span className="pill p-ok" style={{ fontSize: 12, marginLeft: 6 }}>
                      本季
                    </span>
                  )}
                </td>
                <td>{PROGRAMS[t.program].label}</td>
                <td>{slash(t.start)}</td>
                <td>{slash(t.end)}</td>
                <td>{t.weeks} 週</td>
                <td>
                  <button
                    type="button"
                    className="btn xs vw"
                    onClick={() =>
                      openModal({ title: `編輯${t.id}日期`, cls: 'sm', raw: true, body: <TermForm t={t} /> })
                    }
                  >
                    <Icon n="pencil" /> 編輯
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

function RuleTab() {
  const d = useData()
  const patch = usePatch()
  const [sort, setSort] = useState(d.settings.sort)
  const [rules, setRules] = useState(() => ({ regradeGap: d.settings.regradeGap, autoAssign: d.settings.autoAssign }))
  return (
    <div className="grid2">
      <div className="box">
        <h3>學生列表排序規則</h3>
        <p className="small muted">影響排課畫布右側「學生列表」與智慧分班名單的預設順序，由學校自行設定。</p>
        <div className="cbs" style={{ margin: '12px 0' }} role="radiogroup" aria-label="學生列表排序規則">
          {Object.entries(STUDENT_SORTS).map(([k, v]) => (
            <label key={k} className="cb" style={{ fontSize: 16 }}>
              <input
                type="radio"
                name="srt"
                value={k}
                checked={sort === k}
                onChange={() => setSort(k as Settings['sort'])}
              />{' '}
              {v}
              {k === 'enroll' ? '（預設）' : ''}
            </label>
          ))}
        </div>
        <button
          className="btn sm pri"
          id="srtSave"
          style={{ marginTop: 8 }}
          onClick={async () => {
            const r = await run(api.patch<{ settings: Settings }>('/settings', { sort }))
            if (r) {
              patch.settings(r.settings)
              toast(`學生排序規則已改為「${STUDENT_SORTS[sort]}」`)
            }
          }}
        >
          <Icon n="save" /> 儲存排序規則
        </button>
      </div>
      <div className="box">
        <h3>學生類型顏色標示</h3>
        {(
          [
            ['new', '本季第一次報名'],
            ['cont', '上一季有就讀、本季續讀'],
            ['ret', '曾就讀、中間空 1 季以上（卡片顯示空幾季）'],
          ] as const
        ).map(([k, desc]) => (
          <div key={k} className="row" style={{ margin: '12px 0', flexWrap: 'nowrap' }}>
            <span className="sw" style={{ background: STUDENT_TYPES[k].color, width: 26, height: 26, flex: 'none' }} />
            <div>
              <b>{STUDENT_TYPES[k].label}</b>
              <br />
              <span className="small muted">{desc}</span>
            </div>
          </div>
        ))}
        <p className="small muted">老師卡片不使用顏色區分</p>
      </div>
      <div className="box">
        <h3>升級規則</h3>
        <p>
          一季升一級；代碼數字代表時段（
          {Object.entries(SLOT_CODES).map(([k, l], i) => (
            <span key={k}>
              {i > 0 && '、'}
              <span className="nw">
                {k}＝{l.slice(3)}
              </span>
            </span>
          ))}
          ）；A1/A2/A3 同程度不同時段，升級保留時段（<span className="nw">A1 → B1</span>）；同時段多班以{' '}
          <span className="nw">A1-1</span>、<span className="nw">A1-2</span> 區分。
        </p>
        <div className="cbs">
          {RULES.map(([k, label]) => (
            <label key={k} className="cb">
              <input
                type="checkbox"
                checked={rules[k]}
                onChange={(e) => setRules({ ...rules, [k]: e.target.checked })}
              />
              {label}
            </label>
          ))}
        </div>
        <button
          type="button"
          className="btn sm pri"
          style={{ marginTop: 14 }}
          onClick={async () => {
            const r = await run(api.patch<{ settings: Settings }>('/settings', rules))
            if (!r) return
            patch.settings(r.settings)
            toast('升級規則已儲存')
          }}
        >
          <Icon n="save" /> 儲存升級規則
        </button>
      </div>
      <div className="box">
        <h3>編號時段</h3>
        <p className="small muted">和班別代碼的數字相同，例如時段 1 的 A 級班就是 A1。</p>
        <table className="tbl z">
          <tbody>
            {Object.entries(SLOT_CODES).map(([k, v]) => (
              <tr key={k}>
                <td>
                  <span className="chip">
                    <Icon n="clock" /> 時段 {k}
                  </span>
                </td>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function SecurityTab() {
  const d = useData()
  const patch = usePatch()
  const items = [
    '首次登入強制變更密碼',
    '密碼至少 12 碼，含英數與符號',
    '密碼以 bcrypt 雜湊儲存',
    '提供忘記密碼／密碼重置（不透露帳號是否存在）',
    '登入憑證存在 HttpOnly、SameSite Cookie，前端程式讀不到',
    '所有寫入請求都需 CSRF 驗證並檢查來源網域',
  ]
  return (
    <div className="grid2">
      <div className="box">
        <h3>密碼政策</h3>
        <ul className="cbs" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {items.map((x) => (
            <li
              key={x}
              className="row"
              style={{ gap: 8, margin: '6px 0', flexWrap: 'nowrap', alignItems: 'flex-start' }}
            >
              <Icon n="check" c="#28737d" /> <span>{x}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="box">
        <h3>登入安全</h3>
        <button
          className="btn sm ol"
          style={{ minWidth: 0, marginBottom: 12 }}
          id="lockDemo"
          onClick={() => window.dispatchEvent(new Event('sched:lock'))}
        >
          <Icon n="lock" /> 預覽閒置鎖定畫面
        </button>
        <div className="fld">
          <label htmlFor="idleM">閒置自動鎖定：</label>
          <select
            className="in"
            id="idleM"
            value={d.settings.idleMinutes}
            onChange={async (e) => {
              const r = await run(
                api.patch<{ settings: Settings }>('/settings', { idleMinutes: Number(e.target.value) }),
              )
              if (r) {
                patch.settings(r.settings)
                toast(`閒置 ${r.settings.idleMinutes} 分鐘後自動鎖定`)
              }
            }}
          >
            <Options items={['10', '15', '30'].map((m) => [m, m + ' 分鐘'] as const)} />
          </select>
        </div>
        <div className="fld" style={{ marginTop: 12 }}>
          <label>連續登入失敗鎖定：</label>
          <div className="val">5 次錯誤後鎖定 15 分鐘（系統固定，並另有 IP 流量限制）</div>
        </div>
      </div>
      <div className="box" style={{ gridColumn: '1/-1' }}>
        <h3>資安與個資</h3>
        <p>
          <Icon n="shield" c="#28737d" /> 依 OWASP Top 10 設計：參數化查詢防 SQL Injection、React 自動跳脫與 CSP 防
          XSS、Helmet 安全標頭、輸入驗證、權限檢查。
        </p>
        <p>
          <Icon n="shield" c="#28737d" /> 個資最小化：不保存教師
          Email、電話及學生護照／居留證號碼；系統日誌只記錄遮罩後的 IP。
        </p>
      </div>
    </div>
  )
}

function LogTab() {
  const q = useQuery({
    queryKey: ['logs'],
    queryFn: () => api.get<{ logs: LogEntry[] }>('/logs?limit=500').then((r) => r.logs),
    refetchOnMount: 'always',
  })
  const logs = q.data ?? []
  const [kw, setKw] = useState('')
  const l = kw ? logs.filter((x) => (x.user + x.action + x.detail).includes(kw)) : logs
  const p = usePager(l, 20, kw)
  return (
    <>
      <p className="small muted" style={{ margin: '0 0 10px' }}>
        記錄管理者與教師的登入、新增、修改、刪除及排課異動（含操作者、時間、操作項目、IP
        位址）；你在這個示範環境的操作都會即時寫入。
      </p>
      <div className="row" style={{ marginBottom: 12 }}>
        <div style={{ position: 'relative', width: 260 }}>
          <Icon n="search" c="#999" style={{ position: 'absolute', left: 10, top: 11 }} />
          <input
            className="in"
            style={{ paddingLeft: 34 }}
            placeholder="搜尋操作者、項目或內容"
            value={kw}
            onChange={(e) => setKw(e.target.value)}
            aria-label="搜尋日誌"
          />
        </div>
        <button
          className="btn sm ol right"
          style={{ minWidth: 0 }}
          onClick={() =>
            downloadCsv(
              '系統日誌',
              ['時間', '操作者', '操作項目', '內容', 'IP 位址'],
              l.map((x) => [x.at, x.user, x.action, x.detail, x.ip]),
            )
          }
        >
          <Icon n="export" /> 匯出 CSV
        </button>
        <button className="btn sm ol" style={{ minWidth: 0 }} onClick={() => q.refetch()}>
          <Icon n="refresh" /> 重新整理
        </button>
      </div>
      <div className="scroll">
        <table className="tbl z">
          <thead>
            <tr>
              <th>時間</th>
              <th>操作者</th>
              <th>操作項目</th>
              <th>內容</th>
              <th>IP 位址</th>
            </tr>
          </thead>
          <tbody>
            {q.isLoading && (
              <tr>
                <td colSpan={5}>載入中…</td>
              </tr>
            )}
            {p.items.map((x) => (
              <tr key={x.id}>
                <td className="nw">{x.at}</td>
                <td>{x.user}</td>
                <td>{x.action}</td>
                <td>{x.detail}</td>
                <td className="nw">{x.ip}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {p.bar}
    </>
  )
}

function BackupTab() {
  // 只顯示排程設定，不顯示假的「最近一次備份成功」：示範環境沒有實際執行備份
  return (
    <div className="grid2">
      <div className="box">
        <h3>
          <Icon n="db" c="#28737d" /> 每日增量備份
        </h3>
        <p>
          排程：每日 02:00 <span className="pill">正式環境啟用</span>
        </p>
      </div>
      <div className="box">
        <h3>
          <Icon n="db" c="#28737d" /> 每週全備份
        </h3>
        <p>
          排程：每週日 02:00 <span className="pill">正式環境啟用</span>
        </p>
      </div>
      <p className="small muted" style={{ gridColumn: '1/-1' }}>
        正式部署時，備份由資料庫主機排程執行（例如
        mysqldump／雲端資料庫自動備份）。示範環境不執行備份：每位訪客的資料是獨立沙盒，閒置 24 小時後自動清除。
      </p>
    </div>
  )
}

export default function SettingsPage() {
  const nav = useNavigate()
  const { tab = 'acct' } = useParams()
  const t: Tab = (TABS.find((x) => x[0] === tab)?.[0] ?? (tab === 'sort' ? 'rule' : 'acct')) as Tab
  return (
    <div className="panel">
      <h2>[系統設定]</h2>
      <Tabs label="系統設定" value={t} onPick={(k) => nav('/settings/' + k)} items={TABS} />
      {t === 'acct' && <AccountsTab />}
      {t === 'subj' && <SubjectsTab />}
      {t === 'terms' && <TermsTab />}
      {t === 'rule' && <RuleTab />}
      {t === 'sec' && <SecurityTab />}
      {t === 'log' && <LogTab />}
      {t === 'bak' && <BackupTab />}
    </div>
  )
}
