// 學生管理：學生名單與判定、時段意願與開班、學生換時段申請；遊學團另外以團為單位顯示
import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  fillSeats,
  levelName,
  LEVELS,
  NATIONALITIES,
  STUDENT_SORTS,
  STUDENT_TYPES,
  type Course,
  type Student,
  type StudentType,
} from '@sched/shared'
import { api } from '../../lib/api'
import { run, useData, usePatch, withTerm } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { alertBox, confirmBox, toast } from '../../ui/store'
import { Tabs } from '../../ui/Tabs'
import { PER, useListView } from '../../ui/ViewSwitch'
import { openNotesModal } from '../builder/BuilderModals'
import { hasLevel, LvChip, Options, SearchBox, sortStudents, TypeChip, usePager } from '../common'
import { FilterPanel } from '../courses/CoursesPage'
import { openBatchLevel } from './levels'
import { PlanView } from './PlanView'
import { RequestsView } from './RequestsView'
import { openStudentAdd } from './StudentAdd'
import { openStudentEdit } from './StudentEdit'
import { TourStudents } from './TourStudents'
import { found } from '../../lib/search'

const TYPES = Object.keys(STUDENT_TYPES) as StudentType[]

export default function StudentsPage() {
  const d = useData()
  const nav = useNavigate()
  const { tab = 'list' } = useParams()
  if (d.program === 'tour') return <TourStudents />
  const pending = d.requests.filter((r) => r.status === '待審核').length
  /** 已結束的季別只留名單，不再規劃開班 */
  const at = (tab === 'compare' && !d.locked) || tab === 'requests' ? tab : 'list'
  const tabs = (
    <Tabs
      value={at}
      onPick={(k) => nav(k === 'list' ? '/students' : '/students/' + k)}
      items={[
        ['list', '學生名單'],
        ...(d.locked ? [] : [['compare', '時段意願與開班'] as const]),
        [
          'requests',
          <>
            學生換時段申請
            {pending > 0 && <span className="tab-badge">{pending}</span>}
          </>,
        ],
      ]}
    />
  )
  if (at === 'list') return <StudentList tabs={tabs} />
  return (
    <div className="panel">
      {tabs}
      {at === 'compare' ? <PlanView /> : <RequestsView />}
    </div>
  )
}

function StudentList({ tabs }: { tabs: ReactNode }) {
  const d = useData()
  const patch = usePatch()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const empty = { sug: '', fin: '', judge: '全部狀態', nat: '全部', cls: '' }
  // 從通知「等待判定級數」點進來時，直接篩出還沒判定的
  const init = params.get('wait') ? { ...empty, fin: 'none' } : empty
  const [draft, setDraft] = useState(init)
  const [f, setF] = useState(init)
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const post = (url: string, data?: object) =>
    run(api.post<{ count: number; students: Student[] }>(withTerm(url, d.term), data))

  const clsOf = (s: Student) => d.studentCourses(s.id).map((c) => c.code)
  const coursesOf = (s: Student) => [...new Set(d.studentCourses(s.id).map((c) => c.name))].join('、')
  const list = useMemo(
    () =>
      sortStudents(
        d.students.filter(
          (s) =>
            s.active &&
            (!f.sug || s.sug === f.sug) &&
            (!f.fin || (f.fin === 'none' ? !hasLevel(s.level) : s.level === f.fin)) &&
            (f.judge === '全部狀態' || s.judge === f.judge) &&
            (f.nat === '全部' || s.nat === f.nat) &&
            (!f.cls || clsOf(s).includes(f.cls)) &&
            found(q, s.zh, s.en, s.id),
        ),
        d.settings,
      ),
    [d, f, q], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const inactive = d.students.filter((s) => !s.active)
  const { view, switcher } = useListView('students')
  const p = usePager(list, PER[view], JSON.stringify(f) + q, switcher)
  const ids = p.items.map((s) => s.id)
  const allOn = ids.length > 0 && ids.every((id) => sel.has(id))
  const pick = (id: string, on: boolean) => {
    const n = new Set(sel)
    if (on) n.add(id)
    else n.delete(id)
    setSel(n)
  }
  const sync = async (s: Student) => {
    if (!hasLevel(s.level)) return toast(`${s.zh} 還沒判定級數，判定後才能同步`)
    const ok = await confirmBox({
      title: '同步判定結果',
      okText: '確認同步',
      msg: `將 ${s.zh}（${levelName(s.level)}）的判定結果同步至系統。`,
    })
    if (!ok) return
    const r = await post('/students/sync', { ids: [s.id] })
    if (!r) return
    patch.students(r.students)
    toast(`已同步 ${s.zh} 的判定結果`)
  }

  /** 還沒編班的學生排進剩下的名額：先看會排到哪裡，確認才寫入 */
  const place = async () => {
    const r = fillSeats(d.courses, d.students, d.rooms, d.term)
    const rest = [
      r.none.length && `${r.none.length} 位沒有同級數、同時段的名額，要加開班級或改時段`,
      r.ungraded && `${r.ungraded} 位還沒判定級數`,
    ].filter((x): x is string => !!x)
    /** 一項一項顯示，英文版才翻得到 */
    const why = rest.map((x, i) => (
      <Fragment key={x}>
        {i > 0 && '；'}
        <span>{x}</span>
      </Fragment>
    ))
    if (!r.added.length)
      return alertBox('自動編班', rest.length ? <>目前沒有可以排入的學生：{why}。</> : '所有學生都已經編班。')
    const by = new Map<string, number>()
    for (const { course } of r.added) by.set(course.code, (by.get(course.code) ?? 0) + 1)
    const ok = await confirmBox({
      title: '自動編班',
      okText: `排入 ${r.added.length} 位`,
      msg: (
        <>
          {r.added.length} 位未編班的學生會依級數、編號時段和報名先後，排進還有名額的班：
          <br />
          <b>{[...by].map(([code, n]) => `${code}（${n} 位）`).join('、')}</b>
          {rest.length > 0 && (
            <>
              <br />
              <span className="muted">不會排入：{why}。</span>
            </>
          )}
        </>
      ),
    })
    if (!ok) return
    const x = await run(
      api.post<{ count: number; none: number; courses: Course[] }>(withTerm('/students/place', d.term)),
    )
    if (!x) return
    patch.courses(x.courses)
    toast(`已將 ${x.count} 位學生排進班級${x.none ? `，另有 ${x.none} 位沒有名額` : ''}`)
  }

  const classes = [...new Set(d.list.filter((c) => c.type !== '選修').map((c) => c.code))].sort()
  return (
    <>
      <FilterPanel
        title="智慧分班與判定控制中心"
        onApply={() => setF(draft)}
        onClear={() => {
          setDraft(empty)
          setF(empty)
          setQ('')
        }}
        fields={[
          ['班別梯次', <input className="in" value={d.term} readOnly title="依上方選擇的季別" aria-label="班別梯次" />],
          [
            '系統建議級數',
            <select
              className="in"
              id="sfSug"
              value={draft.sug}
              onChange={(e) => setDraft({ ...draft, sug: e.target.value })}
            >
              <Options placeholder="請選擇建議級數" items={LEVELS} />
            </select>,
          ],
          [
            '分班小組判定級數',
            <select
              className="in"
              id="sfFin"
              value={draft.fin}
              onChange={(e) => setDraft({ ...draft, fin: e.target.value })}
            >
              <Options placeholder="請選擇判定級數" items={[...LEVELS, ['none', '尚未判定'] as const]} />
            </select>,
          ],
          [
            '判定狀態篩選',
            <select
              className="in"
              id="sfJ"
              value={draft.judge}
              onChange={(e) => setDraft({ ...draft, judge: e.target.value })}
            >
              <Options items={['全部狀態', '判定完成', '已同步', '待判定', '尚未判定']} />
            </select>,
          ],
          [
            '國籍',
            <select
              className="in"
              id="sfNa"
              value={draft.nat}
              onChange={(e) => setDraft({ ...draft, nat: e.target.value })}
            >
              <Options items={['全部', ...NATIONALITIES]} />
            </select>,
          ],
          [
            '班別',
            <select
              className="in"
              id="sfCl"
              value={draft.cls}
              onChange={(e) => setDraft({ ...draft, cls: e.target.value })}
            >
              <Options placeholder="全部班別" items={classes} />
            </select>,
          ],
        ]}
      />
      <div className="panel">
        {tabs}
        <div className="row" style={{ marginBottom: 12 }}>
          {!d.locked && (
            <>
              <button
                className="btn sm blue"
                id="sSync"
                onClick={async () => {
                  const wait = d.students.filter((s) => s.active && !hasLevel(s.level)).length
                  const r = await post('/students/sync')
                  if (!r) return
                  patch.students(r.students)
                  toast(
                    r.count
                      ? `已同步 ${r.count} 位判定完成的學生${wait ? `，另有 ${wait} 位待判定` : ''}`
                      : wait
                        ? `沒有需要同步的學生，還有 ${wait} 位待判定`
                        : '全部學生都已同步',
                  )
                }}
              >
                <Icon n="syncFile" /> 一鍵同步
              </button>
              <button
                className="btn sm ol"
                style={{ minWidth: 0 }}
                id="sImp"
                onClick={() => nav('/reports/import?type=scores')}
              >
                <Icon n="importFile" /> 匯入學生成績
              </button>
              {d.can('admin') && (
                <button className="btn sm ol" style={{ minWidth: 0 }} id="sPlace" onClick={place}>
                  <Icon n="seed" /> 自動編班
                </button>
              )}
              <button
                className="btn sm pri"
                id="sAi"
                onClick={async () => {
                  const r = await post('/students/judge')
                  if (r) {
                    patch.students(r.students)
                    toast(
                      r.count
                        ? `已為 ${r.count} 位學生產生系統建議級數，請由分班小組完成判定`
                        : '所有學生都已經有系統建議級數',
                    )
                  }
                }}
              >
                <Icon n="robot" /> 執行智慧判定
              </button>
              <button
                className="btn sm olo"
                id="sBatch"
                onClick={() => openBatchLevel([...sel].filter(d.sById), () => setSel(new Set()))}
              >
                <Icon n="pencil" /> 批次修改判定級數
              </button>
              <button className="btn sm pri" id="sAdd" onClick={openStudentAdd}>
                <Icon n="userPlus" /> 新增學生
              </button>
            </>
          )}
          <div className="right qbox">
            <SearchBox id="sQ" value={q} onChange={setQ} placeholder="請輸入姓名/學號搜尋" />
          </div>
        </div>
        <div className="row" style={{ marginBottom: 16 }}>
          {!d.locked && (
            <>
              <label className="cb" style={{ fontSize: 17, fontWeight: 700 }}>
                <input
                  type="checkbox"
                  id="sAll"
                  style={{ width: 22, height: 22 }}
                  checked={allOn}
                  onChange={(e) => {
                    const n = new Set(sel)
                    ids.forEach((id) => (e.target.checked ? n.add(id) : n.delete(id)))
                    setSel(n)
                  }}
                />{' '}
                本頁全選
              </label>
              <span className="selbar">
                <span className={sel.size ? undefined : 'muted'}>已勾選 {sel.size} 位</span>
                {sel.size > 0 && (
                  <button type="button" className="btn xs vw" id="sNone" onClick={() => setSel(new Set())}>
                    取消勾選
                  </button>
                )}
              </span>
            </>
          )}
          <div className="legend right">
            {TYPES.map((k) => (
              <span key={k}>
                <i className="sw" style={{ background: STUDENT_TYPES[k].color }} />
                {STUDENT_TYPES[k].label}
              </span>
            ))}
            <span className="muted">（依「{STUDENT_SORTS[d.settings.sort]}」排序）</span>
          </div>
        </div>
        {!p.items.length ? (
          <p className="muted">沒有符合條件的學生</p>
        ) : view === 'list' ? (
          <StudentTable list={p.items} clsOf={clsOf} coursesOf={coursesOf} sel={sel} onSel={pick} onSync={sync} />
        ) : (
          <div className="grid3 stugrid">
            {p.items.map((s) => (
              <StudentCard key={s.id} s={s} on={sel.has(s.id)} onSel={pick} onSync={sync} />
            ))}
          </div>
        )}
        {p.bar}
        {inactive.length > 0 && (
          <details style={{ marginTop: 18 }}>
            <summary className="small" style={{ cursor: 'pointer' }}>
              已停用的學生（{inactive.length}）
            </summary>
            <div className="row" style={{ gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
              {inactive.map((s) => (
                <button key={s.id} className="btn xs ol" onClick={() => openStudentEdit(s.id)}>
                  {s.zh} / {s.en}
                </button>
              ))}
            </div>
          </details>
        )}
      </div>
    </>
  )
}

type RowProps = { onSel: (id: string, on: boolean) => void; onSync: (s: Student) => void }
const judgeCls = (s: Student) => (s.judge === '判定完成' ? 'p-ok' : s.judge === '已同步' ? 'p-blue' : 'p-amb')

/** 必排時段、備註筆數 */
function Flags({ s }: { s: Student }) {
  return (
    <>
      {s.forced && (
        <span className="chip red">
          <Icon n="flag" /> 必排：{s.forced.slot.split('（')[0]}
        </span>
      )}
      {s.notes.length > 0 && (
        <button className="chip amb" style={{ cursor: 'pointer' }} onClick={() => openNotesModal(s.id, s.zh)}>
          <Icon n="notes" /> 備註 {s.notes.length} 筆
        </button>
      )}
    </>
  )
}

/** 清單：只放常用來比較的資料，測驗成績、學習歷程在「編輯級數」裡看 */
function StudentTable({
  list,
  clsOf,
  coursesOf,
  sel,
  onSel,
  onSync,
}: RowProps & {
  list: Student[]
  clsOf: (s: Student) => string[]
  coursesOf: (s: Student) => string
  sel: Set<string>
}) {
  const { locked } = useData()
  return (
    <div className="scroll">
      <table className="tbl z ltbl" id="sTable">
        <thead>
          <tr>
            {!locked && (
              <th>
                <span className="vh">勾選</span>
              </th>
            )}
            <th>姓名</th>
            <th>學號</th>
            <th>國籍</th>
            <th>類型</th>
            <th>班別</th>
            <th>系統建議</th>
            <th>分班小組判定</th>
            <th>判定狀態</th>
            <th>必排／備註</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          {list.map((s) => (
            <tr key={s.id} className={sel.has(s.id) ? 'on' : undefined}>
              {!locked && (
                <td>
                  <input
                    type="checkbox"
                    checked={sel.has(s.id)}
                    aria-label={'選取 ' + s.zh}
                    onChange={(e) => onSel(s.id, e.target.checked)}
                  />
                </td>
              )}
              <td>
                <b>{s.zh}</b>
                <span className="nm2">{s.en}</span>
              </td>
              <td className="mono">{s.id}</td>
              <td>{s.nat}</td>
              <td>
                <TypeChip s={s} />
              </td>
              <td>
                {clsOf(s).join('、') || <span className="muted">未編班</span>}
                <span className="nm2">{coursesOf(s)}</span>
              </td>
              <td>
                <LvChip l={s.sug} />
              </td>
              <td>
                <LvChip l={s.level} />
              </td>
              <td>
                <span className={'pill ' + judgeCls(s)}>{s.judge}</span>
              </td>
              <td>
                {s.forced || s.notes.length ? (
                  <div className="flags">
                    <Flags s={s} />
                  </div>
                ) : (
                  <span className="muted">—</span>
                )}
              </td>
              <td>
                <div className="ops">
                  <button className="btn xs olo" onClick={() => openStudentEdit(s.id)}>
                    <Icon n={locked ? 'eye' : 'pencil'} /> {locked ? '查看' : '編輯級數'}
                  </button>
                  {!locked && (
                    <button className="btn xs olb" disabled={s.judge === '已同步'} onClick={() => onSync(s)}>
                      <Icon n="syncFile" /> {s.judge === '已同步' ? '已同步' : '同步'}
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function StudentCard({ s, on, onSel, onSync }: RowProps & { s: Student; on: boolean }) {
  const { locked, studentCourses } = useData()
  const cls = studentCourses(s.id).map((c) => `${c.code} ${c.name}`)
  return (
    <div className={'card stu ' + STUDENT_TYPES[s.type].cls + (s.forced ? ' forced' : '')}>
      <div className="row stuh">
        {!locked && (
          <input
            type="checkbox"
            checked={on}
            aria-label={'選取 ' + s.zh}
            onChange={(e) => onSel(s.id, e.target.checked)}
          />
        )}
        <TypeChip s={s} />
      </div>
      <div className="kv">
        <span>學生姓名 :</span>
        <div>
          {s.zh} / {s.en}
        </div>
        <span>學號 :</span>
        <div>{s.id}</div>
        <span>國籍 :</span>
        <div>{s.nat}</div>
        <span>班別 :</span>
        <div>{cls.join('、') || <span className="muted">未編班</span>}</div>
        <span>系統建議級數 :</span>
        <div>
          <LvChip l={s.sug} />
        </div>
        <span>分班小組判定級數 :</span>
        <div>
          <LvChip l={s.level} />
        </div>
        <span>判定狀態 :</span>
        <div>
          <span className={'pill ' + judgeCls(s)}>{s.judge}</span>
        </div>
      </div>
      {(s.forced || s.notes.length > 0) && (
        <div className="flags row">
          <Flags s={s} />
        </div>
      )}
      <div className="row stub">
        <button className="btn sm olo" onClick={() => openStudentEdit(s.id)}>
          <Icon n={locked ? 'eye' : 'pencil'} /> {locked ? '查看' : '編輯級數'}
        </button>
        {!locked && (
          <button className="btn sm olb" disabled={s.judge === '已同步'} onClick={() => onSync(s)}>
            <Icon n="syncFile" /> {s.judge === '已同步' ? '已同步' : '同步至系統'}
          </button>
        )}
      </div>
    </div>
  )
}
