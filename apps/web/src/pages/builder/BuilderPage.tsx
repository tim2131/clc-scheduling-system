// 建立／編輯課程：左邊卡片清單，右邊排課畫布；拖曳（或點兩下）把教師、教室、學生排進去
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  COURSE_TYPES,
  DAYS,
  ELECTIVES,
  EQUIPMENT,
  forcedOk,
  hl2,
  hs,
  LEVELS,
  NATIONALITIES,
  overlap,
  SLOT_CODES,
  slotOf,
  SLOTS,
  SPECIAL_STATUSES,
  STUDENT_SORTS,
  STUDENT_TYPES,
  SUBJECTS,
  TERM,
  TERM_DATES,
  type Course,
  type CourseType,
  type Room,
  type Student,
  type StudentType,
  type Teacher,
} from '@sched/shared'
import { api } from '../../lib/api'
import { ICONS } from '../../lib/icons'
import { run, useData, usePatch, type Data } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { alertBox, closeModal, confirmBox, openModal, toast } from '../../ui/store'
import { Options, sortStudents, typeLabel, usePager } from '../common'
import { openHistModal, openNotesModal } from './BuilderModals'
import { useCardDrag, type DragKind } from './dnd'

interface Cls {
  id?: string
  teacher: string | null
  room: string | null
  students: string[]
}
interface B {
  editIds: string[] | null
  name: string
  subject: string
  type: CourseType
  level: string
  day: number
  start: number
  dur: number
  rep: '每週' | '每兩週' | '不重複'
  until: string
  count: number
  endMode: 'until' | 'count'
  days: number[]
  picks: string[]
  multi: number
  active: number
  classes: Cls[]
  cap: number
  tf: { wish: string; type: string; slot: boolean }
  rf: { eq: string[]; cap: number }
  sf: { level: string; nat: string; type: string; special: string; q: string; code: string }
}

const TERM_END = TERM_DATES[TERM]![1]
const newB = (): B => ({
  editIds: null,
  name: '',
  subject: '綜合聽讀',
  type: '必修',
  level: 'A',
  day: 3,
  start: 10,
  dur: 2,
  rep: '每週',
  until: TERM_END,
  count: 12,
  endMode: 'until',
  days: [],
  picks: [],
  multi: 1,
  active: 0,
  classes: [{ teacher: null, room: null, students: [] }],
  cap: 25,
  tf: { wish: '全部', type: '全部', slot: false },
  rf: { eq: ['多媒體設備'], cap: 0 },
  sf: { level: 'A', nat: '全部', type: '全部', special: '全部', q: '', code: '全部' },
})

function loadB(d: Data, id: string): B | null {
  const c = d.cById(id)
  if (!c) return null
  const grp = c.grp ? d.courses.filter((x) => x.grp === c.grp) : [c]
  const b = newB()
  return {
    ...b,
    editIds: grp.map((x) => x.id),
    name: c.name,
    subject: c.name,
    type: c.type,
    level: c.level === '—' ? 'A' : c.level,
    day: c.day,
    start: c.start,
    dur: c.dur,
    multi: grp.length,
    cap: c.cap,
    classes: grp.map((x) => ({ id: x.id, teacher: x.teacher, room: x.room, students: [...x.students] })),
    active: Math.max(0, grp.indexOf(c)),
    sf: { ...b.sf, level: '全部' },
  }
}

const repText = (b: B) =>
  b.rep === '不重複'
    ? '不重複'
    : b.endMode === 'until'
      ? `${b.rep}重複，直到 ${b.until.replace(/-/g, '/')}`
      : `${b.rep}重複，共 ${b.count} 次`

// 編輯頁收合狀態跨頁保留
const ESEC = { t: true, r: true, s: true }

/** 以網址當 key：從「新增」切到「編輯」或換一門課時，狀態整個重來 */
export default function BuilderRoute() {
  const loc = useLocation()
  return <BuilderPage key={loc.pathname + loc.search} />
}

function BuilderPage() {
  const d = useData()
  const patch = usePatch()
  const nav = useNavigate()
  const { id: editId } = useParams()
  const [params] = useSearchParams()
  const isEdit = !!editId
  const [b, setB] = useState<B | null>(() => {
    if (editId) return loadB(d, editId)
    const x = newB()
    const day = Number(params.get('day'))
    const start = Number(params.get('start'))
    if (day >= 1 && day <= 7) x.day = day
    if (start >= 8 && start <= 17) x.start = start
    if (params.get('type') === '選修')
      Object.assign(x, { type: '選修', subject: ELECTIVES[0], name: ELECTIVES[0], cap: 15 })
    return x
  })
  const [esec, setEsec] = useState(ESEC)
  const [saving, setSaving] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isEdit) document.getElementById('bName')?.focus()
  }, [isEdit])

  // 拖曳排入
  useCardDrag(root, {
    onDrop: (k, id) => dropTo(k, id),
    onQuickAdd: (k, id) => dropTo(k, id),
    onWrongZone: (z) =>
      toast(z === 't' ? '這裡只能放教師卡片' : z === 'r' ? '這裡只能放教室卡片' : '這裡只能放學生卡片'),
  })

  const editIds = b?.editIds ?? []
  const sameSlot = useMemo(
    () =>
      b
        ? d.courses.filter(
            (c) => c.term === TERM && !editIds.includes(c.id) && overlap(c, { day: b.day, start: b.start, dur: b.dur }),
          )
        : [],
    [d.courses, b, editIds],
  )

  if (!b)
    return (
      <div className="panel">
        <h2>找不到課程</h2>
        <a
          href="/courses"
          onClick={(e) => {
            e.preventDefault()
            nav('/courses')
          }}
        >
          返回課程管理
        </a>
      </div>
    )

  const set = (p: Partial<B>) => setB((x) => (x ? { ...x, ...p } : x))
  const cur = b.classes[b.active]!
  const setCur = (p: Partial<Cls>) => set({ classes: b.classes.map((c, i) => (i === b.active ? { ...c, ...p } : c)) })
  const secCode = (i: number) =>
    (b.type === '選修' ? '選修' : b.level + slotOf(b.start)) + (b.multi > 1 ? '-' + (i + 1) : '')
  const tRange = `${hl2(b.start)} ~ ${hl2(b.start + b.dur)}`
  const slotKey = b.day + '-' + b.start

  /* ---------- 篩選 ---------- */
  const teachers = d.teachers.filter((tc) => {
    const f = b.tf
    if (!tc.active) return false
    if (f.type !== '全部' && tc.type !== f.type) return false
    if (f.slot && !tc.avail.includes(slotKey)) return false
    if (f.wish === '無回應') return !tc.wishes
    if (f.wish === '其他') return tc.others.length > 0
    if (f.wish !== '全部') {
      const i = '一二三'.indexOf(f.wish[1]!)
      return !!tc.wishes?.[i]?.includes(b.subject)
    }
    return true
  })
  const rooms = d.rooms.filter((r) => r.st !== '停用' && b.rf.eq.every((e) => r.eq.includes(e)) && r.cap >= b.rf.cap)
  const placed = new Set(b.classes.flatMap((c) => c.students))
  const busyStudents = new Set(sameSlot.flatMap((x) => x.students))
  const students = sortStudents(
    d.students.filter((s) => {
      const f = b.sf
      return (
        s.active &&
        !placed.has(s.id) &&
        !busyStudents.has(s.id) &&
        (f.level === '全部' || (f.level === '新生（未分級）' ? s.type === 'new' : s.level === f.level)) &&
        (f.nat === '全部' || s.nat === f.nat) &&
        (f.type === '全部' || s.type === f.type) &&
        (f.special === '全部' || s.special === f.special) &&
        (f.code === '全部' || s.code === f.code) &&
        (!f.q || (s.zh + s.en + s.id).toLowerCase().includes(f.q.toLowerCase()))
      )
    }),
    d.settings,
  )

  return (
    <div ref={root} className={isEdit ? 'bedit' : 'bsheet bpage'} style={isEdit ? undefined : { animation: 'none' }}>
      {isEdit ? (
        EditLayout()
      ) : (
        <>
          <h2 className="bt">[建立新課程]</h2>
          {Form()}
          {ClassTabs()}
          {RowT()}
          {RowR()}
          {RowS()}
          {Btns()}
        </>
      )}
    </div>
  )

  /* ---------- 版面區塊（寫成內部函式，直接讀取上面的狀態） ---------- */
  function Form() {
    return (
      <>
        <div className="bform">
          <div className="fld">
            <label>學期 :</label>
            <select className="in" aria-label="學期">
              <option>{TERM.split('（')[0]}</option>
            </select>
          </div>
          <div className="fld">
            <label htmlFor="bName">課程名稱 :</label>
            <input
              className="in"
              id="bName"
              value={b!.name}
              placeholder="請輸入課程名稱"
              maxLength={32}
              onChange={(e) => set({ name: e.target.value })}
            />
          </div>
          <div className="fld">
            <label htmlFor="bSub">科目名稱 :</label>
            <select className="in" id="bSub" value={b!.subject} onChange={(e) => set({ subject: e.target.value })}>
              <Options items={b!.type === '選修' ? ELECTIVES : SUBJECTS} />
            </select>
          </div>
          <div className="fld">
            <label htmlFor="bLv">級數 :</label>
            <select
              className="in"
              id="bLv"
              disabled={b!.type === '選修'}
              value={b!.type === '選修' ? '' : b!.level}
              onChange={(e) => set({ level: e.target.value, sf: { ...b!.sf, level: e.target.value } })}
            >
              {b!.type === '選修' ? (
                <option value="">不分級</option>
              ) : (
                <Options items={LEVELS.map((l) => [l, l + '級'] as const)} />
              )}
            </select>
          </div>
          <div className="fld">
            <label htmlFor="bCap">人數上限 :</label>
            <input
              className="in"
              id="bCap"
              type="number"
              min={1}
              max={60}
              value={b!.cap}
              placeholder="請輸入人數上限(數字)"
              onChange={(e) => set({ cap: Math.max(1, Math.min(60, Number(e.target.value) || 1)) })}
            />
          </div>
          <div className="fld">
            <label>上課時段 :</label>
            <div className="pair">
              <select
                className="in"
                id="bDay"
                style={{ flex: '0 0 32%' }}
                aria-label="星期"
                value={b!.day}
                onChange={(e) => {
                  const day = Number(e.target.value)
                  set({ day, days: b!.days.filter((x) => x !== day) })
                }}
              >
                <Options items={DAYS.map((x, i) => [String(i + 1), x] as const)} />
              </select>
              <select
                className="in"
                id="bStart"
                aria-label="時段"
                value={b!.start}
                onChange={(e) => {
                  const start = Number(e.target.value)
                  set({ start, dur: Math.min(b!.dur, 18 - start) })
                }}
              >
                <Options
                  items={[
                    ...SLOTS.map((s, i) => [String(s[0]), `時段${i + 1}　${hs(s[0])}–${hs(s[0] + b!.dur)}`] as const),
                    ...(SLOTS.some((s) => s[0] === b!.start)
                      ? []
                      : [[String(b!.start), hs(b!.start) + '–' + hs(b!.start + b!.dur)] as const]),
                  ]}
                />
              </select>
            </div>
          </div>
          <div className="fld">
            <label htmlFor="bType">課程類型 :</label>
            <select
              className="in"
              id="bType"
              value={b!.type}
              onChange={(e) => {
                const type = e.target.value as CourseType
                const was = b!.type
                set({
                  type,
                  subject: type === '選修' ? ELECTIVES[0] : was === '選修' ? '綜合聽讀' : b!.subject,
                  classes: type === '選修' ? b!.classes.map((c) => ({ ...c, students: [] })) : b!.classes,
                })
              }}
            >
              <Options items={COURSE_TYPES} />
            </select>
          </div>
          <div className="fld">
            <label htmlFor="bMulti">同時段開班數 :</label>
            <select
              className="in"
              id="bMulti"
              value={b!.multi}
              onChange={(e) => {
                const n = Number(e.target.value)
                const classes = [...b!.classes]
                while (classes.length < n) classes.push({ teacher: null, room: null, students: [] })
                classes.length = n
                set({ multi: n, classes, active: Math.min(b!.active, n - 1) })
              }}
            >
              <Options
                items={[1, 2, 3, 4].map(
                  (n) =>
                    [
                      String(n),
                      n === 1
                        ? '1 班'
                        : `${n} 班（${b!.type === '選修' ? '選修-1…' : Array.from({ length: n }, (_, i) => b!.level + slotOf(b!.start) + '-' + (i + 1)).join('、')}）`,
                    ] as const,
                )}
              />
            </select>
          </div>
          <div className="fld">
            <label htmlFor="bDur">上課時數 :</label>
            <select className="in" id="bDur" value={b!.dur} onChange={(e) => set({ dur: Number(e.target.value) })}>
              <Options
                items={[1, 2, 3].filter((n) => b!.start + n <= 18).map((n) => [String(n), n + ' 小時'] as const)}
              />
            </select>
          </div>
          <div className="fld">
            <label>重複設定 :</label>
            <div className="pair">
              <select
                className="in"
                id="bRep"
                aria-label="重複"
                value={b!.rep}
                onChange={(e) => set({ rep: e.target.value as B['rep'] })}
              >
                <Options items={['每週', '每兩週', '不重複']} />
              </select>
              <select
                className="in"
                id="bEnd"
                aria-label="結束方式"
                disabled={b!.rep === '不重複'}
                value={b!.endMode}
                onChange={(e) => set({ endMode: e.target.value as B['endMode'] })}
              >
                <Options
                  items={[
                    ['until', '直到日期'],
                    ['count', '重複次數'],
                  ]}
                />
              </select>
            </div>
            <div className="pair" style={{ marginTop: 10 }}>
              {b!.endMode === 'until' ? (
                <input
                  className="in"
                  type="date"
                  id="bUntil"
                  aria-label="重複直到"
                  disabled={b!.rep === '不重複'}
                  value={b!.until}
                  min={TERM_DATES[TERM]![0]}
                  onChange={(e) => set({ until: e.target.value || TERM_END })}
                />
              ) : (
                <div className="unit">
                  <input
                    className="in"
                    type="number"
                    min={1}
                    max={30}
                    id="bCount"
                    aria-label="重複次數"
                    disabled={b!.rep === '不重複'}
                    value={b!.count}
                    onChange={(e) => set({ count: Math.max(1, Math.min(30, Number(e.target.value) || 1)) })}
                  />
                  <span>次</span>
                </div>
              )}
            </div>
          </div>
          <div className="fld span2">
            <label>重複星期 :</label>
            <div className="wdays" role="group" aria-label="重複星期">
              {DAYS.map((x, i) => {
                const n = i + 1
                const on = n === b!.day || b!.days.includes(n)
                return (
                  <label key={x} className={(on ? 'on' : '') + (n === b!.day ? ' fix' : '')}>
                    <input
                      type="checkbox"
                      hidden
                      checked={on}
                      disabled={n === b!.day}
                      onChange={(e) =>
                        set({ days: e.target.checked ? [...b!.days, n] : b!.days.filter((y) => y !== n) })
                      }
                    />
                    {x}
                  </label>
                )
              })}
            </div>
          </div>
        </div>
        <div className="row fbtns">
          <span className="small muted">
            {b!.type === '小班'
              ? '小班課程：人數較少的班級，和一般課程一樣需要排入學生。'
              : b!.type === '選修'
                ? '選修課程：先公開課程，不預先排入學生。'
                : ''}
          </span>
          <button
            className="btn ol right"
            id="bClear"
            onClick={() => {
              setB({ ...newB(), day: b!.day, start: b!.start })
              toast('已清除資料')
            }}
          >
            清除資料
          </button>
        </div>
      </>
    )
  }

  function ClassTabs() {
    if (b!.multi < 2) return null
    return (
      <div className="ctbar">
        <b>
          同時段 {b!.multi} 個班級{isEdit ? `（${b!.name}・每${DAYS[b!.day - 1]} ${tRange}）` : ''}
          ，點選切換要調整的班級
        </b>
        <div className="classtabs" role="tablist">
          {b!.classes.map((c, i) => (
            <button
              key={i}
              role="tab"
              aria-selected={i === b!.active}
              className={i === b!.active ? 'on' : ''}
              onClick={() => set({ active: i })}
            >
              {secCode(i)}
              <small>
                {c.teacher ? d.tName(c.teacher) : '未排教師'}・{c.room || '未排教室'}・
                {b!.type === '選修' ? '選修' : c.students.length + '/' + b!.cap + '人'}
              </small>
            </button>
          ))}
        </div>
      </div>
    )
  }

  function TCard({ tc, placed: isPlaced }: { tc: Teacher; placed?: boolean }) {
    const hist = tc.hist.filter((h) => h[1] === b!.subject && (b!.type === '選修' || h[2] === b!.level))
    const busy = sameSlot.find((c) => c.teacher === tc.id)
    const w = tc.wishes ? tc.wishes.findIndex((x) => x.includes(b!.subject)) : -1
    return (
      <div
        key={tc.id}
        className={'card tcard' + (isPlaced ? ' slotted' : '')}
        data-t={isPlaced ? undefined : tc.id}
        aria-label={tc.name + ' 老師'}
      >
        {isPlaced ? (
          <button className="sx" aria-label="移除教師" title="移除" onClick={() => setCur({ teacher: null })}>
            <Icon n="x" />
          </button>
        ) : (
          <span className="kebab" dangerouslySetInnerHTML={{ __html: ICONS.kebab }} />
        )}
        <div className="nm">
          <Icon n="user" />[{tc.name} 老師]
        </div>
        <div className="tags">
          <span className="chip">
            <Icon n="clock" /> {tRange}
          </span>
        </div>
        <div className="tags">
          {tc.wishes ? (
            <span className="chip gy">
              <Icon n="star" /> {w >= 0 ? '第' + '一二三'[w] + '志願' : '非志願科目'}
            </span>
          ) : (
            <span className="chip dash">無回應</span>
          )}
          {tc.others.slice(0, 2).map((o) => (
            <span key={o} className="chip dash">
              {o}
            </span>
          ))}
        </div>
        {busy && (
          <div className="tags">
            <span className="chip red">此時段已排 {busy.code}</span>
          </div>
        )}
        {hist.length > 0 && (
          <button className="hist" onClick={() => openHistModal(tc.id, tc.name)}>
            <Icon n="history" />
            曾授 {b!.subject} ×{hist.length}季
          </button>
        )}
      </div>
    )
  }

  function RCard({ r, placed: isPlaced }: { r: Room; placed?: boolean }) {
    const used = sameSlot.find((c) => c.room === r.id)
    const inB = b!.classes.findIndex((c, i) => c.room === r.id && i !== b!.active)
    return (
      <div
        key={r.id}
        className={'card rcard' + (isPlaced ? ' slotted' : '')}
        data-r={isPlaced ? undefined : r.id}
        aria-label={r.name}
      >
        {isPlaced ? (
          <button className="sx" aria-label="移除教室" title="移除" onClick={() => setCur({ room: null })}>
            <Icon n="x" />
          </button>
        ) : (
          <span className="kebab" dangerouslySetInnerHTML={{ __html: ICONS.kebab }} />
        )}
        <div className="nm">
          <Icon n="laptop" />[{r.name}]
        </div>
        <div className="tags">
          <span className="chip">
            <Icon n="clock" /> {tRange}
          </span>
        </div>
        <div className="tags">
          <span className="chip cr">
            <Icon n="capacity" /> 容納人數：{r.cap}人
          </span>
        </div>
        <div className="tags">
          <span className="chip mt">
            <Icon n="checkSq" /> {r.eq[0] ?? '一般教室'}
          </span>
        </div>
        {used && (
          <div className="tags">
            <span className="chip red">
              <Icon n="warn" /> 此時段已被 {used.code} 使用
            </span>
          </div>
        )}
        {inB >= 0 && (
          <div className="tags">
            <span className="chip red">{secCode(inB)} 已使用</span>
          </div>
        )}
        {r.st !== '正常' && (
          <div className="tags">
            <span className="chip amb">{r.st}</span>
          </div>
        )}
      </div>
    )
  }

  function SCard({ s }: { s: Student }) {
    const f = s.forced
    const n = s.notes.length
    return (
      <div
        key={s.id}
        className={'card scard ' + STUDENT_TYPES[s.type].cls + (f ? ' forced' : '')}
        data-s={s.id}
        aria-label={s.zh + ' ' + s.en}
      >
        <span className="ty">{typeLabel(s)}</span>
        <div className="sn">
          <b>{s.zh}</b>
          <span>{s.en}</span>
        </div>
        <div className="sm">
          <span>{s.nat}</span>
          <span className="sc">
            <Icon n="clock" />
            {s.code}
          </span>
          <span>{s.special}</span>
        </div>
        {(f || n > 0) && (
          <div className="flags">
            {f && (
              <span className="chip red">
                <Icon n="flag" /> 必排
              </span>
            )}
            {n > 0 && (
              <button className="chip amb" onClick={() => openNotesModal(s.id, s.zh)}>
                <Icon n="notes" /> 備註 {n}
              </button>
            )}
          </div>
        )}
        <div className="sact">
          <button className="sinfo" data-info={s.id} aria-label={s.zh + ' 詳細資訊'}>
            !
          </button>
          <input
            type="checkbox"
            className="spick"
            data-pick={s.id}
            checked={b!.picks.includes(s.id)}
            aria-label={'勾選 ' + s.zh}
            onChange={(e) =>
              set({ picks: e.target.checked ? [...b!.picks, s.id] : b!.picks.filter((x) => x !== s.id) })
            }
          />
        </div>
      </div>
    )
  }

  function Zone({ kind }: { kind: 't' | 'r' }) {
    const lab = kind === 't' ? '教師' : '教室'
    const tc = kind === 't' && cur.teacher ? d.tById(cur.teacher) : undefined
    const rm = kind === 'r' && cur.room ? d.rById(cur.room) : undefined
    const filled = tc || rm
    return filled ? (
      <div className="zone slot filled" data-zone={kind}>
        <div className="slotwrap">{tc ? TCard({ tc, placed: true }) : RCard({ r: rm!, placed: true })}</div>
        <p className="slothint">
          <Icon n="swap" /> 拖曳其他{lab}卡片到此可直接替換
        </p>
        <span className="droptxt">放開以替換{lab}</span>
      </div>
    ) : (
      <div className="zone slot" data-zone={kind}>
        <div className="ph2">
          <Icon n={kind === 't' ? 'teacherBoardBlk' : 'schoolBlk'} />
          請將[{lab}卡片]拖曳至此
        </div>
        <span className="droptxt">放開以排入{lab}</span>
      </div>
    )
  }

  function RowT() {
    const p = usePager(teachers, 4, JSON.stringify(b!.tf))
    return (
      <div className="brow">
        <div className="bl">
          <h3 className="bh">
            <Icon n="teacherBoard" c="#28737d" /> [可授課教師清單]
          </h3>
          <div className="filt">
            <div className="fld">
              <label htmlFor="tfW">志願篩選 :</label>
              <select
                className="in"
                id="tfW"
                value={b!.tf.wish}
                onChange={(e) => set({ tf: { ...b!.tf, wish: e.target.value } })}
              >
                <Options items={['全部', '第一志願', '第二志願', '第三志願', '其他', '無回應']} />
              </select>
            </div>
            <div className="fld">
              <label htmlFor="tfT">專兼任 :</label>
              <select
                className="in"
                id="tfT"
                value={b!.tf.type}
                onChange={(e) => set({ tf: { ...b!.tf, type: e.target.value } })}
              >
                <Options items={['全部', '專任', '兼任']} />
              </select>
            </div>
          </div>
          <label className="cb small" style={{ margin: '2px 0 4px' }}>
            <input
              type="checkbox"
              id="tfS"
              checked={b!.tf.slot}
              onChange={(e) => set({ tf: { ...b!.tf, slot: e.target.checked } })}
            />
            僅顯示此時段可授課
          </label>
          <div className="cards2">
            {p.items.length ? p.items.map((t) => TCard({ tc: t })) : <p className="muted">無符合教師</p>}
          </div>
          {p.bar}
        </div>
        <div className="br">
          <h3 className="bh">[排課畫布]{b!.multi > 1 && <span className="pill p-blue"> {secCode(b!.active)}</span>}</h3>
          <div className="lab2">上課教師 :</div>
          {Zone({ kind: 't' })}
        </div>
      </div>
    )
  }

  function RowR() {
    const p = usePager(rooms, 4, JSON.stringify(b!.rf))
    return (
      <div className="brow">
        <div className="bl">
          <h3 className="bh">
            <Icon n="school" c="#28737d" /> [可使用教室清單]
          </h3>
          <div className="lab3">必要設備(複選) :</div>
          <div className="cbrow" style={{ gap: '6px 16px' }}>
            {EQUIPMENT.slice(0, 3).map((e) => (
              <label key={e} className="cb small">
                <input
                  type="checkbox"
                  checked={b!.rf.eq.includes(e)}
                  onChange={(ev) =>
                    set({
                      rf: { ...b!.rf, eq: ev.target.checked ? [...b!.rf.eq, e] : b!.rf.eq.filter((x) => x !== e) },
                    })
                  }
                />
                {e}
              </label>
            ))}
          </div>
          <div className="filt" style={{ marginTop: 8 }}>
            <div className="fld">
              <label htmlFor="rfC">人數上限 :</label>
              <select
                className="in"
                id="rfC"
                value={b!.rf.cap}
                onChange={(e) => set({ rf: { ...b!.rf, cap: Number(e.target.value) } })}
              >
                <Options
                  items={[
                    ['0', '不限'],
                    ['15', '15 人以上'],
                    ['20', '20 人以上'],
                    ['25', '25 人'],
                  ]}
                />
              </select>
            </div>
          </div>
          <div className="cards2">
            {p.items.length ? p.items.map((r) => RCard({ r })) : <p className="muted">無符合教室</p>}
          </div>
          {p.bar}
        </div>
        <div className="br">
          <h3 className="bh">[排課畫布]</h3>
          <div className="lab2">上課教室 :</div>
          {Zone({ kind: 'r' })}
        </div>
      </div>
    )
  }

  function RowS() {
    const f = b!.sf
    const p = usePager(students, 6, JSON.stringify(f) + d.settings.sort)
    const st = cur.students.map(d.sById).filter((s): s is Student => !!s)
    const pp = usePager(st, 10, b!.active)
    const rm = cur.room ? d.rById(cur.room) : undefined
    if (b!.type === '選修')
      return (
        <div className="brow">
          <div className="bl">
            <h3 className="bh">
              <Icon n="grad" c="#28737d" /> [學生列表]
            </h3>
            <p className="muted">選修課程不預先排入學生。</p>
          </div>
          <div className="br">
            <h3 className="bh">[排課畫布]</h3>
            <div className="zone" style={{ background: '#f6f8f9', borderStyle: 'dashed' }}>
              <Icon n="book" />
              <div>選修課不預先排入學生</div>
              <div className="small" style={{ fontWeight: 400 }}>
                發布後課程直接顯示在行事曆，學生於選課期間自行登記，人數上限 {b!.cap} 人。
              </div>
            </div>
          </div>
        </div>
      )
    const sf = (k: keyof B['sf'], v: string) => set({ sf: { ...f, [k]: v } })
    return (
      <div className="brow">
        <div className="bl">
          <h3 className="bh">
            <Icon n="grad" c="#28737d" /> [學生列表]
          </h3>
          <div className="sbox">
            <Icon n="search" />
            <input
              className="in"
              id="sfQ"
              placeholder="請輸入姓名/學號搜尋"
              value={f.q}
              onChange={(e) => sf('q', e.target.value)}
              aria-label="搜尋學生"
            />
          </div>
          <div className="filt">
            <div className="fld">
              <label htmlFor="sfL">級數篩選 :</label>
              <select className="in" id="sfL" value={f.level} onChange={(e) => sf('level', e.target.value)}>
                <Options items={['全部', ...LEVELS.map((x) => [x, x + '級'] as const), '新生（未分級）']} />
              </select>
            </div>
            <div className="fld">
              <label htmlFor="sfC">時段 :</label>
              <select className="in" id="sfC" value={f.code} onChange={(e) => sf('code', e.target.value)}>
                <Options items={['全部', ...Object.keys(SLOT_CODES)]} />
              </select>
            </div>
            <div className="fld">
              <label htmlFor="sfSp">身分別 :</label>
              <select className="in" id="sfSp" value={f.special} onChange={(e) => sf('special', e.target.value)}>
                <Options items={['全部', ...SPECIAL_STATUSES]} />
              </select>
            </div>
            <div className="fld">
              <label htmlFor="sfN">國籍 :</label>
              <select className="in" id="sfN" value={f.nat} onChange={(e) => sf('nat', e.target.value)}>
                <Options items={['全部', ...NATIONALITIES]} />
              </select>
            </div>
            <div className="fld">
              <label htmlFor="sfT">學生類型 :</label>
              <select className="in" id="sfT" value={f.type} onChange={(e) => sf('type', e.target.value)}>
                <Options
                  items={[
                    ['全部', '全部'],
                    ['new', '新生'],
                    ['cont', '延續生'],
                    ['ret', '回流生（空季續讀）'],
                  ]}
                />
              </select>
            </div>
            <div className="fld">
              <label htmlFor="sfSort">排序依據 :</label>
              <select
                className="in"
                id="sfSort"
                value={d.settings.sort}
                onChange={async (e) => {
                  const sort = e.target.value as keyof typeof STUDENT_SORTS
                  const r = await run(api.patch<{ settings: Data['settings'] }>('/settings', { sort }))
                  if (r) {
                    patch.settings(r.settings)
                    toast('學生列表改依「' + STUDENT_SORTS[sort] + '」排序')
                  }
                }}
              >
                <Options items={Object.entries(STUDENT_SORTS)} />
              </select>
            </div>
          </div>
          <div className="legend">
            {(['new', 'cont', 'ret'] as StudentType[]).map((k) => (
              <span key={k}>
                <i className="sw" style={{ background: STUDENT_TYPES[k].color }} />
                {STUDENT_TYPES[k].label}
              </span>
            ))}
            <span>
              <i className="sw" style={{ background: '#fff', boxShadow: '0 0 0 2px #b83a2e' }} />
              必排時段
            </span>
          </div>
          <div className="sub2">
            <Icon n="group" /> 符合[{f.level === '全部' ? '全部' : f.level.length === 1 ? f.level + '級' : f.level}
            ]學生名單
          </div>
          <div className="row" style={{ margin: '4px 0 10px' }}>
            <button
              className="btn sm pri"
              id="pickGo"
              disabled={!b!.picks.length}
              onClick={() => batchAdd([...b!.picks])}
            >
              <Icon n="plus" /> 批次排入勾選學生（{b!.picks.length}）
            </button>
            <button
              className="btn xs"
              id="pickAll"
              style={{ borderColor: 'var(--line2)' }}
              onClick={() => set({ picks: [...new Set([...b!.picks, ...p.items.map((s) => s.id)])] })}
            >
              本頁全選
            </button>
          </div>
          <div className="cards2">
            {p.items.length ? p.items.map((s) => SCard({ s })) : <p className="muted">無符合學生</p>}
          </div>
          {p.bar}
        </div>
        <div className="br">
          <h3 className="bh">[排課畫布]</h3>
          <div className="lab2">上課學生 :</div>
          <div className="counts">
            全部人數：{b!.cap} 人　可選人數：{students.length} 人　已選人數：
            <span style={{ color: cur.students.length > b!.cap ? '#b83a2e' : 'inherit' }}>
              {cur.students.length}
            </span>{' '}
            人
            {rm && cur.students.length > rm.cap && (
              <span className="chip red">
                {' '}
                <Icon n="warn" /> 超過教室容納 {rm.cap} 人
              </span>
            )}
          </div>
          <div className={'zone slot stud-zone' + (st.length ? ' filled' : '')} data-zone="s">
            {st.length ? (
              <>
                <div className="plist">
                  {pp.items.map((s) => (
                    <div key={s.id} className={'prow ' + STUDENT_TYPES[s.type].cls}>
                      <Icon n="user" />
                      <span className="pn">
                        [{s.zh} / {s.en}]
                      </span>
                      {s.forced && (
                        <span className="chip red">
                          <Icon n="flag" /> 必排
                        </span>
                      )}
                      <button className="sinfo" data-info={s.id} aria-label={s.zh + ' 詳細資訊'}>
                        !
                      </button>
                      <button
                        className="sx"
                        aria-label={'移除 ' + s.zh}
                        title="移除"
                        onClick={() => setCur({ students: cur.students.filter((x) => x !== s.id) })}
                      >
                        <Icon n="x" />
                      </button>
                    </div>
                  ))}
                </div>
                {st.length > 10 && pp.bar}
                <div className="addstrip">
                  <Icon n="plus" /> 拖曳學生卡片到此加入（可多張）
                </div>
              </>
            ) : (
              <div className="ph2">
                <Icon n="grad" />
                請將符合資格的[學生卡片]拖曳至此(可放置多張卡片)
              </div>
            )}
            <span className="droptxt">放開以加入學生</span>
          </div>
        </div>
      </div>
    )
  }

  function Btns() {
    return (
      <div className="row bbtns">
        <button className="btn big ok" id="bSave" disabled={saving} onClick={save}>
          <Icon n="save" /> {saving ? '儲存中…' : '儲存課程'}
        </button>
        <button className="btn big grey" id="bBack" onClick={() => nav(isEdit ? '/courses' : '/calendar')}>
          <Icon n="undo" /> 返回取消
        </button>
      </div>
    )
  }

  function ESec({ k, title, children }: { k: keyof typeof ESEC; title: string; children: React.ReactNode }) {
    return (
      <section className="esec">
        <button
          className="esh"
          aria-expanded={esec[k]}
          onClick={() => {
            const n = { ...esec, [k]: !esec[k] }
            Object.assign(ESEC, n)
            setEsec(n)
          }}
        >
          {title}
          <span className={'i chev' + (esec[k] ? '' : ' off')} dangerouslySetInnerHTML={{ __html: ICONS.chev }} />
        </button>
        <div className="esb" hidden={!esec[k]}>
          {children}
        </div>
      </section>
    )
  }

  function EditLayout() {
    return (
      <>
        <div className="ph">
          編輯課程：{b!.name}
          <span className="sub">
            {b!.type === '選修' ? '選修' : b!.level + '級'}・每{DAYS[b!.day - 1]} {tRange}（要改時段請在行事曆直接拖曳）
          </span>
        </div>
        {b!.multi > 1 && <div className="ctpanel">{ClassTabs()}</div>}
        {ESec({ k: 't', title: '選擇教師', children: <>{RowT()}</> })}
        {ESec({ k: 'r', title: '選擇教室', children: <>{RowR()}</> })}
        {ESec({
          k: 's',
          title: '選擇學生',
          children: (
            <>
              {RowS()}
              {Btns()}
            </>
          ),
        })}
      </>
    )
  }

  /* ---------- 排入規則（與原型相同的提醒） ---------- */
  async function dropTo(k: DragKind, id: string) {
    const bb = b!
    if (k === 't') {
      const tc = d.tById(id)
      if (!tc) return
      const busy = sameSlot.find((x) => x.teacher === id)
      const inB = bb.classes.findIndex((x, i) => i !== bb.active && x.teacher === id)
      if (busy || inB >= 0) {
        const ok = await confirmBox({
          title: '教師衝堂',
          okText: '仍要排入',
          msg: `${tc.name} 老師在 ${DAYS[bb.day - 1]} ${hl2(bb.start)} 已有課程（${busy ? busy.code : secCode(inB)}），確定仍要排入？`,
        })
        if (!ok) return
      } else if (!tc.wishes) {
        const ok = await confirmBox({
          title: '開課意願無回應',
          okText: '仍要排入',
          msg: `${tc.name} 老師本季尚未填寫開課意願（無回應）。確定仍要排入？`,
        })
        if (!ok) return
      }
      setCur({ teacher: id })
      const already =
        cur.teacher === id || (bb.editIds && d.courses.some((c) => bb.editIds!.includes(c.id) && c.teacher === id))
      const h = d.tHours(id) + (already ? 0 : bb.dur)
      if (h > tc.base)
        alertBox(
          '教師授課時數超過上限',
          <>
            {tc.name} 老師排入本課程後每週授課 <b>{h} 小時</b>，超過基本授課時數 {tc.base} 小時。
          </>,
          '仍要排入',
        )
      else toast(`已排入 ${tc.name} 老師`)
      return
    }
    if (k === 'r') {
      const r = d.rById(id)
      if (!r) return
      const used = sameSlot.find((x) => x.room === id)
      const inB = bb.classes.findIndex((x, i) => i !== bb.active && x.room === id)
      if (used || inB >= 0) {
        const ok = await confirmBox({
          title: '教室衝堂',
          kind: 'danger',
          okText: '仍要排入',
          msg: (
            <>
              {r.name} 在 {DAYS[bb.day - 1]} {hl2(bb.start)} 已被{' '}
              <b>{used ? used.code + ' ' + used.name : secCode(inB)}</b> 使用。
              <br />
              同一時段同一間教室將在行事曆上以紅色標記衝突。
            </>
          ),
        })
        if (!ok) return
      } else if (r.st !== '正常') {
        const ok = await confirmBox({
          title: '教室維護中',
          okText: '仍要排入',
          msg: `${r.name} 目前狀態為「${r.st}」。`,
        })
        if (!ok) return
      }
      setCur({ room: id })
      if (cur.students.length > r.cap)
        alertBox('人數超過教室容納上限', `目前已選 ${cur.students.length} 人，${r.name} 僅容納 ${r.cap} 人。`)
      else toast(`已排入 ${r.name}`)
      return
    }
    if (bb.type === '選修') return toast('選修課不排入學生')
    const s = d.sById(id)
    if (!s) return
    const busyS = sameSlot.find((x) => x.students.includes(id))
    if (busyS) {
      const ok = await confirmBox({
        title: '學生衝堂',
        kind: 'danger',
        okText: '仍要排入',
        msg: (
          <>
            <b>
              {s.zh}（{s.en}）
            </b>
            在 {DAYS[bb.day - 1]} {hl2(bb.start)} 已在{' '}
            <b>
              {busyS.code} {busyS.name}
            </b>{' '}
            上課，不能同時排入兩個班。
          </>
        ),
      })
      if (!ok) return
    }
    if (s.forced && !forcedOk(s.forced, bb.start)) {
      const ok = await confirmBox({
        title: '必排時段提醒',
        kind: 'danger',
        okText: '仍要排入（需註記原因）',
        msg: (
          <>
            <b>
              {s.zh}（{s.en}）
            </b>
            有必排時段：<b style={{ color: '#b83a2e' }}>{s.forced.slot}</b>
            <br />
            原因：{s.forced.why}
            <br />
            本課程時段為 {DAYS[bb.day - 1]} {hl2(bb.start)}，不符合必排時段。
          </>
        ),
      })
      if (!ok) return
    }
    addStudents([id], 1)
  }

  function addStudents(ids: string[], single: number) {
    setB((x) => {
      if (!x) return x
      const classes = x.classes.map((c, i) => {
        const rest = c.students.filter((s) => !ids.includes(s))
        return i === x.active ? { ...c, students: [...rest, ...ids] } : { ...c, students: rest }
      })
      const n = classes[x.active]!.students.length
      const rm = classes[x.active]!.room ? d.rById(classes[x.active]!.room!) : undefined
      setTimeout(() => {
        if (n > x.cap || (rm && n > rm.cap)) {
          if (single && n !== x.cap + 1 && !(rm && n === rm.cap + 1))
            return toast(`已排入 ${d.sById(ids[0]!)?.zh ?? ''}`)
          alertBox(
            '人數超過上限',
            `目前 ${n} 人，已超過${n > x.cap ? '課程人數上限 ' + x.cap : '教室容納 ' + rm!.cap} 人。`,
          )
        } else toast(single ? `已排入 ${d.sById(ids[0]!)?.zh ?? ''}` : `已批次排入 ${ids.length} 位學生`)
      }, 0)
      return { ...x, classes, picks: x.picks.filter((p) => !ids.includes(p)) }
    })
  }

  function batchAdd(ids: string[]) {
    const bb = b!
    const bad = ids.map(d.sById).filter((s): s is Student => !!s && !!s.forced && !forcedOk(s.forced, bb.start))
    if (!bad.length) return addStudents(ids, 0)
    openModal({
      title: '必排時段提醒',
      body: (
        <>
          <p>
            以下 {bad.length} 位學生的必排時段與本課程（{DAYS[bb.day - 1]} {hl2(bb.start)}）不符：
          </p>
          <table className="tbl z">
            <tbody>
              {bad.map((s) => (
                <tr key={s.id}>
                  <td>
                    <b>{s.zh}</b> {s.en}
                  </td>
                  <td style={{ color: '#b83a2e' }}>{s.forced!.slot}</td>
                  <td className="small">{s.forced!.why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ),
      foot: (
        <>
          <button
            className="btn big pri"
            id="baSkip"
            onClick={() => {
              closeModal()
              addStudents(
                ids.filter((i) => !bad.some((s) => s.id === i)),
                0,
              )
            }}
          >
            略過這 {bad.length} 位，排入其他
          </button>
          <button
            className="btn big red"
            id="baAll"
            onClick={() => {
              closeModal()
              addStudents(ids, 0)
            }}
          >
            全部排入
          </button>
          <button className="btn big grey" onClick={closeModal}>
            <Icon n="undo" /> 返回
          </button>
        </>
      ),
    })
  }

  /* ---------- 儲存 ---------- */
  async function save() {
    const bb = b!
    const name = bb.name.trim() || bb.subject
    const miss = bb.classes.map((c, i) => (!c.teacher || !c.room ? secCode(i) : null)).filter(Boolean)
    if (miss.length) return alertBox('資料未完成', `${miss.join('、')} 尚未排入教師或教室，請完成後再儲存。`)
    if (bb.type !== '選修') {
      const noS = bb.classes.map((c, i) => (c.students.length ? null : secCode(i))).filter(Boolean)
      if (noS.length)
        return alertBox(
          '尚未排入學生',
          <>
            {noS.join('、')} 還沒有排入學生。
            <br />
            只有選修課可以不排學生；一般課程與小班課程都需要排入學生才能儲存。
          </>,
        )
    }
    setSaving(true)
    let courses: Course[] | null = null
    let made: string[] = []
    if (bb.editIds) {
      // 編輯：逐班更新教師、教室、學生
      for (const c of bb.classes) {
        if (!c.id) continue
        const r = await run(
          api.patch<{ courses: Course[] }>('/courses/' + c.id, {
            name,
            cap: bb.cap,
            teacher: c.teacher,
            room: c.room,
            students: c.students,
          }),
        )
        if (!r) return setSaving(false)
        courses = r.courses
      }
      made = bb.classes.flatMap((c) => (c.id ? [c.id] : []))
    } else {
      const days = [bb.day, ...bb.days].sort()
      const repeat =
        (days.length > 1 ? '每' + days.map((x) => DAYS[x - 1]!.slice(1)).join('、') + '・' : '') + repText(bb)
      const body = days.flatMap((day) =>
        bb.classes.map((c) => ({
          term: TERM,
          type: bb.type,
          name,
          level: bb.type === '選修' ? '—' : bb.level,
          day,
          start: bb.start,
          dur: bb.dur,
          teacher: c.teacher,
          room: c.room,
          cap: bb.cap,
          students: bb.type === '選修' ? [] : c.students,
          repeat,
          status: '正常',
        })),
      )
      const r = await run(api.post<{ ids: string[]; courses: Course[] }>('/courses', { courses: body }))
      if (!r) return setSaving(false)
      courses = r.courses
      made = r.ids
    }
    setSaving(false)
    if (!courses) return
    patch.courses(courses)
    const set_ = new Set(made)
    const mine = courses.filter((c) => set_.has(c.id))
    const days = [...new Set(mine.map((c) => c.day))].sort()
    nav('/calendar')
    setTimeout(() => {
      toast(
        `${bb.editIds ? '已更新課程' : '已建立課程'}：${[...new Set(mine.map((m) => m.code))].join('、')} ${name}（${days.map((x) => DAYS[x - 1]).join('、')}）`,
      )
      // 儲存後的衝突用最新資料重新計算
      const all = courses!
      const cf: string[] = []
      for (const a of mine)
        for (const o of all) {
          if (o.id === a.id || o.term !== a.term || !overlap(a, o)) continue
          if (set_.has(o.id) && o.id < a.id) continue
          if (o.room === a.room) cf.push(`${a.code}／${o.code}（教室重複）`)
          if (o.teacher === a.teacher) cf.push(`${a.code}／${o.code}（教師重複）`)
          if (a.students.some((s) => o.students.includes(s))) cf.push(`${a.code}／${o.code}（學生重複）`)
        }
      if (cf.length)
        alertBox(
          '衝堂提醒',
          <>
            課程有 {cf.length} 筆衝突：
            <br />
            {cf.map((x, i) => (
              <span key={i}>
                {x}
                <br />
              </span>
            ))}
          </>,
        )
    }, 250)
  }
}
