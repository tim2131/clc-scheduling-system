import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  accountCreateSchema,
  ROLES,
  SLOT_CODES,
  STUDENT_SORTS,
  STUDENT_TYPES,
  type Account,
  type LogEntry,
  type Role,
  type Settings,
} from '@sched/shared'
import { api } from '../../lib/api'
import { downloadCsv } from '../../lib/export'
import { run, useData, usePatch } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { closeModal, confirmBox, openModal, toast } from '../../ui/store'
import { FieldError, Options, usePager } from '../common'

const TABS = [
  ['acct', '帳號與權限'],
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

function CreateAccount() {
  const d = useData()
  const qc = useQueryClient()
  const [v, setV] = useState({ username: '', name: '', role: 'teacher' as Role, teacherId: d.teachers[0]?.id ?? null })
  const [err, setErr] = useState<Record<string, string>>({})
  const [temp, setTemp] = useState<string | null>(null)
  if (temp)
    return (
      <>
        <div className="mb">
          <div className="note blue">
            <Icon n="check" c="#28737d" />
            <div>
              帳號 <b>{v.username}</b> 已建立。請將臨時密碼交給本人，首次登入會被要求變更密碼。
              <br />
              <span className="small muted">臨時密碼只會顯示這一次。</span>
            </div>
          </div>
          <p
            style={{ fontSize: 20, fontFamily: 'ui-monospace,monospace', textAlign: 'center', margin: '18px 0' }}
            className="nolang"
          >
            {temp}
          </p>
        </div>
        <div className="mf">
          <button
            className="btn big pri"
            onClick={() => {
              navigator.clipboard?.writeText(temp).then(() => toast('已複製臨時密碼'))
            }}
          >
            <Icon n="copy" /> 複製密碼
          </button>
          <button className="btn big grey" onClick={closeModal}>
            關閉
          </button>
        </div>
      </>
    )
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
              placeholder="小寫英文、數字與 . _ -"
              autoComplete="off"
              onChange={(e) => setV({ ...v, username: e.target.value.toLowerCase() })}
            />
            <FieldError msg={err.username} />
          </div>
          <div className="fld">
            <label htmlFor="acR">角色：</label>
            <select
              className="in"
              id="acR"
              value={v.role}
              onChange={(e) => setV({ ...v, role: e.target.value as Role })}
            >
              <option value="teacher">老師</option>
              <option value="admin">管理者</option>
            </select>
          </div>
          {v.role === 'teacher' && (
            <div className="fld">
              <label htmlFor="acT">對應教師資料：</label>
              <select
                className="in"
                id="acT"
                value={v.teacherId ?? ''}
                onChange={(e) => setV({ ...v, teacherId: e.target.value })}
              >
                <Options items={d.teachers.map((t) => [t.id, t.name + '（' + t.id + '）'] as const)} />
              </select>
            </div>
          )}
        </div>
        <p className="small muted">建立後以臨時密碼登入，首次登入強制變更密碼。</p>
      </div>
      <div className="mf">
        <button
          className="btn big ok"
          onClick={async () => {
            const r0 = accountCreateSchema.safeParse({ ...v, teacherId: v.role === 'teacher' ? v.teacherId : null })
            if (!r0.success) {
              const e: Record<string, string> = {}
              for (const i of r0.error.issues) e[String(i.path[0])] ??= i.message
              return setErr(e)
            }
            const r = await run(api.post<{ accounts: Account[]; tempPassword: string }>('/accounts', r0.data), (m) =>
              setErr({ username: m }),
            )
            if (!r) return
            qc.setQueryData(['accounts'], r.accounts)
            setTemp(r.tempPassword)
          }}
        >
          <Icon n="save" /> 建立
        </button>
        <button className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回取消
        </button>
      </div>
    </>
  )
}

function EditAccount({ a }: { a: Account }) {
  const qc = useQueryClient()
  const d = useData()
  const [role, setRole] = useState(a.role)
  const [status, setStatus] = useState<'啟用' | '停用'>(a.status === '停用' ? '停用' : '啟用')
  const self = a.username === d.me.username
  return (
    <>
      <div className="mb">
        <div className="grid2">
          <div className="fld">
            <label>帳號：</label>
            <input className="in" value={a.username} readOnly />
          </div>
          <div className="fld">
            <label>姓名：</label>
            <input className="in" value={a.name} readOnly />
          </div>
          <div className="fld">
            <label htmlFor="eaR">角色：</label>
            <select
              className="in"
              id="eaR"
              value={role}
              disabled={self}
              onChange={(e) => setRole(e.target.value as Role)}
            >
              <option value="admin">{ROLES.admin}</option>
              <option value="teacher">{ROLES.teacher}</option>
            </select>
          </div>
          <div className="fld">
            <label htmlFor="eaS">狀態：</label>
            <select
              className="in"
              id="eaS"
              value={status}
              disabled={self}
              onChange={(e) => setStatus(e.target.value as '啟用' | '停用')}
            >
              <Options items={['啟用', '停用']} />
            </select>
          </div>
        </div>
        <p className="small muted">
          {self ? '不能修改自己的角色與狀態。' : '變更角色或停用後，這個帳號目前的登入會立即失效。'}
        </p>
      </div>
      <div className="mf">
        <button
          className="btn big ok"
          disabled={self}
          onClick={async () => {
            const r = await run(api.patch<{ accounts: Account[] }>('/accounts/' + a.id, { role, status }))
            if (!r) return
            qc.setQueryData(['accounts'], r.accounts)
            closeModal()
            toast('已更新帳號 ' + a.username)
          }}
        >
          <Icon n="save" /> 儲存
        </button>
        <button className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回取消
        </button>
      </div>
    </>
  )
}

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
          onClick={() => openModal({ title: '建立帳號', raw: true, body: <CreateAccount /> })}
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
              <th>角色</th>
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
                <td>{ROLES[a.role]}</td>
                <td>
                  <span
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
                        openModal({ title: '編輯帳號 - ' + a.name, cls: 'sm', raw: true, body: <EditAccount a={a} /> })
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
      <h3 style={{ marginTop: 26 }}>角色權限</h3>
      <div className="scroll">
        <table className="tbl c">
          <thead>
            <tr>
              <th style={{ textAlign: 'left' }}>功能</th>
              <th>管理者</th>
              <th>老師</th>
            </tr>
          </thead>
          <tbody>
            {(
              [
                ['全域排課、建立／刪除課程', 1, 0],
                ['查看自己的課表', 1, 1],
                ['批次修改學生最終判定級數', 1, 1],
                ['填寫／更新個人開課志願與偏好時段', 1, 1],
                ['帳號建立與角色權限分配', 1, 0],
                ['系統設定、系統日誌檢視', 1, 0],
                ['報表匯出匯入', 1, 0],
              ] as const
            ).map(([f, a, t]) => (
              <tr key={f}>
                <td style={{ textAlign: 'left' }}>{f}</td>
                <td>{a ? <Icon n="check" c="#28737d" /> : '—'}</td>
                <td>{t ? <Icon n="check" c="#28737d" /> : '—'}</td>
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
              toast('學生排序規則已改為「' + STUDENT_SORTS[sort] + '」')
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
          <div key={k} className="row" style={{ margin: '12px 0' }}>
            <span className="sw" style={{ background: STUDENT_TYPES[k].color, width: 26, height: 26 }} />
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
          一季升一級；代碼數字代表時段（1＝08–10、2＝10–12、3＝13–15、4＝15–17）；A1/A2/A3
          同程度不同時段，升級保留時段（A1 → B1）；同時段多班以 A1-1、A1-2 區分。
        </p>
        <ul className="small" style={{ paddingLeft: 18 }}>
          <li>回流生空 2 季以上建議重新分級測驗</li>
          <li>續讀生確定續讀時自動分配下一季</li>
        </ul>
      </div>
      <div className="box">
        <h3>編號時段代碼</h3>
        <table className="tbl z">
          <tbody>
            {Object.entries(SLOT_CODES).map(([k, v]) => (
              <tr key={k}>
                <td>
                  <span className="chip">
                    <Icon n="clock" />
                    {k}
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
            <li key={x} className="row" style={{ gap: 8, margin: '6px 0' }}>
              <Icon n="check" c="#28737d" /> {x}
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
  const today = new Date()
  const ymd = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const sunday = new Date(today)
  sunday.setDate(today.getDate() - today.getDay())
  return (
    <div className="grid2">
      <div className="box">
        <h3>
          <Icon n="db" c="#28737d" /> 每日增量備份
        </h3>
        <p>
          每日 02:00・最近一次：{ymd(today)} 02:00 <span className="pill p-ok">成功</span>
        </p>
      </div>
      <div className="box">
        <h3>
          <Icon n="db" c="#28737d" /> 每週全備份
        </h3>
        <p>
          每週日 02:00・最近一次：{ymd(sunday)} 02:00 <span className="pill p-ok">成功</span>
        </p>
      </div>
      <p className="small muted" style={{ gridColumn: '1/-1' }}>
        正式部署時，備份由資料庫主機排程執行（例如 mysqldump／雲端資料庫自動備份）；示範環境顯示的是排程設定。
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
      <div className="tabs" role="tablist">
        {TABS.map(([k, l]) => (
          <button
            key={k}
            role="tab"
            aria-selected={t === k}
            className={t === k ? 'on' : ''}
            onClick={() => nav('/settings/' + k)}
          >
            {l}
          </button>
        ))}
      </div>
      {t === 'acct' && <AccountsTab />}
      {t === 'rule' && <RuleTab />}
      {t === 'sec' && <SecurityTab />}
      {t === 'log' && <LogTab />}
      {t === 'bak' && <BackupTab />}
    </div>
  )
}
