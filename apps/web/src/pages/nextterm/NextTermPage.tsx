import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  conflicts,
  courseNo,
  DAYS,
  hl,
  NEXT_TERM,
  planNextTerm,
  recode,
  STUDENT_TYPES,
  TERM,
  timeLabel,
  type Course,
  type NextTermScope,
  type Settings,
  type StudentType,
} from '@sched/shared'
import { api } from '../../lib/api'
import { run, useData, usePatch } from '../../state/data'
import { setViewTerm } from '../../state/view'
import { Icon } from '../../ui/Icon'
import { confirmBox, toast } from '../../ui/store'
import { Options, TypeChip, usePager } from '../common'

const SCOPES: [NextTermScope, string, string][] = [
  ['structure', '僅複製課程結構', '課程名稱、級數、時段、教室；不含教師與學生'],
  ['teacher', '複製課程與教師配對', '課程結構＋原授課教師'],
  ['students', '同步複製學生升級名單', '課程＋教師＋續讀生自動升級分配（建議）'],
]
const STEPS = ['1. 選擇來源與複製範圍', '2. 學生升級與分配預覽', '3. 預排課表確認', '4. 正式發佈']
// 跨頁保留目前進行到第幾步
const NT = { step: 1, scope: 'students' as NextTermScope }

export default function NextTermPage() {
  const d = useData()
  const patch = usePatch()
  const nav = useNavigate()
  const published = !!d.settings.nextTermPublished
  const [step, setStepRaw] = useState(published ? 4 : NT.step)
  const [scope, setScopeRaw] = useState<NextTermScope>(NT.scope)
  const [overrides, setOverrides] = useState<Record<string, { teacher?: string; room?: string }>>({})
  const [studentTo, setStudentTo] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const setStep = (n: number) => {
    NT.step = n
    setStepRaw(n)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const setScope = (s: NextTermScope) => {
    NT.scope = s
    setScopeRaw(s)
  }

  const pl = useMemo(() => planNextTerm(d.courses, d.students, TERM, scope), [d.courses, d.students, scope])
  const cnt = (k: StudentType) => pl.stu.filter((x) => x.s.type === k).length
  const stuPager = usePager(pl.stu, 40, scope)
  const contConfirmed = (c: Course) =>
    c.students.filter((id) => {
      const s = d.sById(id)
      return s && s.type === 'cont' && s.renew === '確定續讀'
    }).length

  // 第 3 步：依目前調整產生下一季草稿，檢查衝堂
  const draft = useMemo(
    () =>
      recode(
        pl.map.map((m) => ({
          ...m.src,
          id: 'N' + m.src.id,
          level: m.level,
          term: NEXT_TERM,
          teacher: overrides[m.src.id]?.teacher ?? m.teacher ?? m.src.teacher,
          room: overrides[m.src.id]?.room ?? m.src.room,
        })),
      ),
    [pl, overrides],
  )
  const cf = conflicts(draft)

  const publish = async () => {
    const ok = await confirmBox({
      title: '正式發佈',
      okText: '確認發佈',
      msg: `確定發佈 ${NEXT_TERM} 預排課表？發佈後老師即可查看自己的課表。`,
    })
    if (!ok) return
    setBusy(true)
    const r = await run(
      api.post<{ courses: Course[]; settings: Settings }>('/nextterm/publish', { scope, overrides, studentTo }),
    )
    setBusy(false)
    if (!r) return
    patch.courses(r.courses)
    patch.settings(r.settings)
    setStep(4)
    toast('已正式發佈 ' + NEXT_TERM)
  }

  const steps = (
    <div className="steps">
      {STEPS.map((x, i) => (
        <div key={x} className={i + 1 === step ? 'on' : i + 1 < step ? 'done' : ''}>
          {x}
        </div>
      ))}
    </div>
  )

  return (
    <div className="panel">
      <h2>[自動分配下一季課程]</h2>
      {steps}
      {step === 1 && (
        <>
          <div className="grid2">
            <div className="fld">
              <label>來源季別：</label>
              <select className="in" aria-label="來源季別">
                <option>115年秋季班（目前）</option>
              </select>
            </div>
            <div className="fld">
              <label>目標季別：</label>
              <select className="in" aria-label="目標季別">
                <option>{NEXT_TERM}</option>
              </select>
            </div>
          </div>
          <h3 style={{ marginTop: 26 }}>複製範圍</h3>
          <div className="grid3" role="radiogroup" aria-label="複製範圍">
            {SCOPES.map(([k, t, desc]) => (
              <label
                key={k}
                className="card"
                style={{
                  cursor: 'pointer',
                  padding: '16px 18px',
                  ...(scope === k ? { borderColor: 'var(--teal)', boxShadow: '0 0 0 2px var(--teal)' } : {}),
                }}
              >
                <span className="cb">
                  <input type="radio" name="scope" value={k} checked={scope === k} onChange={() => setScope(k)} />
                  {t}
                </span>
                <p className="small muted" style={{ margin: '6px 0 0 26px' }}>
                  {desc}
                </p>
              </label>
            ))}
          </div>
          <h3 style={{ marginTop: 26 }}>升級規則</h3>
          <div className="box">
            <p>
              <Icon n="check" c="#28737d" /> 續讀生<b>確定續讀</b>後，系統自動分配到下一季（未回覆者待確認）
            </p>
            <p>
              <Icon n="trend" c="#28737d" /> 理論上<b>一季升一級</b>：A → B → C …；課程代碼同步升級，例如 A101 課程／A1
              → B101 課程／B1（數字代表時段，升級後時段不變）
            </p>
            <p>
              <Icon n="layers" c="#4a5b66" /> <b>A1、A2、A3 為同程度、不同時段</b>的班別，升級時保留原時段：A1 → B1、A2
              → B2、A3 → B3
            </p>
            <p>
              <Icon n="returning" c="#b7770f" /> 回流生依「最近一季」學習狀況判定；空 1 季直接升一級並待確認，空 2
              季以上建議重新分級測驗
            </p>
            <p>
              <Icon n="seed" c="#4a5b66" /> 新生不進入自動分配，送「智慧分班」依測驗成績判定
            </p>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn big pri" onClick={() => setStep(2)}>
              下一步 <Icon n="arrow" />
            </button>
          </div>
        </>
      )}
      {step === 2 && (
        <>
          <div className="row" style={{ marginBottom: 16, gap: 14 }}>
            {(
              [
                [
                  'cont',
                  `確定續讀 ${pl.stu.filter((x) => x.s.type === 'cont' && x.st === '自動分配').length} 位自動分配・未回覆 ${pl.stu.filter((x) => x.st === '待確認續讀').length}・不續讀 ${pl.stu.filter((x) => x.st === '不續讀').length}`,
                ],
                ['ret', '待確認／重新分級'],
                ['new', '送智慧分班'],
              ] as [StudentType, string][]
            ).map(([k, l]) => (
              <div
                key={k}
                className="card"
                style={{ padding: '12px 18px', borderLeft: `8px solid ${STUDENT_TYPES[k].color}` }}
              >
                <b style={{ fontSize: 24 }}>{cnt(k)}</b> 位 {STUDENT_TYPES[k].label}
                <br />
                <span className="small muted">{l}</span>
              </div>
            ))}
            <span className="legend right">
              {(['new', 'cont', 'ret'] as StudentType[]).map((k) => (
                <span key={k}>
                  <i className="sw" style={{ background: STUDENT_TYPES[k].color }} />
                  {STUDENT_TYPES[k].label}
                </span>
              ))}
            </span>
          </div>
          <h3>班別升級對照</h3>
          <div className="scroll">
            <table className="tbl z nw">
              <thead>
                <tr>
                  <th>本季課程／級數</th>
                  <th>時段</th>
                  <th></th>
                  <th>下一季課程／級數</th>
                  <th>教師</th>
                  <th>預計人數</th>
                </tr>
              </thead>
              <tbody>
                {pl.map.map((m) => (
                  <tr key={m.src.id}>
                    <td>
                      <b>{courseNo(m.src.level, m.src.slot, m.src.sec)}</b> {m.src.name}／{m.src.code}
                    </td>
                    <td>{timeLabel(m.src)}</td>
                    <td>
                      <Icon n="arrow" c="#28737d" />
                    </td>
                    <td>
                      <b style={{ color: 'var(--teal)' }}>{courseNo(m.level, m.src.slot, m.src.sec)}</b> {m.src.name}／
                      {m.code}
                    </td>
                    <td>{m.teacher ? d.tName(m.teacher) : <span className="muted">待指派</span>}</td>
                    <td>{scope === 'students' ? contConfirmed(m.src) + ' 位確定續讀' : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 style={{ marginTop: 26 }}>學生分配預覽（可手動調整）</h3>
          {scope !== 'students' && (
            <div className="note">
              <Icon n="info" c="#28737d" />
              <div>目前複製範圍不含學生名單，以下僅供參考。</div>
            </div>
          )}
          <div className="scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th>學生</th>
                  <th>類型</th>
                  <th>判定依據</th>
                  <th>分配結果</th>
                  <th>狀態</th>
                </tr>
              </thead>
              <tbody>
                {stuPager.items.map((x) => (
                  <tr
                    key={x.s.id}
                    style={{
                      background: `var(--${x.s.type === 'new' ? 'newbg' : x.s.type === 'cont' ? 'contbg' : 'retbg'})`,
                    }}
                  >
                    <td>
                      <b>{x.s.zh}</b> {x.s.en}
                    </td>
                    <td>
                      <TypeChip s={x.s} />
                    </td>
                    <td className="small">{x.why}</td>
                    <td>
                      {x.to === '—' ? (
                        '—'
                      ) : (
                        <select
                          className="in"
                          style={{ height: 32, width: 110 }}
                          aria-label={x.s.zh + ' 分配班別'}
                          value={studentTo[x.s.id] ?? x.to}
                          disabled={scope !== 'students'}
                          onChange={(e) => setStudentTo({ ...studentTo, [x.s.id]: e.target.value })}
                        >
                          <Options items={[...new Set([x.to, ...pl.map.map((m) => m.code)])]} />
                        </select>
                      )}
                    </td>
                    <td>
                      <span
                        className={
                          'pill ' +
                          (x.st === '自動分配'
                            ? 'p-ok'
                            : x.st === '送智慧分班'
                              ? 'p-blue'
                              : x.st === '不續讀'
                                ? 'p-draft'
                                : 'p-amb')
                        }
                        style={{ fontSize: 12.5 }}
                      >
                        {x.st}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {stuPager.bar}
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <button className="btn big grey" onClick={() => setStep(1)}>
              上一步
            </button>
            <button className="btn big pri" onClick={() => setStep(3)}>
              下一步 <Icon n="arrow" />
            </button>
          </div>
        </>
      )}
      {step === 3 && (
        <>
          {cf.length ? (
            <div className="note red" style={{ marginBottom: 14 }}>
              <Icon n="warn" c="#b83a2e" />
              <div>
                <b>衝堂再確認：</b>
                {cf
                  .map((x) => `${DAYS[x.a.day - 1]} ${hl(x.a.start)} ${x.a.room}（${x.a.code}、${x.b.code}）${x.kind}`)
                  .join('；')}
                ，請於下表調整教室後再發佈。
              </div>
            </div>
          ) : (
            <div className="note blue">
              <Icon n="check" c="#28737d" />
              <div>未偵測到衝堂。</div>
            </div>
          )}
          <div className="scroll" style={{ marginTop: 14 }}>
            <table className="tbl z nw">
              <thead>
                <tr>
                  <th>下一季班別</th>
                  <th>時段</th>
                  <th>教師</th>
                  <th>教室</th>
                  <th>人數</th>
                </tr>
              </thead>
              <tbody>
                {draft.map((c) => {
                  const src = c.id.slice(1)
                  const bad = cf.some((x) => x.a.id === c.id || x.b.id === c.id)
                  return (
                    <tr key={c.id}>
                      <td>
                        <b>{courseNo(c.level, c.slot, c.sec)}</b> {c.name}／{c.code}
                      </td>
                      <td>{timeLabel(c)}</td>
                      <td>
                        <select
                          className="in"
                          style={{ height: 32 }}
                          aria-label={c.code + ' 教師'}
                          value={c.teacher}
                          onChange={(e) =>
                            setOverrides({ ...overrides, [src]: { ...overrides[src], teacher: e.target.value } })
                          }
                        >
                          <Options
                            items={d.teachers
                              .filter((x) => x.active || x.id === c.teacher)
                              .map((x) => [x.id, x.name] as const)}
                          />
                        </select>
                      </td>
                      <td>
                        <select
                          className="in"
                          style={{ height: 32, ...(bad ? { borderColor: '#d35014', backgroundColor: '#fbe6e3' } : {}) }}
                          aria-label={c.code + ' 教室'}
                          value={c.room}
                          onChange={(e) =>
                            setOverrides({ ...overrides, [src]: { ...overrides[src], room: e.target.value } })
                          }
                        >
                          <Options items={d.rooms.filter((r) => r.st !== '停用').map((r) => r.id)} />
                        </select>
                      </td>
                      <td>
                        {scope === 'students'
                          ? pl.stu.filter(
                              (x) =>
                                (studentTo[x.s.id] ?? x.to) === pl.map.find((m) => m.src.id === src)?.code &&
                                x.st === '自動分配',
                            ).length
                          : '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="row" style={{ justifyContent: 'space-between', marginTop: 20 }}>
            <button className="btn big grey" onClick={() => setStep(2)}>
              上一步
            </button>
            <button className="btn big ok" id="ntPub" disabled={busy} onClick={publish}>
              <Icon n="upload" /> {busy ? '發佈中…' : '確認無誤，正式發佈'}
            </button>
          </div>
        </>
      )}
      {step === 4 && (
        <div style={{ textAlign: 'center', padding: 30 }}>
          <Icon n="check" c="#28737d" style={{ width: 80, height: 80, margin: '0 auto 14px', display: 'block' }} />
          <h2 style={{ justifyContent: 'center', display: 'flex' }}>{NEXT_TERM} 預排課表已發佈</h2>
          <p>
            已產生 {d.courses.filter((c) => c.term === NEXT_TERM).length} 個班別；確定續讀的延續生已自動分配，回流生{' '}
            {cnt('ret')} 位待老師確認，新生 {cnt('new')} 位已送智慧分班。
          </p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button
              className="btn ol"
              id="ntView"
              onClick={() => {
                setViewTerm(NEXT_TERM)
                nav('/calendar')
              }}
            >
              查看冬季班課表
            </button>
            <button className="btn pri" onClick={() => nav('/students')}>
              前往智慧分班
            </button>
          </div>
          <p className="small muted" style={{ marginTop: 18 }}>
            每個示範環境只能發佈一次；想重來可以從選單「還原示範資料」。
          </p>
        </div>
      )}
    </div>
  )
}
