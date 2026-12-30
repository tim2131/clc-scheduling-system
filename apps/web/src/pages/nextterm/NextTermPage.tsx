// 自動分配下一季：選範圍 → 學生升級預覽 → 確認課表 → 發佈（下一季自成一季，不影響本季）
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  conflictLabel,
  conflicts,
  courseNo,
  planNextTerm,
  recode,
  STUDENT_TYPES,
  termLabel,
  termsOverlap,
  timeLabel,
  type Conflict,
  type Course,
  type NextTermScope,
  type Student,
  type StudentPlanStatus,
  type StudentType,
  type Term,
} from '@sched/shared'
import { api } from '../../lib/api'
import { showTerm } from '../../layout/ProgramBar'
import { run, useData, usePatch, type Data } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { FormBody } from '../../ui/FormBody'
import { confirmBox, openModal, toast } from '../../ui/store'
import { Codes, Options, Panel, TypeChip, usePager } from '../common'
import { openYearAdd } from '../settings/TermsTab'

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

// 離開頁面再回來時，保留目前做到哪裡；換了來源或目標季別就重來
const fresh = () => ({
  step: 1,
  scope: 'students' as NextTermScope,
  over: {} as Record<string, { teacher?: string; room?: string }>,
  to: {} as Record<string, string>,
  ok: [] as string[],
  waiting: 0,
})
const NT = { key: '', target: '', ...fresh() }

/** 可以當來源的季別：有課表，而且後面還有沒結束的季別 */
const sourcesOf = (d: Data) =>
  d
    .termsOf('reg')
    .filter((t) => d.classesIn(t.id).length > 0 && d.termsOf('reg').some((x) => x.start > t.start && !d.ended(x)))

export default function NextTermPage() {
  const d = useData()
  const [params, setParams] = useSearchParams()
  const sources = sourcesOf(d)
  const targets = d.termsOf('reg').filter((t) => t.start > d.cur.start && !d.ended(t))
  const [picked, setPicked] = useState({
    from: params.get('from') ?? d.term,
    to: params.get('to') ?? (NT.key.startsWith(d.term + '>') ? NT.target : ''),
  })
  const from = params.get('from')
  const ask = !!from && from !== d.term && sources.some((t) => t.id === from)
  // 從其他頁帶進來的來源季別：切過去之後把網址清乾淨
  // 發佈完離開再回來，從頭開始，不要停在上次的完成畫面
  useEffect(
    () => () => {
      if (NT.step === 4) NT.step = 1
    },
    [],
  )
  useEffect(() => {
    if (ask) showTerm(d, from)
    else if (params.size) setParams({}, { replace: true })
  }, [ask, d.term]) // eslint-disable-line react-hooks/exhaustive-deps
  if (ask) return null
  // 換了來源季別，目標就回到它的下一季
  const next = targets.find((t) => picked.from === d.term && t.id === picked.to) ?? targets[0]
  if (d.program !== 'reg' || !next || !sources.some((t) => t.id === d.term))
    return <NoSource sources={sources} none={d.program === 'reg' && !next} />
  const key = d.term + '>' + next.id
  if (NT.key !== key) Object.assign(NT, fresh(), { key, target: next.id })
  return (
    <Wizard
      key={key}
      next={next}
      sources={sources}
      targets={targets}
      onTarget={(to) => setPicked({ from: d.term, to })}
    />
  )
}

/** 還不能分配：下一季還沒建立，或目前看的季別沒有課表 */
function NoSource({ sources, none }: { sources: Term[]; none: boolean }) {
  const d = useData()
  const s = sources.at(-1)
  return (
    <Panel title="[自動分配下一季課程]">
      <div className="note blue">
        <Icon n="info" c="#4a5b66" />
        <div>
          {none ? (
            <>
              <b>{d.term}之後的季別還沒建立</b>
              <br />
              要先新增年度，才能自動分配下一季。
              <div style={{ marginTop: 8 }}>
                <button type="button" className="btn sm blue" onClick={() => openYearAdd()}>
                  <Icon n="plus" /> 新增年度
                </button>
              </div>
            </>
          ) : (
            <>
              <b>{d.term}沒有可以分配的課程</b>
              <br />
              {s ? '請先選有課表的季別當來源。' : '請先新增課程。'}
              {s && (
                <div style={{ marginTop: 8 }}>
                  <button type="button" className="btn sm blue" onClick={() => showTerm(d, s.id)}>
                    從{s.id}開始
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </Panel>
  )
}

function StudentForm({
  x,
  codes,
  ask,
  onSave,
}: {
  x: { s: Student; to: string; why: string }
  codes: string[]
  /** 還沒確認的學生：存檔就等於確認 */
  ask: boolean
  onSave: (to: string) => void
}) {
  const [v, setV] = useState(x.to)
  return (
    <FormBody saveText={ask ? '確認分配' : '儲存'} onSave={() => onSave(v)}>
      <div className="trf">
        <div>
          <span>學生</span>
          <b>
            {x.s.zh}（{x.s.en}）
          </b>
        </div>
        <div>
          <span>判定依據</span>
          <b>
            <Codes>{x.why}</Codes>
          </b>
        </div>
      </div>
      <div className="fld" style={{ marginTop: 18 }}>
        <label htmlFor="ntTo2">下一季班別：</label>
        <select className="in" id="ntTo2" value={v} onChange={(e) => setV(e.target.value)}>
          <Options items={[...new Set([x.to, ...codes])]} />
        </select>
      </div>
    </FormBody>
  )
}

/** 換教師、教室：選的當下就看得到會不會衝堂 */
function ClassForm({
  c,
  clashes,
  onSave,
}: {
  c: Course
  clashes: (v: { teacher: string; room: string }) => string[]
  onSave: (v: { teacher: string; room: string }) => void
}) {
  const d = useData()
  const [v, setV] = useState({ teacher: c.teacher, room: c.room })
  const bad = clashes(v)
  return (
    <FormBody onSave={() => onSave(v)}>
      <p style={{ marginTop: 0 }}>
        <b>{c.name}</b>・<span className="nw">{timeLabel(c)}</span>
      </p>
      <div className="fld">
        <label htmlFor="ntTc">教師：</label>
        <select className="in" id="ntTc" value={v.teacher} onChange={(e) => setV({ ...v, teacher: e.target.value })}>
          {!c.teacher && <option value="">待指派</option>}
          <Options
            items={d.teachers.filter((x) => x.active || x.id === c.teacher).map((x) => [x.id, x.name] as const)}
          />
        </select>
      </div>
      <div className="fld" style={{ marginTop: 14 }}>
        <label htmlFor="ntRm">教室：</label>
        <select className="in" id="ntRm" value={v.room} onChange={(e) => setV({ ...v, room: e.target.value })}>
          <Options
            items={d.rooms
              .filter((r) => r.st !== '停用' || r.id === c.room)
              .map((r) => [r.id, `${r.id}（${r.cap} 人）`] as const)}
          />
        </select>
      </div>
      <div className={'note ' + (bad.length ? 'red' : 'blue')} style={{ marginTop: 16 }} aria-live="polite">
        <Icon n={bad.length ? 'warn' : 'check'} c={bad.length ? '#b83a2e' : '#28737d'} />
        <div>
          {bad.length ? (
            <>
              <b>這樣排會衝堂：</b>
              <Codes>{bad.join('；')}</Codes>
            </>
          ) : (
            '這樣排沒有衝堂。'
          )}
        </div>
      </div>
    </FormBody>
  )
}

function Wizard({
  next,
  sources,
  targets,
  onTarget,
}: {
  next: Term
  sources: Term[]
  targets: Term[]
  onTarget: (id: string) => void
}) {
  const d = useData()
  const patch = usePatch()
  const nav = useNavigate()
  /** 已經由這個來源發佈過，不能重複發佈 */
  const published = next.from === d.term
  /** 目標季別原本就有的課，發佈後會保留 */
  const had = d.courses.filter((c) => c.term === next.id)
  const [st, setSt] = useState(NT)
  const [busy, setBusy] = useState(false)
  const set = (p: Partial<typeof NT>) => {
    Object.assign(NT, p)
    setSt({ ...NT })
  }
  const step = published ? (st.step === 4 ? 4 : 1) : Math.min(st.step, 3)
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
    const made = recode([
      ...had,
      ...plan.map.map((m) => ({
        ...m.src,
        id: 'N' + m.src.id,
        term: next.id,
        level: m.level,
        teacher: o[m.src.id]?.teacher ?? m.teacher ?? '',
        room: roomOf(m.src.id),
        students: plan.seats[m.src.id]!,
      })),
    ])
    const mine = (c: Course) => c.id.startsWith('N')
    // 目標季別已有的課、同一段期間其他類別的課都要一起檢查
    const others = d.courses.filter((c) => c.term !== next.id && termsOverlap(d.termById(c.term)!, next))
    const cf = conflicts([...made, ...others], d.terms, d.holidays).filter((x) => mine(x.a) || mine(x.b))
    return { plan, draft: made.filter(mine), cf }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { plan, draft, cf } = useMemo(() => make(over), [d, st])
  const pager = usePager(plan.stu, 15, scope)
  const withStudents = scope === 'students'
  const cnt = (k: StudentType) => plan.stu.filter((x) => x.s.type === k).length
  const cntSt = (k: StudentPlanStatus, t?: StudentType) =>
    plan.stu.filter((x) => x.st === k && (!t || x.s.type === t)).length
  const survey = (k: string) => d.students.filter((s) => s.active && s.type === 'cont' && s.renew === k)
  const codes = [...new Set(plan.map.map((m) => m.code))]
  const noTeacher = draft.filter((c) => !c.teacher).length

  /** 有填時段志願序、已經排過的學生；fullN＝志願都排不進去的 */
  const ranked = plan.stu.filter((x) => x.st === '自動分配' && x.s.prefs.length && !to[x.s.id])
  const fullN = ranked.filter((x) => x.full).length

  /** 還沒確認的回流生、未回覆續讀的學生 */
  const unsure = plan.stu.filter((x) => x.to !== '—' && x.st !== '自動分配' && x.st !== '不續讀')
  const openStudent = (x: (typeof plan.stu)[number]) => {
    const ask = unsure.includes(x)
    openModal({
      title: ask ? '確認學生分配' : '調整學生分配',
      cls: 'sm',
      raw: true,
      body: (
        <StudentForm
          x={x}
          codes={codes}
          ask={ask}
          onSave={(v) => {
            set({ to: v === x.to ? to : { ...to, [x.s.id]: v }, ok: ask ? [...ok, x.s.id] : ok })
            toast(ask ? `${x.s.zh} 已確認分配到 ${v}` : `${x.s.zh} 改分配到 ${v}`)
          }}
        />
      ),
    })
  }
  const confirmAll = async () => {
    const yes = await confirmBox({
      title: '全部確認分配',
      okText: `確認 ${unsure.length} 位`,
      msg: `${unsure.length} 位待確認的學生會依目前的分配結果排進下一季，之後仍可個別調整。`,
    })
    if (!yes) return
    set({ ok: [...ok, ...unsure.map((x) => x.s.id)] })
    toast(`已確認 ${unsure.length} 位學生的分配`)
  }
  /** 這門課換成這位老師、這間教室會有哪些衝堂 */
  const clashes = (id: string, v: { teacher: string; room: string }) =>
    make({ ...over, [id]: v })
      .cf.filter((x) => [x.a.id, x.b.id].includes('N' + id))
      .map(conflictLabel)
  const openClass = (c: Course) => {
    const id = c.id.slice(1)
    openModal({
      title: `調整 ${c.code} 的教師與教室`,
      cls: 'sm',
      raw: true,
      body: (
        <ClassForm
          c={c}
          clashes={(v) => clashes(id, v)}
          onSave={(v) => {
            set({ over: { ...over, [id]: v } })
            toast(`${c.code} 已改為 ${d.tName(v.teacher)}・${d.rName(v.room)}`)
          }}
        />
      ),
    })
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
        from: d.term,
        to: next.id,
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
              <select className="in" id="ntFrom" value={d.term} onChange={(e) => showTerm(d, e.target.value)}>
                <Options items={sources.map((t) => [t.id, termLabel(d.terms, t, d.today)] as const)} />
              </select>
            </div>
            <div className="fld">
              <label htmlFor="ntTo">目標季別：</label>
              <select className="in" id="ntTo" value={next.id} onChange={(e) => onTarget(e.target.value)}>
                <Options items={targets.map((t) => [t.id, termLabel(d.terms, t, d.today)] as const)} />
              </select>
            </div>
          </div>
          {published ? (
            <div className="note blue" style={{ marginTop: 16 }}>
              <Icon n="check" c="#28737d" />
              <div>
                <b>
                  {next.id}已經由{d.term}發佈過
                </b>
                <br />
                要調整請到課程管理。要排下一季，請改選來源季別。
                <div className="row" style={{ marginTop: 8, gap: 10 }}>
                  <button
                    type="button"
                    className="btn sm blue"
                    onClick={() => {
                      showTerm(d, next.id)
                      nav('/courses')
                    }}
                  >
                    到{next.id}的課程管理
                  </button>
                  {sources.some((t) => t.id === next.id) && (
                    <button type="button" className="btn sm ol2" onClick={() => showTerm(d, next.id)}>
                      改從{next.id}繼續往下排
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            had.length > 0 && (
              <div className="note amb" style={{ marginTop: 16 }}>
                <Icon n="info" c="#b7770f" />
                <div>
                  {next.id}已經有 <b>{had.length} 門課</b>，發佈後會保留，並加入這次產生的班別。
                </div>
              </div>
            )
          )}
          <h3 style={{ marginTop: 26 }}>續讀調查</h3>
          <div className="box svy">
            <dl>
              {(['確定續讀', '未回覆', '不續讀'] as const).map((k) => (
                <div key={k}>
                  <dt data-en={k === '未回覆' ? 'No reply' : undefined}>{k}</dt>
                  <dd>
                    <b>{survey(k).length}</b> 位
                  </dd>
                </div>
              ))}
              <div>
                <dt>已填時段志願</dt>
                <dd>
                  <b>{d.students.filter((s) => s.active && s.prefs.length > 0).length}</b> 位
                </dd>
              </div>
            </dl>
            {!d.locked && (
              <button type="button" className="btn sm ol2" onClick={() => nav('/reports/import?type=renew')}>
                <Icon n="importFile" /> 匯入續讀調查結果
              </button>
            )}
            <p className="small muted">
              每一季各自匯入：先匯入{d.term}舊生的續讀意願和時段志願序，系統排完舊生後，再到{next.id}分批匯入新生。
            </p>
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
              <Icon n="sort" c="#28737d" />
              <span>
                填了<b data-en=" slot preferences ">時段志願序</b>
                的學生依志願排：先排完所有人的第一志願，額滿的再看第二志願；原班學生優先，其餘依報名時間先後。沒填就保留原時段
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
            <button type="button" className="btn big pri" disabled={published} onClick={() => go(2)}>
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
          {withStudents && ranked.length > 0 && (
            <div className={'note ' + (fullN ? 'amb' : 'blue')} style={{ marginBottom: 16 }}>
              <Icon n={fullN ? 'info' : 'check'} c={fullN ? '#b7770f' : '#28737d'} />
              <div>
                {ranked.length} 位學生依時段志願序分配：
                {[1, 2, 3, 4]
                  .map((r) => [r, ranked.filter((x) => x.rank === r).length] as const)
                  .filter(([, n]) => n)
                  .map(([r, n]) => `第 ${r} 志願 ${n} 位`)
                  .join('、')}
                {fullN > 0 && (
                  <>
                    。<b>{fullN} 位志願時段都額滿</b>，請在下方改排其他班，或發佈後加開班級
                  </>
                )}
                。
              </div>
            </div>
          )}
          <h3>班別升級對照</h3>
          <div className="scroll">
            <table className="tbl z nw">
              <thead>
                <tr>
                  <th>來源課程／級數</th>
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
          <div className="row hrow">
            <h3>學生分配預覽</h3>
            {withStudents && unsure.length > 0 && (
              <button type="button" className="btn sm ol2 right" onClick={confirmAll}>
                <Icon n="check" /> 全部確認（{unsure.length} 位待確認）
              </button>
            )}
          </div>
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
                  <th>操作</th>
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
                      <b>{x.to}</b>
                    </td>
                    <td>
                      <span
                        className={'pill ' + (x.full ? 'p-amb' : (PILL[x.st] ?? 'p-amb'))}
                        style={{ fontSize: 12.5 }}
                      >
                        {x.full
                          ? '額滿待安排'
                          : x.rank
                            ? `第 ${x.rank} 志願`
                            : x.st === '自動分配' && ok.includes(x.s.id)
                              ? '已確認'
                              : x.st}
                      </span>
                    </td>
                    <td>
                      {withStudents && x.to !== '—' && (
                        <button
                          type="button"
                          className={'btn xs ' + (unsure.includes(x) ? 'ed' : 'vw')}
                          onClick={() => openStudent(x)}
                        >
                          <Icon n={unsure.includes(x) ? 'check' : 'pencil'} />{' '}
                          {unsure.includes(x) ? '確認分配' : '調整'}
                        </button>
                      )}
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
                <Codes>{cf.map(conflictLabel).join('；')}</Codes>，請按下表的「調整」換教室或教師。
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
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {draft.map((c) => {
                  const bad = (k: Conflict['kind']) =>
                    cf.some((x) => x.kind === k && (x.a.id === c.id || x.b.id === c.id))
                  const hit = bad('教師重複') || bad('教室重複')
                  return (
                    <tr key={c.id}>
                      <td>
                        <b>{courseNo(c.level, c.slot, c.sec)}</b> {c.name}／{c.code}
                      </td>
                      <td>{timeLabel(c)}</td>
                      <td className={bad('教師重複') ? 'cfx' : ''}>
                        {c.teacher ? d.tName(c.teacher) : <span className="muted">待指派</span>}
                      </td>
                      <td className={bad('教室重複') ? 'cfx' : ''}>{c.room}</td>
                      <td>{withStudents ? c.students.length : '—'}</td>
                      <td>
                        <button
                          type="button"
                          className={'btn xs ' + (hit || !c.teacher ? 'ed' : 'vw')}
                          onClick={() => openClass(c)}
                        >
                          <Icon n="pencil" /> {hit ? '排除衝堂' : c.teacher ? '調整' : '指派教師'}
                        </button>
                      </td>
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
            已產生 {plan.map.length} 個班別；確定續讀的延續生已自動分配，回流生 {cnt('ret')} 位待老師確認，新生{' '}
            {cnt('new')} 位已送智慧分班。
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
                [`查看${next.id}課表`, '/calendar', 'ol'],
                ['前往智慧分班', '/students?wait=1', 'ol'],
                ['匯入新生名單', '/reports/import?type=students', 'pri'],
              ] as const
            ).map(([l, url, cls]) => (
              <button
                key={url}
                type="button"
                className={'btn ' + cls}
                onClick={() => {
                  showTerm(d, next.id)
                  nav(url)
                }}
              >
                {l}
              </button>
            ))}
          </div>
          <p className="small muted" style={{ marginTop: 18 }}>
            新生可以分好幾批匯入，判定級數後在學生管理按「自動編班」，就會排進剩下的名額。
            <br />
            {next.id}已經自成一季，之後的調整不會影響{d.term}。
            {targets.length > 1 && (
              <>
                <br />
                要接著排再下一季，等{next.id}的續讀調查結束後，把來源季別改成{next.id}就可以。
              </>
            )}
          </p>
        </div>
      )}
    </Panel>
  )
}
