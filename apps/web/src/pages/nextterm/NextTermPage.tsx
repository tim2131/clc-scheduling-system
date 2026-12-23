// 自動分配下一季：選範圍 → 學生升級預覽 → 確認課表 → 發佈（下一季自成一季，不影響本季）
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  conflictLabel,
  conflicts,
  courseNo,
  planNextTerm,
  recode,
  STUDENT_TYPES,
  timeLabel,
  type Conflict,
  type Course,
  type NextTermScope,
  type StudentPlanStatus,
  type StudentType,
  type Term,
} from '@sched/shared'
import { api } from '../../lib/api'
import { run, useData, usePatch } from '../../state/data'
import { setViewTerm } from '../../state/view'
import { Icon } from '../../ui/Icon'
import { confirmBox, toast } from '../../ui/store'
import { Codes, Options, Panel, TypeChip, usePager } from '../common'

const SCOPES: [NextTermScope, string, string][] = [
  ['structure', '僅複製課程結構', '課程名稱、級數、時段、教室；不含教師與學生'],
  ['teacher', '複製課程與教師配對', '課程結構＋原授課教師'],
  ['students', '同步複製學生升級名單', '課程＋教師＋續讀生自動升級分配（建議）'],
]
const STEPS = ['1. 選擇來源與複製範圍', '2. 學生升級與分配預覽', '3. 預排課表確認', '4. 正式發佈']
const PILL: Partial<Record<StudentPlanStatus, string>> = {
  自動分配: 'p-ok',
  送智慧分班: 'p-blue',
  不續讀: 'p-draft',
}
const TYPES = ['cont', 'ret', 'new'] as StudentType[]

// 離開頁面再回來時，保留目前做到哪裡
const NT = {
  step: 1,
  scope: 'students' as NextTermScope,
  over: {} as Record<string, { teacher?: string; room?: string }>,
  to: {} as Record<string, string>,
  ok: [] as string[],
  waiting: 0,
}

export default function NextTermPage() {
  const d = useData()
  const nav = useNavigate()
  // 一律由本季帶到下一季；正在看別的季別時先切回本季
  if (d.term !== d.base.id)
    return (
      <Panel title="[自動分配下一季課程]">
        <p>自動分配以本季（{d.base.id}）的課程為來源，請先切回本季。</p>
        <button type="button" className="btn pri" onClick={() => setViewTerm('')}>
          切換到{d.base.id}
        </button>
      </Panel>
    )
  if (!d.next)
    return (
      <Panel title="[自動分配下一季課程]">
        <p>還沒有設定下一季的日期，請先到系統設定的「季別行事曆」新增。</p>
        <button type="button" className="btn pri" onClick={() => nav('/settings/terms')}>
          前往季別行事曆
        </button>
      </Panel>
    )
  return <Wizard next={d.next} />
}

function Wizard({ next }: { next: Term }) {
  const d = useData()
  const patch = usePatch()
  const nav = useNavigate()
  const published = next.state !== 'closed'
  const [st, setSt] = useState(NT)
  const [busy, setBusy] = useState(false)
  const set = (p: Partial<typeof NT>) => {
    Object.assign(NT, p)
    setSt({ ...NT })
  }
  const step = published ? 4 : Math.min(st.step, 3)
  const go = (n: number) => {
    set({ step: n })
    window.scrollTo(0, 0)
  }
  const { scope, over, to, ok } = st

  const make = (o: typeof over) => {
    const roomOf = (id: string) => o[id]?.room ?? d.cById(id)?.room ?? ''
    const plan = planNextTerm(d.courses, d.students, d.term, {
      scope,
      autoAssign: d.settings.autoAssign,
      regradeGap: d.settings.regradeGap,
      studentTo: to,
      confirmed: ok,
      roomCap: (id) => d.rById(roomOf(id))?.cap ?? Infinity,
    })
    // 下一季的草稿課表，用來檢查衝堂
    const draft = recode(
      plan.map.map((m) => ({
        ...m.src,
        id: 'N' + m.src.id,
        term: next.id,
        level: m.level,
        teacher: o[m.src.id]?.teacher ?? m.teacher ?? '',
        room: roomOf(m.src.id),
        students: plan.seats[m.src.id]!,
      })),
    )
    return { plan, draft, cf: conflicts(draft, d.terms) }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { plan, draft, cf } = useMemo(() => make(over), [d, st])
  const pager = usePager(plan.stu, 15, scope)
  const withStudents = scope === 'students'
  const cnt = (k: StudentType) => plan.stu.filter((x) => x.s.type === k).length
  const cntSt = (k: StudentPlanStatus, t?: StudentType) =>
    plan.stu.filter((x) => x.st === k && (!t || x.s.type === t)).length
  const codes = [...new Set(plan.map.map((m) => m.code))]
  const noTeacher = draft.filter((c) => !c.teacher).length

  const adjust = (id: string, k: 'teacher' | 'room', v: string) => {
    const o = { ...over, [id]: { ...over[id], [k]: v } }
    const n = make(o).cf.length
    set({ over: o })
    toast(
      `${k === 'room' ? `教室已改為 ${v}` : `教師已改為 ${d.tName(v)}`}${n > cf.length ? '，但這樣會衝堂' : n < cf.length ? '，衝堂已排除' : ''}`,
    )
  }
  const publish = async () => {
    const sure = await confirmBox({
      title: '正式發佈',
      kind: cf.length ? 'danger' : 'warn',
      okText: cf.length ? '仍要發佈' : '確認發佈',
      msg: cf.length ? (
        <>
          還有 <b>{cf.length} 項衝堂</b>沒有處理。建議先返回調整教室或教師；若仍要發佈，之後可在課程管理修正。
        </>
      ) : (
        `確定發佈${next.id}預排課表？發佈後老師即可查看自己的課表。`
      ),
    })
    if (!sure) return
    setBusy(true)
    const r = await run(
      api.post<{ courses: Course[]; terms: Term[]; waiting: number }>('/nextterm/publish', {
        scope,
        overrides: over,
        studentTo: to,
        confirmed: ok,
      }),
    )
    setBusy(false)
    if (!r) return
    set({ step: 4, waiting: r.waiting })
    patch.courses(r.courses)
    patch.terms(r.terms)
    patch.reload()
    window.scrollTo(0, 0)
    toast('已正式發佈' + next.id)
  }

  return (
    <Panel title="[自動分配下一季課程]">
      <div className="steps">
        {STEPS.map((x, i) => (
          <div key={x} className={i + 1 === step ? 'on' : i + 1 < step ? 'done' : ''}>
            {x}
          </div>
        ))}
      </div>
      {step === 1 && (
        <>
          <div className="grid2">
            <div className="fld">
              <label htmlFor="ntFrom">來源季別：</label>
              <input className="in" id="ntFrom" value={d.term + '（目前）'} readOnly />
            </div>
            <div className="fld">
              <label htmlFor="ntTo">目標季別：</label>
              <input className="in" id="ntTo" value={next.id} readOnly />
            </div>
          </div>
          <h3 style={{ marginTop: 26 }}>複製範圍</h3>
          <div className="grid3" role="radiogroup" aria-label="複製範圍">
            {SCOPES.map(([k, t, desc]) => (
              <label key={k} className={'card pickc' + (scope === k ? ' on' : '')}>
                <span className="cb">
                  <input
                    type="radio"
                    name="scope"
                    value={k}
                    checked={scope === k}
                    onChange={() => set({ scope: k, over: {} })}
                  />
                  {t}
                </span>
                <p className="small muted">{desc}</p>
              </label>
            ))}
          </div>
          <h3 style={{ marginTop: 26 }}>升級規則</h3>
          <div className="box rules">
            <p>
              <Icon n="check" c="#28737d" />
              <span>
                續讀生<b data-en=" who confirm">確定續讀</b>後，系統自動分配到下一季（未回覆者待確認）
              </span>
            </p>
            <p>
              <Icon n="trend" c="#28737d" />
              <span>
                理論上<b data-en=" one level per term">一季升一級</b>：<span className="nw">A → B → C…</span>
                ；課程代碼同步升級，例如 <span className="nw">A101 → B101</span>、<span className="nw">A1 → B1</span>
                （數字代表時段，升級後時段不變）
              </span>
            </p>
            <p>
              <Icon n="layers" c="#4a5b66" />
              <span>
                <b>A1、A2、A3 為同程度、不同時段</b>的班別，升級時保留原時段：
                <span className="nw">A1 → B1</span>、<span className="nw">A2 → B2</span>、
                <span className="nw">A3 → B3</span>
              </span>
            </p>
            <p>
              <Icon n="returning" c="#b7770f" />
              <span>回流生依「最近一季」學習狀況判定；空 1 季直接升一級並待確認，空 2 季以上建議重新分級測驗</span>
            </p>
            <p>
              <Icon n="seed" c="#4a5b66" />
              <span>新生不進入自動分配，送「智慧分班」依測驗成績判定</span>
            </p>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn big pri" onClick={() => go(2)}>
              下一步 <Icon n="arrow" />
            </button>
          </div>
        </>
      )}
      {step === 2 && (
        <>
          <div className="row" style={{ marginBottom: 16, gap: 14 }}>
            {TYPES.map((k) => (
              <div
                key={k}
                className="card"
                style={{ padding: '12px 18px', borderLeft: `8px solid ${STUDENT_TYPES[k].color}` }}
              >
                <b style={{ fontSize: 24 }}>{cnt(k)}</b> 位 {STUDENT_TYPES[k].label}
                <br />
                <span className="small muted">
                  {k === 'cont'
                    ? `確定續讀 ${cntSt('自動分配', 'cont')} 位自動分配・未回覆 ${cntSt('待確認續讀', 'cont')}・不續讀 ${cntSt('不續讀')}`
                    : k === 'ret'
                      ? '待確認／重新分級'
                      : '送智慧分班'}
                </span>
              </div>
            ))}
          </div>
          <h3>班別升級對照</h3>
          <div className="scroll">
            <table className="tbl z nw">
              <thead>
                <tr>
                  <th>本季課程／級數</th>
                  <th>時段</th>
                  <th>下一季課程／級數</th>
                  <th>教師</th>
                  <th>預計人數</th>
                </tr>
              </thead>
              <tbody>
                {plan.map.map((m) => (
                  <tr key={m.src.id}>
                    <td>
                      <b>{courseNo(m.src.level, m.src.slot, m.src.sec)}</b> {m.src.name}／{m.src.code}
                    </td>
                    <td>{timeLabel(m.src)}</td>
                    <td>
                      <Icon n="arrow" c="#28737d" />{' '}
                      <b style={{ color: 'var(--teal)' }}>{courseNo(m.level, m.src.slot, m.src.sec)}</b> {m.src.name}／
                      {m.code}
                    </td>
                    <td>{m.teacher ? d.tName(m.teacher) : <span className="muted">待指派</span>}</td>
                    <td>{withStudents ? plan.seats[m.src.id]!.length + ' 位' : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 style={{ marginTop: 26 }}>學生分配預覽（可手動調整）</h3>
          {!withStudents && (
            <div className="note" style={{ marginBottom: 12 }}>
              <Icon n="info" c="#28737d" />
              <div>目前複製範圍不含學生名單，以下僅供參考。</div>
            </div>
          )}
          <div className="scroll">
            <table className="tbl ntstu">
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
                {pager.items.map((x) => (
                  <tr key={x.s.id} className={STUDENT_TYPES[x.s.type].cls}>
                    <td>
                      <b>{x.s.zh}</b> {x.s.en}
                    </td>
                    <td>
                      <TypeChip s={x.s} />
                    </td>
                    <td className="small">
                      <Codes>{x.why}</Codes>
                    </td>
                    <td>
                      {x.to === '—' ? (
                        '—'
                      ) : (
                        <select
                          className="in"
                          style={{ height: 32, width: 110 }}
                          aria-label={x.s.zh + ' 分配班別'}
                          value={x.to}
                          disabled={!withStudents}
                          onChange={(e) => {
                            set({ to: { ...to, [x.s.id]: e.target.value } })
                            toast(`${x.s.zh} 改分配到 ${e.target.value}`)
                          }}
                        >
                          <Options items={[...new Set([x.to, ...codes])]} />
                        </select>
                      )}
                    </td>
                    <td>
                      <div className="stq">
                        <span className={'pill ' + (PILL[x.st] ?? 'p-amb')} style={{ fontSize: 12.5 }}>
                          {x.st === '自動分配' && ok.includes(x.s.id) ? '已確認' : x.st}
                        </span>
                        {withStudents && x.to !== '—' && x.st !== '自動分配' && x.st !== '不續讀' && (
                          <button
                            type="button"
                            className="btn xs ed"
                            onClick={() => {
                              set({ ok: [...ok, x.s.id] })
                              toast(x.s.zh + ' 已確認分配')
                            }}
                          >
                            <Icon n="check" /> 確認分配
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pager.bar}
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <button type="button" className="btn big grey" onClick={() => go(1)}>
              上一步
            </button>
            <button type="button" className="btn big pri" onClick={() => go(3)}>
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
                <Codes>{cf.map(conflictLabel).join('；')}</Codes>，請於下表調整教室或教師。
              </div>
            </div>
          ) : (
            <div className="note blue">
              <Icon n="check" c="#28737d" />
              <div>未偵測到衝堂。</div>
            </div>
          )}
          {noTeacher > 0 && (
            <div className="note" style={{ marginTop: 10 }}>
              <Icon n="info" c="#b7770f" />
              <div>
                還有 <b>{noTeacher} 個班</b>沒有指派教師，發佈後會先存成「草稿」，指派後再改為正常。
              </div>
            </div>
          )}
          {plan.wait.length > 0 && (
            <div className="note" style={{ marginTop: 10 }}>
              <Icon n="info" c="#b7770f" />
              <div>
                <b>{plan.wait.length} 位</b>學生的同代碼班級已滿或沒有開班，發佈後會列在「未編班」，可再加開班級。
              </div>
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
                  const id = c.id.slice(1)
                  const bad = (k: Conflict['kind']) =>
                    cf.some((x) => x.kind === k && (x.a.id === c.id || x.b.id === c.id)) ? ' bad' : ''
                  return (
                    <tr key={c.id}>
                      <td>
                        <b>{courseNo(c.level, c.slot, c.sec)}</b> {c.name}／{c.code}
                      </td>
                      <td>{timeLabel(c)}</td>
                      <td>
                        <select
                          className={'in' + bad('教師重複')}
                          style={{ height: 32 }}
                          aria-label={c.code + ' 教師'}
                          value={c.teacher}
                          onChange={(e) => e.target.value && adjust(id, 'teacher', e.target.value)}
                        >
                          {!c.teacher && <option value="">待指派</option>}
                          <Options
                            items={d.teachers
                              .filter((x) => x.active || x.id === c.teacher)
                              .map((x) => [x.id, x.name] as const)}
                          />
                        </select>
                      </td>
                      <td>
                        <select
                          className={'in' + bad('教室重複')}
                          style={{ height: 32 }}
                          aria-label={c.code + ' 教室'}
                          value={c.room}
                          onChange={(e) => adjust(id, 'room', e.target.value)}
                        >
                          <Options
                            items={d.rooms
                              .filter((r) => r.st !== '停用' || r.id === c.room)
                              .map((r) => [r.id, `${r.id}（${r.cap} 人）`] as const)}
                          />
                        </select>
                      </td>
                      <td>{withStudents ? c.students.length : '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="row" style={{ justifyContent: 'space-between', marginTop: 20 }}>
            <button type="button" className="btn big grey" onClick={() => go(2)}>
              上一步
            </button>
            <button type="button" className="btn big ok" disabled={busy} onClick={publish}>
              <Icon n="upload" /> {busy ? '發佈中…' : '確認無誤，正式發佈'}
            </button>
          </div>
        </>
      )}
      {step === 4 && (
        <div style={{ textAlign: 'center', padding: '30px 0' }}>
          <Icon n="check" c="#28737d" style={{ width: 80, height: 80, margin: '0 auto 14px', display: 'block' }} />
          <h2 style={{ justifyContent: 'center', display: 'flex' }}>{next.id}預排課表已發佈</h2>
          <p>
            已產生 {d.courses.filter((c) => c.term === next.id).length} 個班別；確定續讀的延續生已自動分配，回流生{' '}
            {cnt('ret')} 位待老師確認，新生 {cnt('new')} 位已送智慧分班。
            {st.waiting > 0 && (
              <>
                <br />
                另有 {st.waiting} 位因為同代碼班級已滿或沒有開班，列在「未編班」，可再加開班級。
              </>
            )}
          </p>
          <div className="row" style={{ justifyContent: 'center' }}>
            {(
              [
                ['查看下一季課表', '/calendar', 'ol'],
                ['前往智慧分班', '/students?wait=1', 'pri'],
              ] as const
            ).map(([l, url, cls]) => (
              <button
                key={url}
                type="button"
                className={'btn ' + cls}
                onClick={() => {
                  setViewTerm(next.id)
                  nav(url)
                }}
              >
                {l}
              </button>
            ))}
          </div>
          <p className="small muted" style={{ marginTop: 18 }}>
            下一季已經自成一季，之後的調整不會影響本季。每個示範環境只能發佈一次；想重來可以從帳號選單「還原示範資料」。
          </p>
        </div>
      )}
    </Panel>
  )
}
