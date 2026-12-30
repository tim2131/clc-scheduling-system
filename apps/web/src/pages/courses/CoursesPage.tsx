import { isValidElement, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  CLASS_MIN,
  COURSE_TYPES,
  DAYS,
  draftMissing,
  levelName,
  LEVELS,
  lowClass,
  NO_LEVEL,
  overCap,
  timeLabel,
  type Course,
} from '@sched/shared'
import { api } from '../../lib/api'
import { run, useData, usePatch } from '../../state/data'
import { TermSelect } from '../../layout/ProgramBar'
import { Icon } from '../../ui/Icon'
import { alertBox, closeModal, confirmBox, openModal, toast } from '../../ui/store'
import { openCourseView, openExportPreview } from '../calendar/CourseView'
import { Options, usePager } from '../common'
import { openConflicts } from '../issues'
import { found } from '../../lib/search'

type Warn = { a: string; b: string; kind: string; codes: string[] }
type CoursesRes = { courses: Course[]; warnings: Warn[] }

/** 篩選面板（原型的 filterPanel） */
export function FilterPanel({
  title,
  fields,
  onApply,
  onClear,
  extra,
}: {
  title: string
  fields: [string, ReactNode][]
  onApply: () => void
  onClear: () => void
  extra?: ReactNode
}) {
  return (
    <div className="panel fpanel">
      <h2>[{title}]</h2>
      <div className="grid4">
        {fields.map(([l, f]) => (
          <div className="fld" key={l}>
            <label htmlFor={isValidElement<{ id?: string }>(f) ? f.props.id : undefined}>{l} :</label>
            {f}
          </div>
        ))}
      </div>
      <div className="row fbtns">
        {extra}
        <div className="row right">
          <button className="btn ol" onClick={onClear}>
            清除資料
          </button>
          <button className="btn big pri" onClick={onApply}>
            確認篩選
          </button>
        </div>
      </div>
    </div>
  )
}

function NotifyForm({ ids }: { ids: string[] }) {
  const [msg, setMsg] = useState('本課程上課教室／時段已更新，請登入排課系統查看最新課表。')
  return (
    <>
      <div className="mb">
        <p>將以系統通知發給 {ids.length} 門課程的授課教師與學生，登入後就會看到：</p>
        <textarea className="in" id="ntMsg" value={msg} onChange={(e) => setMsg(e.target.value)} maxLength={300} />
      </div>
      <div className="mf">
        <button
          className="btn big pri"
          id="ntGo"
          onClick={async () => {
            if (!msg.trim()) return toast('請輸入通知內容')
            if (await run(api.post('/courses/batch', { action: 'notify', ids, msg: msg.trim() }))) {
              closeModal()
              toast(`已發送系統通知（${ids.length} 門課程）`)
            }
          }}
        >
          <Icon n="bell" /> 發送
        </button>
        <button className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回取消
        </button>
      </div>
    </>
  )
}

function RoomForm({ ids, onDone }: { ids: string[]; onDone: (r: CoursesRes) => void }) {
  const d = useData()
  const rooms = d.rooms.filter((r) => r.st === '正常')
  const [room, setRoom] = useState(rooms[0]?.id ?? '')
  return (
    <>
      <div className="mb">
        <p>將 {ids.length} 門課程的教室統一更換為：</p>
        <select className="in" id="brR" value={room} onChange={(e) => setRoom(e.target.value)}>
          <Options items={rooms.map((r) => [r.id, r.name + '（容納 ' + r.cap + ' 人）'] as const)} />
        </select>
      </div>
      <div className="mf">
        <button
          className="btn big pri"
          id="brGo"
          onClick={async () => {
            const r = await run(api.post<CoursesRes>('/courses/batch', { action: 'room', ids, room }))
            if (r) {
              closeModal()
              onDone(r)
            }
          }}
        >
          <Icon n="save" /> 確認更換
        </button>
        <button className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回取消
        </button>
      </div>
    </>
  )
}

export default function CoursesPage() {
  const d = useData()
  const patch = usePatch()
  const nav = useNavigate()
  const term = d.term
  // 篩選欄位先改草稿，按「確認篩選」才生效
  const empty = { time: '', level: '', status: '全部狀態', type: '' }
  const [draft, setDraft] = useState(empty)
  const [f, setF] = useState(empty)
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [batch, setBatch] = useState('')

  const rows = useMemo(
    () =>
      d.list
        .filter(
          (c) =>
            (!f.time || c.days.includes(Number(f.time))) &&
            (!f.level || c.level === f.level) &&
            (!f.type || c.type === f.type) &&
            (f.status === '全部狀態' || c.status === f.status) &&
            found(q, c.name, c.code, c.room, c.name + c.code),
        )
        .sort(
          (a, b) =>
            Number(a.type === '選修') - Number(b.type === '選修') || a.start - b.start || (a.code < b.code ? -1 : 1),
        ),
    [d.list, f, q],
  )
  const p = usePager(rows, 10, JSON.stringify(f) + q + term)
  const pageIds = p.items.map((c) => c.id)
  const allOn = pageIds.length > 0 && pageIds.every((id) => sel.has(id))

  const toggle = (id: string, on: boolean) => {
    const n = new Set(sel)
    if (on) n.add(id)
    else n.delete(id)
    setSel(n)
  }

  const del = async (ids: string[]) => {
    const list = ids.map(d.cById).filter((c): c is Course => !!c)
    const ok = await confirmBox({
      title: '刪除課程',
      kind: 'danger',
      okText: '確認刪除',
      msg: (
        <>
          確定要刪除 {list.length} 門課程？
          <br />
          {list.map((c) => (
            <span key={c.id}>
              {c.code} {c.name}（{timeLabel(c)}）<br />
            </span>
          ))}
          刪除後會記錄於系統日誌。
        </>
      ),
    })
    if (!ok) return
    const r = await run(api.del<CoursesRes>('/courses', { ids }))
    if (!r) return
    patch.courses(r.courses)
    setSel(new Set([...sel].filter((x) => !ids.includes(x))))
    toast(`已刪除 ${list.length} 門課程`)
  }

  const runBatch = async () => {
    const ids = [...sel].filter((id) => d.cById(id))
    if (!batch) return toast('請選擇批次操作')
    if (!ids.length) return toast('請先勾選課程')
    if (batch === 'pub') {
      const list = ids.map(d.cById).filter((c): c is Course => c?.status === '草稿')
      if (!list.length) return toast('勾選的課程都已經發布，沒有草稿')
      const wait = list.filter((c) => draftMissing(c).length)
      const ok = list.filter((c) => !draftMissing(c).length)
      if (ok.length) {
        const r = await run(api.post<CoursesRes>('/courses/batch', { action: 'publish', ids: ok.map((c) => c.id) }))
        if (!r) return
        patch.courses(r.courses)
        toast(`已發布 ${ok.length} 門課程`)
      }
      setSel(new Set(wait.map((c) => c.id)))
      if (wait.length)
        await alertBox(
          '草稿還沒排完',
          <>
            {wait.map((c) => (
              <span key={c.id}>
                {`${c.code} ${c.name}：還沒排${draftMissing(c).join('、')}`}
                <br />
              </span>
            ))}
            <br />
            排完後再發布。按課程的「編輯」可以繼續排。
          </>,
        )
      return
    }
    if (batch === 'notify')
      return openModal({ title: '批次發送通知', cls: 'sm', raw: true, body: <NotifyForm ids={ids} /> })
    openModal({
      title: '批次更換教室',
      cls: 'sm',
      raw: true,
      body: (
        <RoomForm
          ids={ids}
          onDone={(r) => {
            patch.courses(r.courses)
            if (r.warnings.length) {
              openConflicts('衝堂提醒', `更換後有 ${r.warnings.length} 筆衝突：`, ids)
              return
            }
            const lent = [...new Set(r.courses.filter((c) => ids.includes(c.id)).flatMap((c) => d.loanHits(c)))]
            if (lent.length)
              alertBox(
                '教室已借出',
                <>
                  已更換教室，但會碰到 {lent.length} 筆借用，請通知借用單位改期或換教室：
                  {lent.map((x) => (
                    <span key={x}>
                      <br />
                      {x}
                    </span>
                  ))}
                </>,
              )
            else toast('已批次更換教室')
          }}
        />
      ),
    })
  }

  return (
    <>
      <FilterPanel
        title="課程篩選"
        onApply={() => setF(draft)}
        onClear={() => {
          setDraft(empty)
          setF(empty)
          setQ('')
        }}
        fields={[
          ['季別', <TermSelect key="term" id="cfTerm" />],
          [
            '上課時段',
            <select
              className="in"
              id="cfT"
              value={draft.time}
              onChange={(e) => setDraft({ ...draft, time: e.target.value })}
            >
              <Options placeholder="請選擇上課時段" items={DAYS.map((x, i) => [String(i + 1), x] as const)} />
            </select>,
          ],
          [
            '級數',
            <select
              className="in"
              id="cfL"
              value={draft.level}
              onChange={(e) => setDraft({ ...draft, level: e.target.value })}
            >
              <Options
                placeholder="請選擇級數"
                items={(d.program === 'tour' ? [NO_LEVEL] : LEVELS).map((x) => [x, levelName(x)] as const)}
              />
            </select>,
          ],
          [
            '課程類型',
            <select
              className="in"
              id="cfTy"
              value={draft.type}
              onChange={(e) => setDraft({ ...draft, type: e.target.value })}
            >
              <Options placeholder="全部類型" items={COURSE_TYPES} />
            </select>,
          ],
          [
            '課程狀態篩選',
            <select
              className="in"
              id="cfS"
              value={draft.status}
              onChange={(e) => setDraft({ ...draft, status: e.target.value })}
            >
              <Options items={['全部狀態', '正常', '草稿']} />
            </select>,
          ],
        ]}
      />
      <div className="panel">
        <div className="lbar">
          <button className="btn tb ol2" id="clExp" onClick={() => openExportPreview('課程總表', 'Excel', rows)}>
            <Icon n="export" /> 匯出課程
          </button>
          {!d.locked && (
            <>
              <Link className="btn tb ol2" to="/reports/import?type=courses">
                <Icon n="importFile" /> 匯入開課總表
              </Link>
              <button className="btn tb ok" id="clNew" onClick={() => nav('/builder')}>
                <Icon n="plus" /> 新增課程
              </button>
              <button
                className="btn tb rd"
                id="clDel"
                onClick={() => (sel.size ? del([...sel]) : toast('請先勾選要刪除的課程'))}
              >
                <Icon n="trash" /> 刪除課程
              </button>
              <span className="bsel">
                <select
                  className="in"
                  id="clBatch"
                  aria-label="批次操作"
                  value={batch}
                  onChange={(e) => setBatch(e.target.value)}
                >
                  <option value="">批次操作（已勾選 {sel.size}）</option>
                  <option value="pub">批次排課（發布草稿）</option>
                  <option value="room">批次更換教室</option>
                  <option value="notify">批次發送通知</option>
                </select>
                <button className="btn tb ol2" id="clRun" onClick={runBatch}>
                  執行
                </button>
              </span>
            </>
          )}
          {d.program === 'reg' && (!d.locked || d.classesIn(d.term).length > 0) && (
            <Link className="btn tb ol2" to="/nextterm">
              <Icon n="layers" /> 自動分配下一季
            </Link>
          )}
          <div className="search">
            <Icon n="search" />
            <input
              className="in"
              id="clQ"
              placeholder="請輸入課程名稱搜尋"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="搜尋課程"
            />
          </div>
        </div>
        <div className="scroll">
          <table className="tbl g nw cl">
            <thead>
              <tr>
                {!d.locked && (
                  <th>
                    <input
                      type="checkbox"
                      id="clAll"
                      aria-label="全選"
                      checked={allOn}
                      onChange={(e) => {
                        const n = new Set(sel)
                        pageIds.forEach((id) => (e.target.checked ? n.add(id) : n.delete(id)))
                        setSel(n)
                      }}
                    />
                  </th>
                )}
                <th>季別</th>
                <th>課程名稱</th>
                <th>學生人數</th>
                <th>級數</th>
                <th>上課教室</th>
                <th>上課時段</th>
                <th>開課狀態</th>
                <th>操作項目</th>
              </tr>
            </thead>
            <tbody>
              {p.items.map((c) => {
                const rm = d.rById(c.room)
                return (
                  <tr key={c.id}>
                    {!d.locked && (
                      <td>
                        <input
                          type="checkbox"
                          checked={sel.has(c.id)}
                          onChange={(e) => toggle(c.id, e.target.checked)}
                          aria-label={'選取 ' + c.name + ' ' + c.code}
                        />
                      </td>
                    )}
                    <td>{c.term}</td>
                    <td>
                      {c.name}
                      {c.type === '選修' && <span className="chip gy">選修</span>}
                    </td>
                    <td>
                      {c.type === '選修' ? '選課中' : c.students.length + '人'}
                      {overCap(c, rm) ? (
                        <span className="chip red">超過容納 {rm!.cap} 人</span>
                      ) : (
                        lowClass(c) && <span className="chip amb">未滿 {CLASS_MIN} 人</span>
                      )}
                    </td>
                    <td>{c.type === '選修' ? '—' : c.code}</td>
                    <td>
                      {c.room || <span className="muted">未排教室</span>}
                      {d.isConf(c) && (
                        <span className="chip red" style={{ marginLeft: 6 }}>
                          衝堂
                        </span>
                      )}
                    </td>
                    <td>{timeLabel(c)}</td>
                    <td>
                      <span className={'pill ' + (c.status === '正常' ? 'p-ok' : 'p-draft')}>{c.status}</span>
                    </td>
                    <td>
                      <div className="ops">
                        <button className="btn xs vw" onClick={() => openCourseView(c.id)}>
                          <Icon n="eye" /> 查看
                        </button>
                        {!d.locked && (
                          <>
                            <button className="btn xs ed" onClick={() => nav('/edit/' + c.id)}>
                              <Icon n="pencil" /> 編輯
                            </button>
                            <button className="btn xs dl" onClick={() => del([c.id])}>
                              <Icon n="trash" /> 刪除
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
              {!p.items.length && (
                <tr>
                  <td colSpan={d.locked ? 8 : 9} style={{ textAlign: 'center', padding: 30 }} className="muted">
                    沒有符合條件的課程
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {p.bar}
      </div>
    </>
  )
}
