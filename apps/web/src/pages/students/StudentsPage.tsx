import { RequestsView } from './RequestsView'
import { useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  LEVELS,
  NATIONALITIES,
  SLOT_CODES,
  SPECIAL_STATUSES,
  STUDENT_SORTS,
  STUDENT_TYPES,
  studentCreateSchema,
  TERM,
  type Settings,
  type Student,
  type StudentType,
} from '@sched/shared'
import { api } from '../../lib/api'
import { run, useData, usePatch } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { closeModal, openModal, toast } from '../../ui/store'
import { openNotesModal } from '../builder/BuilderModals'
import { hasLevel, LvChip, Options, sortStudents, TypeChip, usePager } from '../common'
import { FilterPanel } from '../courses/CoursesPage'
import { openStudentEdit } from './StudentEdit'

const TYPES: StudentType[] = ['new', 'cont', 'ret']
const DECISIONS = ['尚未決定', '開 1 班', '開 2 班', '開 3 班（A1/A2/A3）', '與其他時段合併', '不開班']

function BatchLevel({ ids, onDone }: { ids: string[]; onDone: (s: Student[]) => void }) {
  const [lv, setLv] = useState('A')
  return (
    <>
      <div className="mb">
        <p>已選 {ids.length} 位學生，將老師最終判定級數統一修改為：</p>
        <select className="in" id="bl" value={lv} onChange={(e) => setLv(e.target.value)} aria-label="級數">
          <Options items={LEVELS} />
        </select>
      </div>
      <div className="mf">
        <button
          className="btn big ok"
          id="blOk"
          onClick={async () => {
            const r = await run(api.post<{ students: Student[] }>('/students/batch-level', { ids, level: lv }))
            if (!r) return
            closeModal()
            onDone(r.students)
            toast(`已批次修改 ${ids.length} 位學生為 ${lv} 級`)
          }}
        >
          <Icon n="save" /> 確認修改
        </button>
        <button className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回
        </button>
      </div>
    </>
  )
}

function AddStudent({ onDone }: { onDone: (s: Student[]) => void }) {
  const [v, setV] = useState({
    zh: '',
    en: '',
    nat: NATIONALITIES[0] as string,
    code: '111',
    special: SPECIAL_STATUSES[0] as string,
  })
  const [err, setErr] = useState<Record<string, string>>({})
  return (
    <>
      <div className="mb">
        <div className="grid2">
          <div className="fld">
            <label htmlFor="naZh">中文姓名：</label>
            <input
              className={'in' + (err.zh ? ' bad' : '')}
              id="naZh"
              value={v.zh}
              maxLength={16}
              onChange={(e) => setV({ ...v, zh: e.target.value })}
            />
          </div>
          <div className="fld">
            <label htmlFor="naEn">英文姓名：</label>
            <input
              className={'in' + (err.en ? ' bad' : '')}
              id="naEn"
              value={v.en}
              maxLength={32}
              onChange={(e) => setV({ ...v, en: e.target.value })}
            />
          </div>
          <div className="fld">
            <label htmlFor="naNat">國籍：</label>
            <select className="in" id="naNat" value={v.nat} onChange={(e) => setV({ ...v, nat: e.target.value })}>
              <Options items={NATIONALITIES} />
            </select>
          </div>
          <div className="fld">
            <label htmlFor="naCode">編號時段：</label>
            <select className="in" id="naCode" value={v.code} onChange={(e) => setV({ ...v, code: e.target.value })}>
              <Options items={Object.entries(SLOT_CODES).map(([k, x]) => [k, k + '　' + x] as const)} />
            </select>
          </div>
          <div className="fld">
            <label htmlFor="naSp">特殊身分：</label>
            <select
              className="in"
              id="naSp"
              value={v.special}
              onChange={(e) => setV({ ...v, special: e.target.value })}
            >
              <Options items={SPECIAL_STATUSES} />
            </select>
          </div>
          <div className="fld">
            <label>入學季度：</label>
            <select className="in" aria-label="入學季度">
              <option>115年秋季班</option>
            </select>
          </div>
        </div>
        <div className="note blue" style={{ marginTop: 14 }}>
          <Icon n="shield" c="#4a5b66" />
          <div>不需填寫護照／居留證號碼。</div>
        </div>
      </div>
      <div className="mf">
        <button
          className="btn big pri"
          id="naGo"
          onClick={async () => {
            const r0 = studentCreateSchema.safeParse(v)
            if (!r0.success) {
              const e: Record<string, string> = {}
              for (const i of r0.error.issues) e[String(i.path[0])] ??= i.message
              setErr(e)
              return toast('請輸入中英文姓名')
            }
            const r = await run(api.post<{ students: Student[] }>('/students', r0.data))
            if (!r) return
            closeModal()
            onDone(r.students)
            toast('已新增學生 ' + v.zh)
          }}
        >
          <Icon n="save" /> 新增
        </button>
        <button className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回取消
        </button>
      </div>
    </>
  )
}

function CompareView() {
  const d = useData()
  const patch = usePatch()
  const [dec, setDec] = useState<Record<string, string>>(() => ({
    ...((d.settings.openDecisions as Record<string, string>) ?? {}),
  }))
  const [pick, setPick] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const rows = Object.entries(SLOT_CODES).map(([k, v]) => {
    const nw = d.students.filter((s) => s.active && s.code === k && s.type === 'new')
    const od = d.students.filter((s) => s.active && s.code === k && s.type !== 'new')
    return { k, v, nw, od, tot: nw.length + od.length }
  })
  const mx = Math.max(1, ...rows.map((r) => r.tot))
  const sug = (n: number) => (n === 0 ? '不開班' : n <= 12 ? '開 1 班' : n <= 25 ? '開 2 班' : '開 3 班')
  const isAdmin = d.me.role === 'admin'
  const tb = (l: Student[]) => (
    <table className="tbl z">
      <thead>
        <tr>
          <th>中文姓名</th>
          <th>英文姓名</th>
          <th>國籍</th>
          <th>級數</th>
          <th>報名時間</th>
          <th>類型</th>
        </tr>
      </thead>
      <tbody>
        {l.length ? (
          l.map((s) => (
            <tr key={s.id}>
              <td>{s.zh}</td>
              <td>{s.en}</td>
              <td>{s.nat}</td>
              <td>{hasLevel(s.level) ? s.level + '級' : '待分級'}</td>
              <td className="small">{s.enroll}</td>
              <td>
                <TypeChip s={s} />
              </td>
            </tr>
          ))
        ) : (
          <tr>
            <td colSpan={6} className="muted">
              無
            </td>
          </tr>
        )}
      </tbody>
    </table>
  )
  const sel = pick ? rows.find((r) => r.k === pick) : null
  return (
    <>
      <div className="note blue" style={{ marginBottom: 18 }}>
        <Icon n="info" c="#4a5b66" />
        <div>
          新生與舊生（延續生＋回流生）的時段意願分開統計，由<b>老師統一決定</b>
          各時段是否開班與開幾班；可點「查看名單」比對兩邊學生資料。
        </div>
      </div>
      <div className="scroll">
        <table className="tbl">
          <thead>
            <tr>
              <th>編號時段</th>
              <th>時段說明</th>
              <th style={{ textAlign: 'right' }}>新生</th>
              <th style={{ textAlign: 'right' }}>舊生</th>
              <th style={{ minWidth: 220 }}>意願分布</th>
              <th style={{ textAlign: 'right' }}>合計</th>
              <th>建議開班</th>
              <th>老師統一決定</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.k}>
                <td>
                  <span className="chip">
                    <Icon n="clock" />
                    {r.k}
                  </span>
                </td>
                <td>{r.v}</td>
                <td style={{ textAlign: 'right', color: 'var(--new)', fontWeight: 700 }}>{r.nw.length}</td>
                <td style={{ textAlign: 'right', color: 'var(--cont)', fontWeight: 700 }}>{r.od.length}</td>
                <td>
                  <div className="mix" style={{ width: (r.tot / mx) * 100 + '%', minWidth: 20 }}>
                    <i style={{ width: (r.tot ? (r.nw.length / r.tot) * 100 : 0) + '%', background: 'var(--new)' }} />
                    <i style={{ width: (r.tot ? (r.od.length / r.tot) * 100 : 0) + '%', background: 'var(--cont)' }} />
                  </div>
                </td>
                <td style={{ textAlign: 'right' }}>
                  <b>{r.tot}</b>
                </td>
                <td>
                  <span className="chip gy">{sug(r.tot)}</span>
                </td>
                <td>
                  <select
                    className="in"
                    style={{ width: 170, height: 34 }}
                    aria-label={'時段 ' + r.k + ' 開班決定'}
                    value={dec[r.k] ?? '尚未決定'}
                    onChange={(e) => setDec({ ...dec, [r.k]: e.target.value })}
                  >
                    <Options items={DECISIONS} />
                  </select>
                </td>
                <td>
                  <button
                    className="btn xs"
                    style={{ background: 'var(--teal)', color: '#fff' }}
                    onClick={() => {
                      setPick(r.k)
                      setTimeout(() => listRef.current?.scrollIntoView({ behavior: 'smooth' }), 50)
                    }}
                  >
                    <Icon n="compare" /> 查看名單
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row" style={{ marginTop: 16 }}>
        <span className="legend">
          <span>
            <i className="sw" style={{ background: 'var(--new)' }} />
            新生
          </span>
          <span>
            <i className="sw" style={{ background: 'var(--cont)' }} />
            舊生（延續＋回流）
          </span>
        </span>
        <button
          className="btn pri right"
          id="decSave"
          disabled={!isAdmin}
          title={isAdmin ? undefined : '由管理者儲存'}
          onClick={async () => {
            const r = await run(api.patch<{ settings: Settings }>('/settings', { openDecisions: dec }))
            if (r) {
              patch.settings(r.settings)
              toast('已儲存各時段開班決定')
            }
          }}
        >
          <Icon n="save" /> 儲存老師決定
        </button>
      </div>
      <div id="cmpList" ref={listRef} style={{ marginTop: 20 }}>
        {sel && (
          <>
            <h3>
              時段 {sel.k}（{sel.v}）新舊生資料比對
            </h3>
            <div className="grid2">
              <div>
                <h3 style={{ color: 'var(--new)' }}>新生 {sel.nw.length} 位</h3>
                <div className="scroll">{tb(sortStudents(sel.nw, d.settings))}</div>
              </div>
              <div>
                <h3 style={{ color: 'var(--cont)' }}>舊生 {sel.od.length} 位</h3>
                <div className="scroll">{tb(sortStudents(sel.od, d.settings))}</div>
              </div>
            </div>
          </>
        )}
      </div>
    </>
  )
}

export default function StudentsPage() {
  const d = useData()
  const patch = usePatch()
  const nav = useNavigate()
  const { tab } = useParams()
  const isCompare = tab === 'compare'
  const isReq = tab === 'requests'
  const empty = { sug: '', fin: '', judge: '全部狀態', nat: '全部', cls: '' }
  const [draft, setDraft] = useState(empty)
  const [f, setF] = useState(empty)
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const isAdmin = d.me.role === 'admin'
  const pendingReq = d.requests.filter((r) => r.status === '待審核').length

  const clsOf = (s: Student) => d.studentCourses(s.id).map((c) => c.code)
  const list = useMemo(
    () =>
      sortStudents(
        d.students.filter(
          (s) =>
            s.active &&
            (!f.sug || s.sug === f.sug) &&
            (!f.fin || s.level === f.fin) &&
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

  const tabs = (
    <div className="tabs" role="tablist">
      <button
        role="tab"
        aria-selected={!isCompare && !isReq}
        className={!isCompare && !isReq ? 'on' : ''}
        onClick={() => nav('/students')}
      >
        學生名單／智慧分班
      </button>
      <button
        role="tab"
        aria-selected={isCompare}
        className={isCompare ? 'on' : ''}
        onClick={() => nav('/students/compare')}
      >
        新舊生時段意願比對
      </button>
      {isAdmin && (
        <button
          role="tab"
          id="tabReq"
          aria-selected={isReq}
          className={isReq ? 'on' : ''}
          onClick={() => nav('/students/requests')}
        >
          學生調整申請
          {pendingReq > 0 && <span className="tab-badge">{pendingReq}</span>}
        </button>
      )}
    </div>
  )
  if (isReq && isAdmin)
    return (
      <div className="panel">
        {tabs}
        <RequestsView />
      </div>
    )
  if (isCompare)
    return (
      <div className="panel">
        {tabs}
        <CompareView />
      </div>
    )

  const classes = [...new Set(d.courses.filter((c) => c.term === TERM && c.type !== '選修').map((c) => c.code))].sort()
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
          [
            '班別梯次',
            <select className="in" aria-label="班別梯次">
              <option>{TERM.split('（')[0]}</option>
            </select>,
          ],
          [
            '系統建議級數',
            <select
              className="in"
              id="sfSug"
              value={draft.sug}
              onChange={(e) => setDraft({ ...draft, sug: e.target.value })}
            >
              <Options placeholder="請選擇系統建議級數" items={LEVELS} />
            </select>,
          ],
          [
            '老師最終判定級數',
            <select
              className="in"
              id="sfFin"
              value={draft.fin}
              onChange={(e) => setDraft({ ...draft, fin: e.target.value })}
            >
              <Options placeholder="請選擇老師最終判定級數" items={LEVELS} />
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
              const r = await run(api.post<{ count: number; students: Student[] }>('/students/sync'))
              if (r) {
                patch.students(r.students)
                toast(r.count ? `已同步 ${r.count} 位判定完成之學生` : '目前沒有「判定完成」待同步的學生')
              }
            }}
          >
            <Icon n="syncFile" /> 一鍵同步
          </button>
          {isAdmin && (
            <button className="btn sm ol" style={{ minWidth: 0 }} id="sImp" onClick={() => nav('/reports/import')}>
              <Icon n="importFile" /> 匯入學生成績
            </button>
          )}
          <button
            className="btn sm pri"
            id="sAi"
            onClick={async () => {
              const r = await run(api.post<{ count: number; students: Student[] }>('/students/judge'))
              if (r) {
                patch.students(r.students)
                toast(r.count ? `智慧判定完成：已為 ${r.count} 位學生產生系統建議級數` : '所有學生都已有判定結果')
              }
            }}
          >
            <Icon n="robot" /> 執行智慧判定
          </button>
          <button
            className="btn sm olo"
            id="sBatch"
            onClick={() => {
              if (!sel.size) return toast('請先勾選學生')
              openModal({
                title: '批次修改判定級數',
                cls: 'sm',
                raw: true,
                body: (
                  <BatchLevel
                    ids={[...sel]}
                    onDone={(s) => {
                      patch.students(s)
                      setSel(new Set())
                    }}
                  />
                ),
              })
            }}
          >
            <Icon n="pencil" /> 批次修改判定級數
          </button>
          {isAdmin && (
            <button
              className="btn sm pri"
              id="sAdd"
              onClick={() => openModal({ title: '新增學生', raw: true, body: <AddStudent onDone={patch.students} /> })}
            >
              <Icon n="userPlus" /> 新增學生
            </button>
          )}
          <div className="right" style={{ position: 'relative', width: 260 }}>
            <Icon n="search" c="#999" style={{ position: 'absolute', left: 10, top: 11 }} />
            <input
              className="in"
              id="sQ"
              style={{ paddingLeft: 34 }}
              placeholder="請輸入姓名/學號搜尋"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="搜尋學生"
            />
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
                <span>老師最終判定級數 :</span>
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
                    const r = await run(api.patch<{ student: Student }>('/students/' + s.id, { judge: '已同步' }))
                    if (r) {
                      patch.student(r.student)
                      toast('已同步至系統')
                    }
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
        {isAdmin && inactive.length > 0 && (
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
