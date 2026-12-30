// 建立／編輯課程：左邊卡片清單，右邊排課畫布；拖曳（或點兩下）把教師、教室、學生排進去
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  canTeach,
  CLASS_MAX,
  CLASS_MIN,
  conflicts,
  courseTime,
  daysName,
  DAYS,
  EQUIPMENT,
  hl2,
  hs,
  levelName,
  LEVELS,
  lowClass,
  MAX_PARALLEL,
  NATIONALITIES,
  NO_LEVEL,
  overlap,
  slotCodesOf,
  slotShort,
  slotsOf,
  slotTag,
  STUDENT_SORTS,
  STUDENT_TYPES,
  studentIssues,
  subjectKind,
  WEEKDAYS,
  weeklyHours,
  WISH_NAMES,
  wishRank,
  type Course,
  type CourseStatus,
  type CourseType,
  type Student,
  type StudentType,
} from '@sched/shared'
import { api } from '../../lib/api'
import { ICONS } from '../../lib/icons'
import { usePhone } from '../../lib/useMedia'
import { run, useData, usePatch, type Data } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { alertBox, closeModal, confirmBox, openModal, toast } from '../../ui/store'
import { Check, Options, SearchBox, sortStudents, usePager } from '../common'
import { openConflicts, openIssues, type HardIssue } from '../issues'
import { openSubjectForm } from '../settings/SubjectForm'
import { RoomCard, StudentCard, StudentRow, TeacherCard } from './cards'
import { useCardDrag, type DragKind } from './dnd'
import { PhoneBuilder, type Step } from './PhoneBuilder'
import {
  ALL,
  busyCourses,
  classCode,
  emptyClass,
  initB,
  levelOf,
  loadB,
  newB,
  planOf,
  repeatOf,
  subjectsOf,
  type B,
  type Cls,
} from './model'
import { found } from '../../lib/search'

/** 以網址和季別當 key：從「新增」切到「編輯」、換一門課或換季別時，狀態整個重來 */
export default function BuilderRoute() {
  const loc = useLocation()
  const { id } = useParams()
  const d = useData()
  const key = [loc.pathname, loc.search, d.term].join('|')
  if (id && d.cById(id)?.term !== d.term)
    return (
      <div className="panel">
        <h2>找不到課程</h2>
        <p className="muted">這門課不在目前的季別，或已經被刪除。</p>
        <Link className="btn ol" to="/courses">
          返回課程管理
        </Link>
      </div>
    )
  return <BuilderPage key={key} />
}

// 編輯頁三個區塊的收合狀態，離開再回來時保留
const OPEN = { t: true, r: true, s: true }
type Sec = keyof typeof OPEN

function BuilderPage() {
  const d = useData()
  const patch = usePatch()
  const nav = useNavigate()
  const { id: editId } = useParams()
  const [params] = useSearchParams()
  const isEdit = !!editId
  const [b, setB] = useState<B>(() => (editId ? loadB(d, editId) : null) ?? initB(d, params))
  const [open, setOpen] = useState(OPEN)
  const [saving, setSaving] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  const set = (p: Partial<B>) => setB((x) => ({ ...x, ...p }))
  const cur = b.classes[b.active] ?? b.classes[0]!
  const setCls = (i: number, p: Partial<Cls>) =>
    setB((x) => ({ ...x, classes: x.classes.map((c, j) => (j === i ? { ...c, ...p } : c)) }))
  const code = (i: number) => classCode(d, b, i)
  const tour = d.program === 'tour'
  const elective = b.type === '選修'
  const multi = b.classes.length
  const when = `${daysName(b.days)} ${hs(b.start)}–${hs(b.start + b.dur)}`

  const busy = useMemo(() => busyCourses(d, b), [d, b])
  const mine = useMemo(() => d.list.filter((c) => !b.editIds.includes(c.id)), [d, b.editIds])
  /** 學生已經在哪些班（不含正在編輯的這一組） */
  const seats = useMemo(() => {
    const m = new Map<string, { code: string; id: string; hit: boolean }[]>()
    for (const c of mine)
      for (const s of c.students) m.set(s, [...(m.get(s) ?? []), { code: c.code, id: c.id, hit: overlap(c, b) }])
    return m
  }, [mine, b])

  /* ---------- 篩選與排序 ---------- */
  // 可授這一級 → 志願序 → 其他志願 → 非志願 → 無回應；同時段已有課的排最後
  const rank = (t: Data['teachers'][number]) => {
    const w = wishRank(t, b.subject)
    return (
      (busy.some((c) => c.teacher === t.id) ? 200 : 0) +
      (canTeach(t, levelOf(b)) ? 0 : 100) +
      (w === undefined ? 20 : w === null ? 10 : w)
    )
  }
  const teachers = d.teachers
    .filter((t) => {
      const f = b.tf
      if (!t.active || (f.type !== ALL && t.type !== f.type) || (f.level && !canTeach(t, levelOf(b)))) return false
      if (f.wish === ALL) return true
      if (f.wish === '無回應') return !t.wishes
      if (f.wish === '其他') return t.others.length > 0
      return t.wishes?.[WISH_NAMES.indexOf(f.wish as (typeof WISH_NAMES)[number])] === b.subject
    })
    .map((t, i) => ({ t, i, k: rank(t) }))
    .sort((x, y) => x.k - y.k || x.i - y.i)
    .map((x) => x.t)
  const rooms = d.rooms.filter((r) => r.st !== '停用' && b.rf.eq.every((e) => r.eq.includes(e)) && r.cap >= b.rf.cap)
  const placed = new Set(b.classes.flatMap((c) => c.students))
  const seatRank = (s: Student) => {
    const at = seats.get(s.id)
    return !at ? 0 : at.some((x) => x.hit) ? 2 : 1
  }
  const f = b.sf
  const students = sortStudents(
    d.students.filter(
      (s) =>
        s.active &&
        !placed.has(s.id) &&
        (f.level === ALL || (f.level === 'new' ? s.type === 'new' && s.level === '—' : s.level === f.level)) &&
        (f.nat === ALL || s.nat === f.nat) &&
        (f.type === ALL || s.type === f.type) &&
        (f.special === ALL || s.special === f.special) &&
        (f.code === ALL || f.code.split(',').includes(s.code)) &&
        (f.place === ALL || (f.place === '未編班') === !seats.has(s.id)) &&
        found(f.q, s.zh, s.en, s.id),
    ),
    d.settings,
  )
    .map((s, i) => ({ s, i, k: seatRank(s) }))
    .sort((x, y) => x.k - y.k || x.i - y.i)
    .map((x) => x.s)

  const phone = usePhone()
  const pt = usePager(teachers, 4, JSON.stringify([b.tf, b.subject, b.level]))
  const pr = usePager(rooms, 4, JSON.stringify(b.rf))
  const ps = usePager(students, phone ? 10 : 6, JSON.stringify(f) + d.settings.sort)
  const curStudents = cur.students.map(d.sById).filter((s): s is Student => !!s)
  const pp = usePager(curStudents, 10, b.active)

  useCardDrag(root, !phone, {
    onDrop: (k, id, cls) => place(k, id, cls),
    onQuickAdd: (k, id) => place(k, id),
    onWrongZone: (z) =>
      toast(z === 't' ? '這裡只能放教師卡片' : z === 'r' ? '這裡只能放教室卡片' : '這裡只能放學生卡片'),
  })
  useEffect(() => {
    if (!isEdit && window.innerWidth >= 1100) document.getElementById('bName')?.focus({ preventScroll: true })
  }, [isEdit])

  /* ---------- 排入規則 ---------- */
  function place(k: DragKind, id: string, cls?: number) {
    if (k === 't') return placeTeacher(id)
    if (k === 'r') return placeRoom(id)
    if (elective) return toast('選修課不排入學生')
    addStudents([id], cls ?? b.active)
  }

  function placeTeacher(id: string) {
    const t = d.tById(id)
    if (!t) return
    const hit = busy.find((x) => x.teacher === id)
    const also = b.classes.findIndex((x, i) => i !== b.active && x.teacher === id)
    const key = (k: string) => ['bt', k, id, b.days.join(''), b.start, b.dur, levelOf(b)].join('|')
    const hard: HardIssue[] = []
    if (hit || also >= 0)
      hard.push({
        key: key('busy'),
        title: '教師衝堂',
        text: `${daysName(b.days)} ${hl2(b.start)} 已有課程（${hit ? hit.code : code(also)}）`,
      })
    if (!t.wishes) hard.push({ key: key('wish'), title: '開課意願無回應', text: '本季尚未填寫開課意願。' })
    if (!canTeach(t, levelOf(b)))
      hard.push({
        key: key('level'),
        title: '可授課級數不符',
        text: t.lv.length
          ? `勾選的可授課級數是 ${t.lv.join('、')} 級，本課程是 ${b.level} 級。`
          : `還沒勾選可授課級數，本課程是 ${b.level} 級。`,
      })
    openIssues(d, {
      title: hard.length > 1 ? `${t.name} 老師有 ${hard.length} 項提醒` : (hard[0]?.title ?? ''),
      intro: `確定要排入 ${t.name} 老師嗎？`,
      hard,
      onOk: () => {
        setCls(b.active, { teacher: id })
        const old = d.courses
          .filter((c) => b.editIds.includes(c.id) && c.teacher === id)
          .reduce((a, c) => a + weeklyHours(c), 0)
        const n = b.classes.filter((c, i) => (i === b.active ? id : c.teacher) === id).length
        const h = d.tHours(id) - old + n * b.dur * b.days.length
        if (h > t.base)
          alertBox(
            '教師授課時數超過上限',
            <>
              {t.name} 老師排入本課程後每週授課 <b>{h} 小時</b>，超過基本授課時數 {t.base} 小時。
              <br />
              老師已排入，不適合的話可以移除或換人。
            </>,
          )
        else toast(`已排入 ${t.name} 老師`)
      },
    })
  }

  function placeRoom(id: string) {
    const r = d.rById(id)
    if (!r) return
    const used = busy.find((x) => x.room === id)
    const also = b.classes.findIndex((x, i) => i !== b.active && x.room === id)
    const key = (k: string) => ['br', k, id, b.days.join(''), b.start, b.dur].join('|')
    const hard: HardIssue[] = []
    if (used || also >= 0)
      hard.push({
        key: key('used'),
        title: '教室衝堂',
        text: `${r.name} 在 ${daysName(b.days)} ${hl2(b.start)} 已被 ${used ? `${used.code} ${used.name}` : code(also)} 使用。仍要排入的話，行事曆會以紅色標記衝突。`,
      })
    if (r.st !== '正常') hard.push({ key: key('st'), title: `教室${r.st}`, text: `${r.name} 目前狀態為「${r.st}」。` })
    openIssues(d, {
      title: hard.length > 1 ? `${r.name} 有 ${hard.length} 項提醒` : (hard[0]?.title ?? ''),
      hard,
      onOk: () => {
        setCls(b.active, { room: id })
        if (cur.students.length > r.cap)
          alertBox('人數超過教室容納上限', `目前已選 ${cur.students.length} 人，${r.name} 僅容納 ${r.cap} 人。`)
        else toast(`已排入 ${r.name}`)
      },
    })
  }

  /** 排入學生：班級之間移動直接完成；從列表排入時檢查重複排班、衝堂與必排時段，提醒會列出姓名 */
  function addStudents(ids: string[], ci: number) {
    const at = (id: string) => b.classes.findIndex((x) => x.students.includes(id))
    const todo = ids.filter((id) => at(id) !== ci)
    if (!todo.length) return
    const fresh = todo.filter((id) => at(id) < 0)
    const moving = !fresh.length
    const put = (list: string[]) => {
      if (!list.length) return toast('沒有排入學生')
      const drop = new Set(list)
      setB((x) => ({
        ...x,
        picks: x.picks.filter((i) => !drop.has(i)),
        classes: x.classes.map((c, i) => {
          const rest = c.students.filter((s) => !drop.has(s))
          return { ...c, students: i === ci ? [...rest, ...list] : rest }
        }),
      }))
      const c = b.classes[ci]!
      const rm = c.room ? d.rById(c.room) : undefined
      const limit = Math.min(b.cap, rm?.cap ?? Infinity)
      const n = c.students.filter((s) => !drop.has(s)).length + list.length
      const name = d.sById(list[0]!)?.zh ?? ''
      if (n > limit && c.students.length <= limit)
        return alertBox(
          '人數超過上限',
          `${code(ci)} 目前 ${n} 人，已超過${rm && rm.cap <= b.cap ? `教室容納 ${rm.cap}` : `課程人數上限 ${b.cap}`} 人。`,
        )
      const to = multi > 1 ? `：${code(ci)}` : ''
      toast(
        moving
          ? `${name} 已移到 ${code(ci)}`
          : list.length === 1
            ? `已排入 ${name}${to}`
            : `已批次排入 ${list.length} 位學生${to}`,
      )
    }
    openIssues(d, {
      title: '學生排課提醒',
      intro: `排入 ${code(ci)}（${when}）前，請確認：`,
      rows: studentIssues(
        fresh.map(d.sById).filter((s): s is Student => !!s),
        { days: b.days, start: b.start, dur: b.dur, exclude: b.editIds },
        d.list,
        { term: d.term, program: d.program, level: b.level },
      ),
      ok: todo.length > 1 ? '全部排入' : '仍要排入',
      onOk: () => put(todo),
      onSkip: todo.length > 1 ? (bad) => put(todo.filter((i) => !bad.has(i))) : undefined,
    })
  }

  /** 換時間：檢查教師、教室與每位已排入的學生，提醒後才改 */
  function changeTime(p: Partial<Pick<B, 'days' | 'start' | 'dur'>>) {
    const t = { days: b.days, start: b.start, dur: b.dur, ...p }
    if (!t.days.length) return toast('至少要有一個上課日')
    if (t.start + t.dur > 18) t.dur = 18 - t.start
    t.days = [...t.days].sort((x, y) => x - y)
    const occupied = [...mine, ...d.others].filter((c) => overlap(c, t))
    const hard = new Map<string, HardIssue>()
    for (const c of b.classes)
      for (const x of occupied) {
        const add = (text: string) =>
          hard.set(text, { key: ['bm', t.days.join(''), t.start, t.dur, text].join('|'), text })
        if (c.teacher && x.teacher === c.teacher) add(`教師 ${d.tName(c.teacher)} 在 ${courseTime(x)} 已有 ${x.code}`)
        if (c.room && x.room === c.room) add(`教室 ${c.room} 在 ${courseTime(x)} 已被 ${x.code} 使用`)
      }
    openIssues(d, {
      title: '換時間提醒',
      intro: (
        <>
          上課時間：{when} → <b>{courseTime(t)}</b>
        </>
      ),
      hard: [...hard.values()],
      rows: studentIssues(
        b.classes
          .flatMap((c) => c.students)
          .map(d.sById)
          .filter((s): s is Student => !!s),
        { ...t, exclude: b.editIds },
        d.list,
        { term: d.term, program: d.program, fromStart: b.start, skipOther: true },
      ),
      ok: '仍要換時間',
      onOk: () => {
        set(t)
        if (isEdit) toast(`上課時間改為 ${courseTime(t)}，按「儲存課程」後生效`)
      },
    })
  }

  function setClassCount(n: number) {
    const lost = b.classes.slice(n).some((c) => c.id || c.teacher || c.room || c.students.length)
    const apply = () =>
      setB((x) => {
        const classes = x.classes.slice(0, n)
        while (classes.length < n) classes.push(emptyClass())
        return { ...x, classes, active: Math.min(x.active, n - 1) }
      })
    if (!lost) return apply()
    confirmBox({
      title: '減少開班數',
      msg: `${b.classes
        .map((_, i) => (i >= n ? code(i) : ''))
        .filter(Boolean)
        .join('、')} 已經排了老師、教室或學生，減少後會清空${isEdit ? '，儲存後這些班會刪除' : ''}。`,
      okText: '確認減少',
      kind: 'danger',
    }).then((ok) => ok && apply())
  }
  async function removeClass(i: number) {
    const c = b.classes[i]!
    if (c.students.length || c.teacher || c.room) {
      const ok = await confirmBox({
        title: '移除畫布',
        msg: `${code(i)} 已排入 ${c.students.length} 位學生${c.teacher ? `、${d.tName(c.teacher)} 老師` : ''}，移除後會清空這個班${c.id ? '，儲存後這個班會刪除' : ''}。`,
        okText: '確認移除',
        kind: 'danger',
      })
      if (!ok) return
    }
    setB((x) => ({
      ...x,
      classes: x.classes.filter((_, j) => j !== i),
      active: Math.max(0, Math.min(x.active, x.classes.length - 2)),
    }))
    toast('已移除畫布')
  }
  function addClass() {
    if (multi >= MAX_PARALLEL) return
    setB((x) => ({ ...x, classes: [...x.classes, emptyClass()], active: x.classes.length }))
    toast(`已新增 ${classCode(d, { ...b, classes: [...b.classes, emptyClass()] }, multi)} 畫布，記得排入老師和教室`)
  }
  function moveDialog(sid: string) {
    const s = d.sById(sid)
    openModal({
      title: `${s?.zh ?? ''} 移到其他班`,
      cls: 'sm',
      body: (
        <div className="mvl">
          {b.classes.map((c, i) =>
            c.students.includes(sid) ? null : (
              <button
                key={i}
                type="button"
                className="btn ol2"
                onClick={() => {
                  closeModal()
                  addStudents([sid], i)
                }}
              >
                {code(i)}
                <small>{c.students.length} 人</small>
              </button>
            ),
          )}
        </div>
      ),
      foot: (
        <button type="button" className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回取消
        </button>
      ),
    })
  }

  /* ---------- 儲存 ---------- */
  /** 目前排的這一班是草稿：儲存就是發布 */
  const isDraft = isEdit && cur.st === '草稿'
  // 同時段多班一起編輯時，存草稿／發布只影響目前選的班和新加的班，其他班維持原本的狀態
  const mineToo = (c: Cls, i: number) => i === b.active || !c.st
  async function saveDraft() {
    if (isEdit && cur.st === '正常') {
      const ok = await confirmBox({
        title: '改存成草稿',
        okText: '存成草稿',
        msg: '這門課已經發布。改存成草稿後，老師會暫時看不到這門課，要重新發布才會出現。',
      })
      if (!ok) return
    }
    return save('草稿')
  }
  async function save(status: CourseStatus = '正常') {
    const stOf = (c: Cls, i: number) => (mineToo(c, i) ? status : c.st!)
    const list = (bad: (c: Cls) => boolean) =>
      b.classes.map((c, i) => (stOf(c, i) === '正常' && bad(c) ? code(i) : '')).filter(Boolean)
    const later = (
      <>
        <br />
        還沒決定的話，可以先按「存成草稿」。
      </>
    )
    const miss = list((c) => !c.teacher || !c.room)
    if (miss.length)
      return alertBox(
        '資料未完成',
        <>
          {miss.join('、')} 尚未排入教師或教室，請完成後再儲存。
          {later}
        </>,
      )
    const none = elective ? [] : list((c) => !c.students.length)
    if (none.length)
      return alertBox(
        '尚未排入學生',
        <>
          {none.join('、')} 還沒有排入學生。
          <br />
          只有選修課可以不排學生；{tour ? '團體' : '小班'}課程需要排入學生才能儲存。
          {later}
        </>,
      )
    const name = b.subject
    const courses = b.classes.map((c, i) => ({
      ...(c.id ? { id: c.id } : {}),
      term: d.term,
      type: b.type,
      name,
      level: levelOf(b),
      days: b.days,
      start: b.start,
      dur: b.dur,
      teacher: c.teacher,
      room: c.room,
      cap: b.cap,
      students: elective ? [] : c.students,
      repeat: repeatOf(d, b),
      status: stOf(c, i),
    }))
    setSaving(true)
    const r = await run(
      isEdit
        ? api.put<{ ids: string[]; courses: Course[] }>('/courses/group', { ids: b.editIds, courses })
        : api.post<{ ids: string[]; courses: Course[] }>('/courses', { courses }),
    )
    setSaving(false)
    if (!r) return
    patch.courses(r.courses)
    const made = r.courses.filter((c) => r.ids.includes(c.id))
    nav(b.plan ? '/students/compare' : '/calendar')
    // 等換頁完成再提示，否則會被換頁時的「關閉彈窗」一起關掉
    setTimeout(() => {
      const did = status === '草稿' ? '已儲存草稿' : isDraft ? '已發布課程' : isEdit ? '已更新課程' : '已建立課程'
      toast(`${did}：${made.map((c) => c.code).join('、')} ${name}（${daysName(b.days)}）`)
      const hit = conflicts(r.courses, d.terms).some((x) => r.ids.includes(x.a.id) || r.ids.includes(x.b.id))
      if (hit) openConflicts('衝堂提醒', '課程已儲存，目前有以下衝突：', r.ids)
    }, 250)
  }

  /* ---------- 版面區塊 ---------- */
  const startOptions = [
    ...slotsOf(d.program).map(
      (s, i) => [String(s[0]), `時段${i + 1}　${hs(s[0])}–${hs(Math.min(18, s[0] + b.dur))}`] as const,
    ),
    ...(slotsOf(d.program).some((s) => s[0] === b.start)
      ? []
      : [[String(b.start), `${hs(b.start)}–${hs(b.start + b.dur)}`] as const]),
  ]
  const weekdays = (
    <div className="wdays" role="group" aria-label="上課星期">
      {DAYS.map((x, i) => {
        const on = b.days.includes(i + 1)
        return (
          <label key={x} className={on ? 'on' : ''}>
            <input
              type="checkbox"
              className="vh"
              checked={on}
              onChange={() => changeTime({ days: on ? b.days.filter((n) => n !== i + 1) : [...b.days, i + 1] })}
            />
            {x}
          </label>
        )
      })}
    </div>
  )

  const kind = subjectKind(b.type, d.program)
  const names = subjectsOf(d, b.type, b.type === d.cById(b.editIds[0] ?? '')?.type ? b.was : undefined)
  const form = (
    <>
      <div className="bform">
        <div className="fld">
          <label htmlFor="bTerm">季別 :</label>
          <input className="in" id="bTerm" value={d.term} readOnly title="依目前選擇的季別，可在行事曆或課程管理切換" />
        </div>
        <div className="fld">
          <label htmlFor="bType">課程類型 :</label>
          <select
            className="in"
            id="bType"
            value={b.type}
            onChange={(e) => {
              const type = e.target.value as CourseType
              const base = newB(d)
              set({
                type,
                subject: subjectsOf(d, type)[0] ?? '',
                days: type === '選修' ? [b.days[0] ?? 1] : [...WEEKDAYS],
                dur: type === '選修' ? 2 : base.dur,
                cap: base.cap,
                classes: type === '選修' ? b.classes.map((c) => ({ ...c, students: [] })) : b.classes,
              })
            }}
          >
            <Options
              items={[
                ['小班', tour ? '團體課程' : `小班課程（${CLASS_MIN}–${CLASS_MAX} 人）`],
                ['選修', '選修課程'],
              ]}
            />
          </select>
        </div>
        <div className="fld bnm">
          <label htmlFor="bSub">課程名稱 :</label>
          <div className="pair nmadd">
            <select className="in" id="bSub" value={b.subject} onChange={(e) => set({ subject: e.target.value })}>
              {!b.subject && <option value="">請先新增課程名稱</option>}
              <Options
                items={names.map((n) => [n, d.subjectNames(kind).includes(n) ? n : `${n}（已停用）`] as const)}
              />
            </select>
            <button
              type="button"
              className="btn ol2"
              title="清單沒有的課程，可以直接新增"
              onClick={() => openSubjectForm({ kind, onDone: (name) => set({ subject: name }) })}
            >
              <Icon n="plus" /> <span>新增名稱</span>
            </button>
          </div>
        </div>
        <div className="fld">
          <label htmlFor="bLv">級數 :</label>
          <select
            className="in"
            id="bLv"
            disabled={elective || tour}
            value={elective ? NO_LEVEL : b.level}
            onChange={(e) => set({ level: e.target.value, sf: { ...f, level: e.target.value } })}
          >
            <Options
              items={elective || tour ? [[NO_LEVEL, '不分級']] : LEVELS.map((l) => [l, levelName(l)] as const)}
            />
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
            value={b.cap}
            onChange={(e) => set({ cap: Math.max(1, Math.min(60, Number(e.target.value) || 1)) })}
          />
        </div>
        <div className="fld">
          <label htmlFor="bStart">上課時段 :</label>
          <select
            className="in"
            id="bStart"
            value={b.start}
            onChange={(e) => changeTime({ start: Number(e.target.value) })}
          >
            <Options items={startOptions} />
          </select>
        </div>
        <div className="fld">
          <label htmlFor="bMulti">同時段開班數 :</label>
          <select className="in" id="bMulti" value={multi} onChange={(e) => setClassCount(Number(e.target.value))}>
            <Options
              items={Array.from({ length: MAX_PARALLEL }, (_, k) => k + 1).map(
                (n) =>
                  [
                    String(n),
                    n === 1
                      ? '1 班'
                      : `${n} 班（${classCode(d, b, 0, n)}～${classCode(d, b, n - 1, n).replace(/^.*-/, '-')}）`,
                  ] as const,
              )}
            />
          </select>
        </div>
        <div className="fld">
          <label htmlFor="bDur">每天上課時數 :</label>
          <select className="in" id="bDur" value={b.dur} onChange={(e) => changeTime({ dur: Number(e.target.value) })}>
            <Options
              items={[1, 2, 3, 4].filter((n) => b.start + n <= 18).map((n) => [String(n), n + ' 小時'] as const)}
            />
          </select>
        </div>
        <div className="fld">
          <label htmlFor="bRep">重複設定 :</label>
          <div className="pair">
            <select
              className="in"
              id="bRep"
              value={b.rule}
              onChange={(e) => set({ rule: e.target.value as B['rule'] })}
            >
              <Options items={['每週', '每兩週', '不重複']} />
            </select>
            <select
              className="in"
              aria-label="結束方式"
              disabled={b.rule === '不重複'}
              value={b.endMode}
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
            {b.endMode === 'until' ? (
              <input
                className="in"
                type="date"
                aria-label="重複直到"
                disabled={b.rule === '不重複'}
                value={b.until}
                min={d.cur.start}
                max={d.cur.end}
                onChange={(e) => set({ until: e.target.value || d.cur.end })}
              />
            ) : (
              <div className="unit">
                <input
                  className="in"
                  type="number"
                  min={1}
                  max={30}
                  aria-label="重複次數"
                  disabled={b.rule === '不重複'}
                  value={b.count}
                  onChange={(e) => set({ count: Math.max(1, Math.min(30, Number(e.target.value) || 1)) })}
                />
                <span>次</span>
              </div>
            )}
          </div>
        </div>
        <div className="fld span2">
          <label>上課星期（可複選） :</label>
          {weekdays}
        </div>
      </div>
      <div className="row fbtns">
        <span className="small muted">
          {elective
            ? '選修課程：每門每週 1 或 2 小時，先公開課程，不預先排入學生。'
            : tour
              ? '團體課程：以團為單位，不分級。'
              : `小班課程：每班約 ${CLASS_MIN}–${CLASS_MAX} 人，週一至週五每天上課。`}
          目前每週 {b.dur * b.days.length} 小時。
        </span>
        <button
          type="button"
          className="btn ol right"
          onClick={() => {
            setB(b.plan ? initB(d, params) : { ...newB(d), days: b.days, start: b.start })
            toast('已清除資料')
          }}
        >
          清除資料
        </button>
      </div>
    </>
  )

  const planNote = () => {
    const { level, code: k } = b.plan!
    const r = planOf(d, level, k)
    const wait = [...r.own, ...r.merged].filter((s) => s.level === '—').length
    return (
      <div className="note blue plannote">
        <Icon n="info" c="#4a5b66" />
        <div>
          <b>
            已從「時段意願與開班」帶入：{level}級・{b.subject}・{slotCodesOf(d.program)[k]}・{multi} 班
          </b>
          <br />
          學生列表已篩選好想上這個時段的學生{r.from.length > 0 && `（含${r.from.map(slotTag).join('、')} 併入）`}。
          {wait > 0 && `另有 ${wait} 位新生還沒判定級數，判定完成後才會出現在列表。`}
          請排好老師、教室和學生，再按最下方「儲存課程」。
        </div>
      </div>
    )
  }

  const classTabs = multi > 1 && (
    <div className="ctbar">
      <b>
        同時段 {multi} 個班級{isEdit && `（${b.was}・${when}）`}，點選切換要調整的班級
      </b>
      <div className="classtabs" role="tablist">
        {b.classes.map((c, i) => (
          <button
            key={i}
            type="button"
            role="tab"
            aria-selected={i === b.active}
            className={i === b.active ? 'on' : ''}
            onClick={() => set({ active: i })}
          >
            {code(i)}
            <small>
              {c.teacher ? d.tName(c.teacher) : '未排教師'}・{c.room || '未排教室'}・
              {elective ? '選修' : `${c.students.length}/${b.cap}人`}
            </small>
          </button>
        ))}
      </div>
    </div>
  )

  const zone = (kind: 't' | 'r') => {
    const lab = kind === 't' ? '教師' : '教室'
    const t = kind === 't' && cur.teacher ? d.tById(cur.teacher) : undefined
    const r = kind === 'r' && cur.room ? d.rById(cur.room) : undefined
    if (!t && !r)
      return (
        <div className="zone slot" data-zone={kind}>
          <div className="ph2">
            <Icon n={kind === 't' ? 'teacherBoardBlk' : 'schoolBlk'} />
            請將[{lab}卡片]拖曳至此
          </div>
          <span className="droptxt">放開以排入{lab}</span>
        </div>
      )
    return (
      <div className="zone slot filled" data-zone={kind}>
        <div className="slotwrap">
          {t && (
            <TeacherCard
              t={t}
              b={b}
              busy={busy.find((c) => c.teacher === t.id)}
              onRemove={() => setCls(b.active, { teacher: '' })}
            />
          )}
          {r && (
            <RoomCard
              r={r}
              b={b}
              used={busy.find((c) => c.room === r.id)}
              onRemove={() => setCls(b.active, { room: '' })}
            />
          )}
        </div>
        <p className="slothint">
          <Icon n="swap" /> 拖曳其他{lab}卡片到此可直接替換
        </p>
        <span className="droptxt">放開以替換{lab}</span>
      </div>
    )
  }

  const filterT = (
    <>
      <div className="filt">
        <div className="fld">
          <label htmlFor="tfW">志願篩選 :</label>
          <select
            className="in"
            id="tfW"
            value={b.tf.wish}
            onChange={(e) => set({ tf: { ...b.tf, wish: e.target.value } })}
          >
            <Options items={[ALL, ...WISH_NAMES, '其他', '無回應']} />
          </select>
        </div>
        <div className="fld">
          <label htmlFor="tfT">專兼任 :</label>
          <select
            className="in"
            id="tfT"
            value={b.tf.type}
            onChange={(e) => set({ tf: { ...b.tf, type: e.target.value } })}
          >
            <Options items={[ALL, '專任', '兼任']} />
          </select>
        </div>
      </div>
      {!tour && !elective && (
        <div className="small" style={{ margin: '2px 0 4px' }}>
          <Check checked={b.tf.level} onChange={(v) => set({ tf: { ...b.tf, level: v } })}>
            僅顯示可授此級數的老師
          </Check>
        </div>
      )}
    </>
  )
  const rowT = (
    <div className="brow">
      <div className="bl">
        <h3 className="bh">
          <Icon n="teacherBoard" c="#28737d" /> [可授課教師清單]
        </h3>
        {filterT}
        <p className="small muted" style={{ margin: '0 0 8px' }}>
          依{tour || elective ? '' : '可授級數與'}志願序排列，符合的在前面。
        </p>
        <div className="cards2">
          {pt.items.map((t) => (
            <TeacherCard key={t.id} t={t} b={b} busy={busy.find((c) => c.teacher === t.id)} />
          ))}
          {!pt.items.length && <p className="muted">無符合教師</p>}
        </div>
        {pt.bar}
      </div>
      <div className="br">
        <h3 className="bh">[排課畫布]{multi > 1 && <span className="pill p-blue">{code(b.active)}</span>}</h3>
        <div className="lab2">上課教師 :</div>
        {zone('t')}
      </div>
    </div>
  )

  const filterR = (
    <>
      <div className="lab3">必要設備(複選) :</div>
      <div className="cbrow" style={{ gap: '6px 16px' }}>
        {EQUIPMENT.slice(0, 3).map((e) => (
          <span key={e} className="small">
            <Check
              checked={b.rf.eq.includes(e)}
              onChange={(v) => set({ rf: { ...b.rf, eq: v ? [...b.rf.eq, e] : b.rf.eq.filter((x) => x !== e) } })}
            >
              {e}
            </Check>
          </span>
        ))}
      </div>
      <div className="filt" style={{ marginTop: 8 }}>
        <div className="fld">
          <label htmlFor="rfC">容納人數 :</label>
          <select
            className="in"
            id="rfC"
            value={b.rf.cap}
            onChange={(e) => set({ rf: { ...b.rf, cap: Number(e.target.value) } })}
          >
            <Options
              items={[
                ['0', '不限'],
                ['15', '15 人以上'],
                ['20', '20 人以上'],
                ['25', '25 人以上'],
              ]}
            />
          </select>
        </div>
      </div>
    </>
  )
  const rowR = (
    <div className="brow">
      <div className="bl">
        <h3 className="bh">
          <Icon n="school" c="#28737d" /> [可使用教室清單]
        </h3>
        {filterR}
        <div className="cards2">
          {pr.items.map((r) => {
            const also = b.classes.findIndex((c, i) => i !== b.active && c.room === r.id)
            return (
              <RoomCard
                key={r.id}
                r={r}
                b={b}
                used={busy.find((c) => c.room === r.id)}
                usedIn={also >= 0 ? code(also) : undefined}
              />
            )
          })}
          {!pr.items.length && <p className="muted">無符合教室</p>}
        </div>
        {pr.bar}
      </div>
      <div className="br">
        <h3 className="bh">[排課畫布]{multi > 1 && <span className="pill p-blue">{code(b.active)}</span>}</h3>
        <div className="lab2">上課教室 :</div>
        {zone('r')}
      </div>
    </div>
  )

  const addButton = multi < MAX_PARALLEL && !elective && (
    <button type="button" className="btn sm ol2 addcv" onClick={addClass}>
      <Icon n="plus" /> 新增畫布
    </button>
  )
  const studentRows = (c: Cls, ci: number, list: Student[]) =>
    list.map((s) => (
      <StudentRow
        key={s.id}
        s={s}
        onRemove={() => setCls(ci, { students: c.students.filter((x) => x !== s.id) })}
        onMove={multi > 1 ? () => moveDialog(s.id) : undefined}
      />
    ))
  const room = cur.room ? d.rById(cur.room) : undefined
  const oneCanvas = (
    <>
      <h3 className="bh">[排課畫布] {addButton}</h3>
      <div className="lab2">上課學生 :</div>
      <div className="counts">
        <span className="nw">全部人數：{b.cap} 人</span>
        <span className="nw">可選人數：{students.length} 人</span>
        <span className="nw">
          已選人數：
          <span style={{ color: cur.students.length > b.cap ? '#b83a2e' : 'inherit' }}>{cur.students.length}</span> 人
        </span>
        {room && cur.students.length > room.cap && (
          <span className="chip red">
            <Icon n="warn" /> 超過教室容納 {room.cap} 人
          </span>
        )}
        {lowClass({ type: b.type, level: b.level, students: cur.students }) && (
          <span className="chip amb">
            小班約 {CLASS_MIN}–{CLASS_MAX} 人，還差 {CLASS_MIN - cur.students.length} 人
          </span>
        )}
      </div>
      <div className={'zone slot stud-zone' + (curStudents.length ? ' filled' : '')} data-zone="s" data-ci={0}>
        {curStudents.length ? (
          <>
            <div className="plist">{studentRows(cur, 0, pp.items)}</div>
            {curStudents.length > 10 && pp.bar}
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
    </>
  )
  const manyCanvases = (
    <>
      <h3 className="bh">
        [排課畫布] <span className="pill p-blue">{multi} 個班級</span>
        {addButton}
      </h3>
      <p className="muted cvh">
        把學生拖到要排入的班級，也可以在班級之間互相拖曳。勾選學生後批次排入時，會排進標示「排入這班」的班級。可選{' '}
        {students.length} 人。
      </p>
      <div className={'cvs n' + multi}>
        {b.classes.map((c, i) => {
          const rm = c.room ? d.rById(c.room) : undefined
          const limit = Math.min(b.cap, rm?.cap ?? Infinity)
          const over = c.students.length > limit
          const on = i === b.active
          return (
            <section key={i} className={'cv' + (on ? ' on' : '')}>
              <header>
                <b>{code(i)}</b>
                <span className={'cvn' + (over ? ' ov' : '')}>
                  {c.students.length}/{limit} 人
                </span>
                <button
                  type="button"
                  className="sx"
                  aria-label={`移除 ${code(i)} 畫布`}
                  title="移除這個班"
                  onClick={() => removeClass(i)}
                >
                  <Icon n="x" />
                </button>
              </header>
              <p className="cvi">
                {c.teacher ? d.tName(c.teacher) + ' 老師' : <em>未排教師</em>}・{rm ? rm.name : <em>未排教室</em>}
              </p>
              <button type="button" className="cvp" aria-pressed={on} onClick={() => set({ active: i })}>
                {on ? (
                  <>
                    <Icon n="check" /> 排入這班
                  </>
                ) : (
                  '改排入這班'
                )}
              </button>
              {over && (
                <p className="cvw">
                  <Icon n="warn" />{' '}
                  {rm && c.students.length > rm.cap ? `超過教室容納 ${rm.cap} 人` : `超過人數上限 ${b.cap} 人`}
                </p>
              )}
              <div className={'zone slot stud-zone' + (c.students.length ? ' filled' : '')} data-zone="s" data-ci={i}>
                {c.students.length ? (
                  <div className="plist">
                    {studentRows(
                      c,
                      i,
                      c.students.map(d.sById).filter((s): s is Student => !!s),
                    )}
                  </div>
                ) : (
                  <div className="ph2">
                    <Icon n="grad" />
                    拖曳學生到 {code(i)}
                  </div>
                )}
                <span className="droptxt">放開以排入 {code(i)}</span>
              </div>
            </section>
          )
        })}
      </div>
    </>
  )

  const sf = (k: keyof B['sf']) => ({
    id: 'sf-' + k,
    className: 'in',
    value: f[k],
    onChange: (e: { target: { value: string } }) => set({ sf: { ...f, [k]: e.target.value } }),
  })
  const filterField = (k: keyof B['sf'], label: string, options: ReactNode) => (
    <div className="fld">
      <label htmlFor={'sf-' + k}>{label} :</label>
      <select {...sf(k)}>{options}</select>
    </div>
  )
  const searchS = (
    <SearchBox id="sf-q" value={f.q} onChange={(v) => set({ sf: { ...f, q: v } })} placeholder="請輸入姓名/學號搜尋" />
  )
  const filterS = (
    <div className="filt">
      {!tour &&
        filterField(
          'level',
          '級數篩選',
          <Options items={[ALL, ...LEVELS.map((l) => [l, levelName(l)] as const), ['new', '新生（未分級）']]} />,
        )}
      {filterField(
        'code',
        '時段',
        <Options
          items={[
            ALL,
            ...(f.code.includes(',') ? [[f.code, f.code.split(',').map(slotTag).join('＋')] as const] : []),
            ...Object.keys(slotCodesOf(d.program)).map((k) => [k, slotShort(k, d.program)] as const),
          ]}
        />,
      )}
      {filterField(
        'special',
        tour ? '團別' : '身分別',
        <Options items={[ALL, ...new Set(d.students.map((s) => s.special))]} />,
      )}
      {filterField('nat', '國籍', <Options items={[ALL, ...NATIONALITIES]} />)}
      {!tour &&
        filterField(
          'type',
          '學生類型',
          <Options
            items={[
              [ALL, ALL],
              ['new', '新生'],
              ['cont', '延續生'],
              ['ret', '回流生（空季續讀）'],
            ]}
          />,
        )}
      {filterField('place', '編班狀態', <Options items={[ALL, '未編班', '已編班']} />)}
      <div className="fld">
        <label htmlFor="sfSort">排序依據 :</label>
        <select
          className="in"
          id="sfSort"
          value={d.settings.sort}
          onChange={async (e) => {
            const sort = e.target.value as keyof typeof STUDENT_SORTS
            const r = await run(api.patch<{ settings: Data['settings'] }>('/settings', { sort }))
            if (!r) return
            patch.settings(r.settings)
            toast(`學生列表改依「${STUDENT_SORTS[sort]}」排序`)
          }}
        >
          <Options items={Object.entries(STUDENT_SORTS)} />
        </select>
      </div>
    </div>
  )
  const rowS = elective ? (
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
            發布後課程直接顯示在行事曆，學生於選課期間自行登記，人數上限 {b.cap} 人。
          </div>
        </div>
      </div>
    </div>
  ) : (
    <div className={'brow' + (multi > 1 ? ' mcv' : '')}>
      <div className="bl">
        <h3 className="bh">
          <Icon n="grad" c="#28737d" /> [學生列表]
        </h3>
        {searchS}
        {filterS}
        <div className="legend">
          {(Object.keys(STUDENT_TYPES) as StudentType[]).map((k) => (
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
          <Icon n="group" /> 符合[{f.level === ALL ? ALL : f.level === 'new' ? '新生（未分級）' : levelName(f.level)}
          ]學生名單
        </div>
        <div className="row" style={{ margin: '4px 0 10px' }}>
          <button
            type="button"
            className="btn sm pri"
            disabled={!b.picks.length}
            onClick={() => addStudents(b.picks, b.active)}
          >
            <Icon n="plus" /> 批次排入勾選學生（{b.picks.length}）
          </button>
          <button
            type="button"
            className="btn xs"
            style={{ borderColor: 'var(--line2)' }}
            onClick={() => set({ picks: [...new Set([...b.picks, ...ps.items.map((s) => s.id)])] })}
          >
            本頁全選
          </button>
        </div>
        <div className="cards2">
          {ps.items.map((s) => (
            <StudentCard
              key={s.id}
              s={s}
              at={seats.get(s.id) ?? []}
              picked={b.picks.includes(s.id)}
              onPick={(v) => set({ picks: v ? [...b.picks, s.id] : b.picks.filter((x) => x !== s.id) })}
            />
          ))}
          {!ps.items.length && <p className="muted">無符合學生</p>}
        </div>
        {ps.bar}
      </div>
      <div className="br">{multi > 1 ? manyCanvases : oneCanvas}</div>
    </div>
  )

  const timeForm = (
    <div className="tmr">
      <select
        className="in"
        aria-label="上課時段"
        value={b.start}
        onChange={(e) => changeTime({ start: Number(e.target.value) })}
      >
        <Options items={startOptions} />
      </select>
      {weekdays}
    </div>
  )
  const cancel = () => nav(isEdit ? '/courses' : b.plan ? '/students/compare' : '/calendar')
  const buttons = (
    <div className="row bbtns">
      <button type="button" className="btn big ok" disabled={saving} onClick={() => save()}>
        <Icon n="save" /> {saving ? '儲存中…' : isDraft ? '儲存並發布' : '儲存課程'}
      </button>
      <button type="button" className="btn big ol2" disabled={saving} onClick={saveDraft}>
        <Icon n="draft" /> 存成草稿
      </button>
      <button type="button" className="btn big grey" onClick={cancel}>
        <Icon n="undo" /> 返回取消
      </button>
      <p className="bdn">還沒排完可以先存成草稿，發布後老師才會在自己的課表看到這門課。</p>
    </div>
  )
  const section = (k: Sec, title: string, body: ReactNode) => (
    <section className="esec">
      <button
        type="button"
        className="esh"
        aria-expanded={open[k]}
        onClick={() => {
          OPEN[k] = !open[k]
          setOpen({ ...OPEN })
        }}
      >
        {title}
        <span className={'i chev' + (open[k] ? '' : ' off')} dangerouslySetInnerHTML={{ __html: ICONS.chev }} />
      </button>
      <div className="esb" hidden={!open[k]}>
        {body}
      </div>
    </section>
  )

  if (phone) {
    const base = newB(d)
    const count = (x: Record<string, unknown>, y: Record<string, unknown>) =>
      Object.keys(x).filter((k) => k !== 'q' && String(x[k]) !== String(y[k])).length
    return (
      <PhoneBuilder
        d={d}
        b={b}
        isEdit={isEdit}
        start={(['t', 'r', 's'] as Step[]).find((k) => k === params.get('step')) ?? 'c'}
        title={isEdit ? `編輯課程：${b.was}` : '建立新課程'}
        first={
          isEdit ? (
            <>
              <h3>上課時間</h3>
              <p className="muted small">換時間時，會提醒受影響的學生姓名。</p>
              {timeForm}
            </>
          ) : (
            <>
              {b.plan && planNote()}
              {form}
            </>
          )
        }
        setActive={(i) => set({ active: i })}
        code={code}
        busy={busy}
        seats={seats}
        teachers={teachers}
        rooms={rooms}
        students={students}
        pageOfStudents={ps.items}
        pager={ps.bar}
        filters={{ t: filterT, r: filterR, s: filterS, search: searchS }}
        filtered={{
          t: count(b.tf, base.tf),
          r: (b.rf.eq.length ? 1 : 0) + (b.rf.cap ? 1 : 0),
          s: count(b.sf, { ...base.sf, level: tour ? b.sf.level : b.level }),
        }}
        chosen={<div className="plist">{studentRows(cur, b.active, curStudents)}</div>}
        addClass={addButton && <div className="pb-add">{addButton}</div>}
        place={place}
        clear={(k) => setCls(b.active, k === 't' ? { teacher: '' } : { room: '' })}
        pick={(id, on) => set({ picks: on ? [...b.picks, id] : b.picks.filter((x) => x !== id) })}
        addPicked={() => addStudents(b.picks, b.active)}
        save={() => save()}
        saveDraft={saveDraft}
        saveText={isDraft ? '儲存並發布' : '儲存課程'}
        saving={saving}
        onCancel={cancel}
      />
    )
  }

  if (!isEdit)
    return (
      <div ref={root} className="bsheet bpage" style={{ animation: 'none' }}>
        <h2 className="bt">[建立新課程]</h2>
        {b.plan && planNote()}
        {form}
        {classTabs}
        {rowT}
        {rowR}
        {rowS}
        {buttons}
      </div>
    )
  return (
    <div ref={root} className="bedit">
      <div className="ph">
        編輯課程：{b.was}
        {isDraft && <span className="pill p-draft">草稿</span>}
        <span className="sub">
          {b.classes.map((_, i) => code(i)).join('、')}・{d.term}
        </span>
      </div>
      <div className="ctpanel tmp">
        <b>上課時間</b>
        {timeForm}
        <span className="muted">換時間時，會提醒受影響的學生姓名。</span>
      </div>
      {classTabs && <div className="ctpanel">{classTabs}</div>}
      {section('t', '選擇教師', rowT)}
      {section('r', '選擇教室', rowR)}
      {section(
        's',
        '選擇學生',
        <>
          {rowS}
          {buttons}
        </>,
      )}
    </div>
  )
}
