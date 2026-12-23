// 學生管理：學生名單與判定、時段意願與開班、學生換時段申請；遊學團另外以團為單位顯示
import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { LEVELS, NATIONALITIES, STUDENT_SORTS, STUDENT_TYPES, type Student, type StudentType } from '@sched/shared'
import { api } from '../../lib/api'
import { run, useData, usePatch, withTerm } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { toast } from '../../ui/store'
import { Tabs } from '../../ui/Tabs'
import { openNotesModal } from '../builder/BuilderModals'
import { hasLevel, LvChip, Options, SearchBox, sortStudents, TypeChip, usePager } from '../common'
import { FilterPanel } from '../courses/CoursesPage'
import { openBatchLevel } from './levels'
import { PlanView } from './PlanView'
import { RequestsView } from './RequestsView'
import { openStudentAdd } from './StudentAdd'
import { openStudentEdit } from './StudentEdit'
import { TourStudents } from './TourStudents'

const TYPES = Object.keys(STUDENT_TYPES) as StudentType[]

export default function StudentsPage() {
  const d = useData()
  const nav = useNavigate()
  const { tab = 'list' } = useParams()
  if (d.program === 'tour') return <TourStudents />
  const pending = d.requests.filter((r) => r.status === '待審核').length
  const at = tab === 'compare' || tab === 'requests' ? tab : 'list'
  const tabs = (
    <Tabs
      value={at}
      onPick={(k) => nav(k === 'list' ? '/students' : '/students/' + k)}
      items={[
        ['list', '學生名單'],
        ['compare', '時段意願與開班'],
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
            (!q || (s.zh + s.en + s.id).toLowerCase().includes(q.toLowerCase())),
        ),
        d.settings,
      ),
    [d, f, q], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const inactive = d.students.filter((s) => !s.active)
  const p = usePager(list, 9, JSON.stringify(f) + q)
  const ids = p.items.map((s) => s.id)
  const allOn = ids.length > 0 && ids.every((id) => sel.has(id))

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
          <button className="btn sm ol" style={{ minWidth: 0 }} id="sImp" onClick={() => nav('/reports/import')}>
            <Icon n="importFile" /> 匯入學生成績
          </button>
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
          <div className="right qbox">
            <SearchBox id="sQ" value={q} onChange={setQ} placeholder="請輸入姓名/學號搜尋" />
          </div>
        </div>
        <div className="row" style={{ marginBottom: 16 }}>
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
            全選
          </label>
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
        <div className="grid3 stugrid">
          {p.items.map((s) => (
            <div key={s.id} className={'card stu ' + STUDENT_TYPES[s.type].cls + (s.forced ? ' forced' : '')}>
              <div className="row stuh">
                <input
                  type="checkbox"
                  checked={sel.has(s.id)}
                  aria-label={'選取 ' + s.zh}
                  onChange={(e) => {
                    const n = new Set(sel)
                    if (e.target.checked) n.add(s.id)
                    else n.delete(s.id)
                    setSel(n)
                  }}
                />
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
                  <span
                    className={'pill ' + (s.judge === '判定完成' ? 'p-ok' : s.judge === '已同步' ? 'p-blue' : 'p-amb')}
                  >
                    {s.judge}
                  </span>
                </div>
              </div>
              {(s.forced || s.notes.length > 0) && (
                <div className="flags row">
                  {s.forced && (
                    <span className="chip red">
                      <Icon n="flag" /> 必排：{s.forced.slot.split('（')[0]}
                    </span>
                  )}
                  {s.notes.length > 0 && (
                    <button
                      className="chip amb"
                      style={{ cursor: 'pointer' }}
                      onClick={() => openNotesModal(s.id, s.zh)}
                    >
                      <Icon n="notes" /> 備註 {s.notes.length} 筆
                    </button>
                  )}
                </div>
              )}
              <div className="row stub">
                <button className="btn sm olo" onClick={() => openStudentEdit(s.id)}>
                  <Icon n="pencil" /> 編輯級數
                </button>
                <button
                  className="btn sm olb"
                  disabled={s.judge === '已同步'}
                  onClick={async () => {
                    if (!hasLevel(s.level)) return toast(`${s.zh} 還沒判定級數，判定後才能同步`)
                    const r = await post('/students/sync', { ids: [s.id] })
                    if (!r) return
                    patch.students(r.students)
                    toast(`已同步 ${s.zh} 的判定結果`)
                  }}
                >
                  <Icon n="syncFile" /> {s.judge === '已同步' ? '已同步' : '同步至系統'}
                </button>
              </div>
            </div>
          ))}
          {!p.items.length && <p className="muted">沒有符合條件的學生</p>}
        </div>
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
