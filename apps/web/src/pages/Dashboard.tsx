import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { conflictLabel, loanConflicts, loanTime, offShort, STUDENT_TYPES, type StudentType } from '@sched/shared'
import { api } from '../lib/api'
import { fmtDate, greet } from '../lib/date'
import type { IconName } from '../lib/icons'
import { run, useData } from '../state/data'
import { Icon } from '../ui/Icon'
import { toast } from '../ui/store'
import { Codes } from './common'
import { openConflicts } from './issues'
import { openYearAdd } from './settings/TermsTab'

const TYPES: StudentType[] = ['new', 'cont', 'ret']

function Todo({
  cls = '',
  icon,
  color,
  title,
  children,
  actions,
}: {
  cls?: string
  icon: IconName
  color: string
  title: ReactNode
  children: ReactNode
  actions: ReactNode
}) {
  return (
    <div className={'note ' + cls} style={{ marginBottom: 12 }}>
      <Icon n={icon} c={color} />
      <div>
        <b>{title}</b>
        <div>{children}</div>
        <div className="row" style={{ marginTop: 8 }}>
          {actions}
        </div>
      </div>
    </div>
  )
}

/** 待處理事項：只列需要管理者動手的項目，處理完就不再顯示 */
function Todos() {
  const d = useData()
  if (d.locked) return <p className="muted nodo">{d.term}已結束，沒有待處理事項。</p>
  const list: ReactNode[] = []
  if (d.pwRequests.length)
    list.push(
      <Todo
        key="pw"
        icon="lock"
        color="#28737d"
        title={`${d.pwRequests.length} 個帳號申請重設密碼`}
        actions={
          <Link className="btn sm pri" to="/settings/acct">
            前往帳號與權限
          </Link>
        }
      >
        {d.pwRequests.join('、')}
      </Todo>,
    )
  const none = d.teachers.filter((x) => x.active && !x.wishes)
  if (d.wishState === '尚未設定')
    list.push(
      <Todo
        key="period"
        cls="amb"
        icon="calendar"
        color="#a8650f"
        title={`${d.wishFor.id}的志願收集期間還沒設定`}
        actions={
          <Link className="btn sm ol" to="/teachers/wish">
            前往志願序收集
          </Link>
        }
      >
        設定後，老師才能填寫開課志願。
      </Todo>,
    )
  else if (none.length && d.collecting)
    list.push(
      <Todo
        key="wish"
        icon="excl"
        color="#28737d"
        title={`${none.length} 位老師開課意願「無回應」`}
        actions={
          <>
            <button
              type="button"
              className="btn sm pri"
              id="remind"
              onClick={async () => {
                const r = await run(api.post<{ count: number }>('/teachers/remind', { ids: none.map((x) => x.id) }))
                if (r) toast(`已發送系統通知給 ${r.count} 位老師，登入後會在通知鈴鐺看到`)
              }}
            >
              <Icon n="bell" /> 一鍵提醒填寫
            </button>
            <Link className="btn sm ol" to="/teachers/wish">
              前往教師管理
            </Link>
          </>
        }
      >
        {none.map((x) => x.name).join('、')}
      </Todo>,
    )
  const reqs = d.requests.filter((r) => r.status === '待審核')
  if (reqs.length)
    list.push(
      <Todo
        key="req"
        cls="amb"
        icon="swap"
        color="#a8650f"
        title={`${reqs.length} 筆學生調整時段申請待審核`}
        actions={
          <Link className="btn sm ol" to="/students/requests">
            前往審核
          </Link>
        }
      >
        {reqs
          .slice(0, 3)
          .map((r) => `${r.zh}（${r.en}）→ 時段 ${r.want}`)
          .join('、')}
      </Todo>,
    )
  const cf = d.openConflicts
  if (cf.length)
    list.push(
      <Todo
        key="cf"
        cls="red"
        icon="warn"
        color="#b83a2e"
        title={`衝堂 ${cf.length} 筆`}
        actions={
          <button
            type="button"
            className="btn sm red"
            onClick={() => openConflicts('衝堂處理', '逐筆調整課程，或把確認過沒問題的項目設為忽略。')}
          >
            處理衝堂
          </button>
        }
      >
        {cf.slice(0, 4).map((x) => (
          <div key={x.a.id + x.b.id + x.kind}>
            <Codes>{conflictLabel(x)}</Codes>
          </div>
        ))}
        {cf.length > 4 && <div>…等 {cf.length} 筆</div>}
      </Todo>,
    )
  const lent = loanConflicts(d, d.today)
  if (lent.length)
    list.push(
      <Todo
        key="loan"
        cls="red"
        icon="school"
        color="#b83a2e"
        title={`教室借用和課程衝突 ${lent.length} 筆`}
        actions={
          <Link className="btn sm red" to="/rooms">
            前往教室管理
          </Link>
        }
      >
        {lent.slice(0, 4).map(({ loan, c }) => (
          <div
            key={loan.id}
          >{`${offShort(loan)} ${loanTime(loan)}・${loan.room} 借給${loan.who}，和 ${c.code} 衝突`}</div>
        ))}
        {lent.length > 4 && <div>…等 {lent.length} 筆</div>}
      </Todo>,
    )
  if (d.program === 'reg' && !d.after)
    list.push(
      <Todo
        key="year"
        cls="blue"
        icon="calendar"
        color="#4a5b66"
        title="還沒有下一季"
        actions={
          <button type="button" className="btn sm blue" onClick={() => openYearAdd()}>
            <Icon n="plus" /> 新增年度
          </button>
        }
      >
        {d.term}之後的季別還沒建立，要先新增年度，才能自動分配。
      </Todo>,
    )
  else if (d.program === 'reg' && d.classesIn(d.term).length && !d.classesIn(d.after!.id).length) {
    const act = d.students.filter((s) => s.active)
    const renew = (k: string) => act.filter((s) => s.type === 'cont' && s.renew === k).length
    list.push(
      <Todo
        key="next"
        cls="blue"
        icon="layers"
        color="#4a5b66"
        title={`下一季（${d.after!.id}）尚未自動分配`}
        actions={
          <Link className="btn sm blue" to="/nextterm">
            開始自動分配
          </Link>
        }
      >
        確定續讀 {renew('確定續讀')} 位可自動升級；未回覆 {renew('未回覆')} 位、回流生{' '}
        {act.filter((s) => s.type === 'ret').length} 位要人工確認。
      </Todo>,
    )
  }
  return list.length ? <>{list}</> : <p className="muted nodo">目前沒有待處理事項。</p>
}

export default function Dashboard() {
  const d = useData()
  const cur = d.list
  const el = cur.filter((c) => c.type === '選修').length
  const placed = new Set(cur.flatMap((c) => c.students)).size
  const warn = d.teachers.filter((x) => d.tHours(x.id) > x.base).length
  const cf = d.openConflicts
  const ignored = d.conflicts.length - cf.length
  const cnt = (k: StudentType) => d.students.filter((s) => s.type === k).length
  const tot = d.students.length || 1
  const groups = new Set(cur.filter((c) => c.grp).map((c) => c.grp)).size
  const isTour = d.program === 'tour'
  return (
    <>
      <div className="ph">
        {d.me.name} 老師，{greet()}
        <span className="sub">
          {d.term}・今天是 {fmtDate()}
        </span>
      </div>
      <div className="kpi">
        <div>
          <span>{d.term === d.base.id ? '本季課程' : '課程數'}</span>
          <b>{cur.length}</b>
          <small>
            <span className="nw">含選修 {el} 門</span>・<span className="nw">同時段多班 {groups} 組</span>
          </small>
        </div>
        <div>
          <span>已排學生</span>
          <b>
            {placed}
            <small style={{ fontSize: 16 }}> / {d.students.length}</small>
          </b>
          <small>
            {isTour
              ? `共 ${new Set(d.students.map((x) => x.special)).size} 團・不分級`
              : `新生 ${d.students.filter((x) => x.type === 'new' && x.level === '—').length} 位待分級`}
          </small>
        </div>
        <div>
          <span>教師時數警示</span>
          <b style={{ color: warn ? '#b83a2e' : '#28737d' }}>{warn}</b>
          <small>超過基本授課時數</small>
        </div>
        <div>
          <span>衝堂檢核</span>
          <b style={{ color: cf.length ? '#b83a2e' : '#28737d' }}>{cf.length}</b>
          <small>
            {cf.length ? '需處理的衝突' : '目前無衝突'}
            {ignored > 0 && `・已忽略 ${ignored} 筆`}
          </small>
        </div>
      </div>
      <div className="grid2">
        <div className="panel">
          <h2>待處理事項</h2>
          <Todos />
        </div>
        <div className="panel">
          <h2>{d.term === d.base.id ? '本季學生組成' : '學生組成'}</h2>
          <div className="mix" style={{ height: 22 }}>
            {TYPES.map((k) => (
              <i key={k} style={{ width: (cnt(k) / tot) * 100 + '%', background: STUDENT_TYPES[k].color }} />
            ))}
          </div>
          <div className="row" style={{ gap: '6px 22px', margin: '10px 0 22px' }}>
            {TYPES.map((k) => (
              <span key={k} className="row nw" style={{ gap: 6, flexWrap: 'nowrap' }}>
                <span className="sw" style={{ background: STUDENT_TYPES[k].color }} />
                <b>{STUDENT_TYPES[k].label}</b> {cnt(k)} 位
              </span>
            ))}
          </div>
          {d.program === 'reg' && cnt('ret') > 0 && (
            <>
              <h3>回流生空季分布</h3>
              {[1, 2, 3].map((g) => {
                const n = d.students.filter((s) => s.type === 'ret' && s.gap === g).length
                return (
                  <div
                    key={g}
                    className="tl2"
                    style={{ gridTemplateColumns: '90px minmax(0,1fr) 50px', marginBottom: 6 }}
                  >
                    <span>空 {g} 季</span>
                    <div className="bar">
                      <i style={{ width: (n / cnt('ret')) * 100 + '%', background: 'var(--ret)' }} />
                    </div>
                    <b>{n} 位</b>
                  </div>
                )
              })}
            </>
          )}
          <h3 style={{ marginTop: 20 }}>教師時數監控</h3>
          {d.teachers.slice(0, 6).map((x) => {
            const h = d.tHours(x.id)
            const st = d.tState(x)
            return (
              <div key={x.id} className="tl2 hours" style={{ marginBottom: 6 }}>
                <span>{x.name}</span>
                <div className="bar">
                  <i style={{ width: Math.min(100, (h / x.base) * 100) + '%', background: st.color }} />
                </div>
                <span className="small">
                  {h}/{x.base}
                </span>
                <span className="chip" style={{ background: st.bg }}>
                  {st.label}
                </span>
              </div>
            )
          })}
          <div style={{ marginTop: 10, textAlign: 'right' }}>
            <Link to="/teachers" className="small">
              查看全部教師 →
            </Link>
          </div>
        </div>
      </div>
    </>
  )
}
