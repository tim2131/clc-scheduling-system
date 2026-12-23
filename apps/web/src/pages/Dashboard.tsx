import { Link, useNavigate } from 'react-router-dom'
import { conflictLabel, PROGRAMS, STUDENT_TYPES, type StudentType } from '@sched/shared'
import { api } from '../lib/api'
import { fmtDate, greet, slash } from '../lib/date'
import { run, useData } from '../state/data'
import { setViewTerm } from '../state/view'
import { Icon } from '../ui/Icon'
import { toast } from '../ui/store'
import { Codes } from './common'
import { openConflicts } from './issues'

const TYPES: StudentType[] = ['new', 'cont', 'ret']

export default function Dashboard() {
  const d = useData()
  const nav = useNavigate()
  const cur = d.list
  const el = cur.filter((c) => c.type === '選修').length
  const placed = new Set(cur.flatMap((c) => c.students)).size
  const warn = d.teachers.filter((x) => d.tHours(x.id) > x.base).length
  const cf = d.openConflicts
  const ignored = d.conflicts.length - cf.length
  const nr = d.teachers.filter((x) => x.active && !x.wishes)
  const cnt = (k: StudentType) => d.students.filter((s) => s.type === k).length
  const tot = d.students.length || 1
  const groups = new Set(cur.filter((c) => c.grp).map((c) => c.grp)).size
  const reqs = d.requests.filter((r) => r.status === '待審核')
  const isTour = d.program === 'tour'
  // 首頁的「下一季」只在看本季時顯示
  const next = d.term === d.base.id ? d.next : undefined
  const goTerm = (term: string, to: string) => {
    setViewTerm(term)
    nav(to)
  }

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
          <span>本季課程</span>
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
          {nr.length > 0 ? (
            <div className="note" style={{ marginBottom: 12 }}>
              <Icon n="excl" c="#28737d" />
              <div>
                <b>{nr.length} 位老師開課意願「無回應」</b>
                <br />
                {nr.map((x) => x.name).join('、')}
                <div className="row" style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="btn sm pri"
                    id="remind"
                    onClick={async () => {
                      const r = await run(api.post<{ count: number }>('/teachers/remind', { ids: nr.map((x) => x.id) }))
                      if (r) toast(`已提醒 ${r.count} 位老師填寫開課志願（老師端會收到通知）`)
                    }}
                  >
                    <Icon n="bell" /> 一鍵提醒填寫
                  </button>
                  <Link className="btn sm ol" to="/teachers/wish">
                    前往教師管理
                  </Link>
                </div>
              </div>
            </div>
          ) : (
            <div className="note" style={{ marginBottom: 12 }}>
              <Icon n="check" c="#28737d" />
              <div>
                <b>所有老師都已填寫開課意願</b>
              </div>
            </div>
          )}
          {reqs.length > 0 && (
            <div className="note amb" style={{ marginBottom: 12 }} id="dashReq">
              <Icon n="swap" c="#a8650f" />
              <div>
                <b>{reqs.length} 筆學生調整時段申請待審核</b>
                <br />
                {reqs
                  .slice(0, 3)
                  .map((r) => `${r.zh}（${r.en}）→ 時段 ${r.want}`)
                  .join('、')}
                <div style={{ marginTop: 8 }}>
                  <Link className="btn sm ol" to="/students/requests">
                    前往審核
                  </Link>
                </div>
              </div>
            </div>
          )}
          {cf.length > 0 && (
            <div className="note red" style={{ marginBottom: 12 }}>
              <Icon n="warn" c="#b83a2e" />
              <div>
                <b>衝堂 {cf.length} 筆</b>
                {cf.slice(0, 4).map((x) => (
                  <div key={x.a.id + x.b.id + x.kind}>
                    <Codes>{conflictLabel(x)}</Codes>
                  </div>
                ))}
                {cf.length > 4 && <div>…等 {cf.length} 筆</div>}
                <div style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="btn sm red"
                    onClick={() => openConflicts('衝堂處理', '逐筆調整課程，或把確認過沒問題的項目設為忽略。')}
                  >
                    處理衝堂
                  </button>
                </div>
              </div>
            </div>
          )}
          {next && next.state !== 'closed' ? (
            <div className="note blue">
              <Icon n="check" c="#28737d" />
              <div>
                <b>下一季（{next.id}）已發佈</b>
                <br />
                {slash(next.start)}–{slash(next.end)}，可切換到{next.id}查看或調整。
                <div style={{ marginTop: 8 }}>
                  <button type="button" className="btn sm blue" onClick={() => goTerm(next.id, '/calendar')}>
                    查看{next.id}
                  </button>
                </div>
              </div>
            </div>
          ) : next ? (
            <div className="note blue">
              <Icon n="layers" c="#4a5b66" />
              <div>
                <b>下一季（{next.id}）尚未自動分配</b>
                <br />
                續讀生 {cnt('cont')} 位可自動升級分配、回流生 {cnt('ret')} 位待確認。
                <div style={{ marginTop: 8 }}>
                  <Link className="btn sm blue" to="/nextterm">
                    開始自動分配
                  </Link>
                </div>
              </div>
            </div>
          ) : (
            <div className="note blue">
              <Icon n="info" c="#4a5b66" />
              <div>
                <b>
                  {PROGRAMS[d.program].label}・{d.term}
                </b>
                <br />
                {slash(d.cur.start)}–{slash(d.cur.end)}（共 {d.cur.weeks} 週）。{PROGRAMS[d.program].desc}。
              </div>
            </div>
          )}
        </div>
        <div className="panel">
          <h2>本季學生組成</h2>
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
