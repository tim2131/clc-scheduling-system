import { Link } from 'react-router-dom'
import { DAYS, hl, NEXT_TERM, STUDENT_TYPES, TERM, type StudentType } from '@sched/shared'
import { api } from '../lib/api'
import { fmtDate, greet } from '../lib/date'
import { useData } from '../state/data'
import { Icon } from '../ui/Icon'
import { toast } from '../ui/store'
import { hasLevel } from './common'

const TYPES: StudentType[] = ['new', 'cont', 'ret']

export default function Dashboard() {
  const d = useData()
  const cur = d.courses.filter((c) => c.term === TERM)
  const el = cur.filter((c) => c.type === '選修').length
  const placed = new Set(cur.flatMap((c) => c.students)).size
  const warn = d.teachers.filter((x) => d.tHours(x.id) > x.base).length
  const cf = d.conflicts.filter((x) => x.a.term === TERM)
  const nr = d.teachers.filter((x) => x.active && !x.wishes)
  const cnt = (k: StudentType) => d.students.filter((s) => s.type === k).length
  const tot = d.students.length || 1
  const groups = new Set(cur.filter((c) => c.grp).map((c) => c.grp)).size
  const nextDone = d.settings.nextTermPublished
  const reqs = d.requests.filter((r) => r.status === '待審核')

  return (
    <>
      <div className="ph">
        {d.me.name} 老師，{greet()}
        <span className="sub">
          {TERM}・今天是 {fmtDate()}
        </span>
      </div>
      <div className="kpi">
        <div>
          <span>本季課程</span>
          <b>{cur.length}</b>
          <small>
            含選修 {el} 門・同時段多班 {groups} 組
          </small>
        </div>
        <div>
          <span>已排學生</span>
          <b>
            {placed}
            <small style={{ fontSize: 16 }}> / {d.students.length}</small>
          </b>
          <small>新生 {d.students.filter((x) => x.type === 'new' && !hasLevel(x.level)).length} 位待分級</small>
        </div>
        <div>
          <span>教師時數警示</span>
          <b style={{ color: '#b83a2e' }}>{warn}</b>
          <small>超過基本授課時數</small>
        </div>
        <div>
          <span>衝堂檢核</span>
          <b style={{ color: cf.length ? '#b83a2e' : '#28737d' }}>{cf.length}</b>
          <small>{cf.length ? '需處理的衝突' : '目前無衝突'}</small>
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
                    className="btn sm pri"
                    id="remind"
                    onClick={async () => {
                      const r = await api
                        .post<{ count: number }>('/teachers/remind', { ids: nr.map((x) => x.id) })
                        .catch(() => null)
                      toast(r ? `已提醒 ${r.count} 位老師填寫開課志願（老師端會收到通知）` : '提醒失敗，請稍後再試')
                    }}
                  >
                    <Icon n="bell" /> 一鍵提醒填寫
                  </button>
                  <Link className="btn sm ol" to="/teachers">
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
                  .map((r) => `${r.zh}（${r.en}）→ ${r.want}`)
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
                <br />
                {cf.map((x, i) => (
                  <span key={i}>
                    {DAYS[x.a.day - 1]} {hl(x.a.start)}・{x.a.room}（{x.a.code}、{x.b.code}）{x.kind}
                    <br />
                  </span>
                ))}
                <div style={{ marginTop: 8 }}>
                  <Link className="btn sm red" to="/calendar">
                    前往行事曆處理
                  </Link>
                </div>
              </div>
            </div>
          )}
          <div className="note blue">
            <Icon n="layers" c="#4a5b66" />
            <div>
              {nextDone ? (
                <>
                  <b>下一季（{NEXT_TERM}）預排課表已發佈</b>
                  <br />
                  老師已可查看自己的下一季課表。
                  <div style={{ marginTop: 8 }}>
                    <Link className="btn sm blue" to="/calendar?term=next">
                      查看下一季課表
                    </Link>
                  </div>
                </>
              ) : (
                <>
                  <b>下一季（{NEXT_TERM}）尚未自動分配</b>
                  <br />
                  續讀生 {cnt('cont')} 位可自動升級分配、回流生 {cnt('ret')} 位待確認。
                  <div style={{ marginTop: 8 }}>
                    <Link className="btn sm blue" to="/nextterm">
                      開始自動分配
                    </Link>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
        <div className="panel">
          <h2>本季學生組成</h2>
          <div className="mix" style={{ height: 22 }}>
            {TYPES.map((k) => (
              <i key={k} style={{ width: (cnt(k) / tot) * 100 + '%', background: STUDENT_TYPES[k].color }} />
            ))}
          </div>
          <div className="row" style={{ gap: 22, margin: '10px 0 22px' }}>
            {TYPES.map((k) => (
              <span key={k} className="row" style={{ gap: 6 }}>
                <span className="sw" style={{ background: STUDENT_TYPES[k].color }} />
                <b>{STUDENT_TYPES[k].label}</b> {cnt(k)} 位
              </span>
            ))}
          </div>
          <h3>回流生空季分布</h3>
          {[1, 2, 3].map((g, _i, all) => {
            const n = d.students.filter((s) => s.type === 'ret' && s.gap === g).length
            const max = Math.max(1, ...all.map((x) => d.students.filter((s) => s.type === 'ret' && s.gap === x).length))
            return (
              <div key={g} className="tl2" style={{ gridTemplateColumns: '90px minmax(0,1fr) 50px', marginBottom: 6 }}>
                <span>空 {g} 季</span>
                <div className="bar">
                  <i style={{ width: (n / max) * 100 + '%', background: 'var(--ret)' }} />
                </div>
                <b>{n} 位</b>
              </div>
            )
          })}
          <h3 style={{ marginTop: 20 }}>教師時數監控</h3>
          {d.teachers.slice(0, 6).map((x) => {
            const h = d.tHours(x.id)
            const st = d.tState(x)
            return (
              <div
                key={x.id}
                className="tl2"
                style={{ gridTemplateColumns: '70px minmax(0,1fr) 60px 70px', marginBottom: 6 }}
              >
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
