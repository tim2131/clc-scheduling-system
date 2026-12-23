import { describe, expect, it } from 'vitest'
import {
  canTeach,
  conflictKey,
  conflicts,
  courseTime,
  daysName,
  fillSeats,
  findTransferCourse,
  forcedOk,
  heat,
  lowClass,
  moveConflicts,
  nextCode,
  occursOn,
  overlap,
  planKey,
  planNextTerm,
  planRow,
  recode,
  repeatText,
  slotOf,
  studentIssues,
  teacherHours,
  teacherState,
  timeLabel,
  weekNo,
  wishRank,
} from '../src'
import type { Course, Student, Term } from '../src'

const WD = [1, 2, 3, 4, 5]
const mk = (id: string, o: Partial<Course> = {}): Course => ({
  id,
  term: 'W',
  type: '小班',
  name: '綜合聽讀',
  level: 'A',
  days: WD,
  start: 8,
  dur: 2,
  cap: 13,
  students: [],
  repeat: { rule: '每週', until: null, count: null },
  status: '正常',
  teacher: 'T001',
  room: 'R1',
  slot: slotOf(o.start ?? 8),
  sec: 1,
  grp: null,
  code: (o.level ?? 'A') + slotOf(o.start ?? 8),
  ...o,
})
const stu = (id: string, o: Partial<Student> = {}): Student => ({
  id,
  zh: '王' + id,
  en: id,
  nat: '日本',
  special: '自費生',
  enroll: '2026-08-01 09:00',
  notes: [],
  hist: [],
  entry: '2026秋季班',
  active: true,
  term: 'W',
  level: 'A',
  code: '1',
  type: 'cont',
  gap: 0,
  forced: null,
  tests: { listen: 0, read: 0, total: 0 },
  hours: 0,
  att: 0,
  sug: 'A',
  judge: '判定完成',
  judgeBy: '',
  judgeAt: null,
  judgeWhy: '',
  renew: '確定續讀',
  prefs: [],
  ...o,
})
const term = (id: string, start: string, end: string, program: Term['program'] = 'reg'): Term => ({
  id,
  program,
  start,
  end,
  weeks: 10,
  state: 'open',
})
const W = term('W', '2026-12-07', '2027-02-19')

describe('時間', () => {
  it('整點對應四個時段', () => {
    expect([8, 9, 10, 11, 13, 14, 15, 16].map(slotOf)).toEqual([1, 1, 2, 2, 3, 3, 4, 4])
  })
  it('星期與時間的寫法', () => {
    expect(daysName(WD)).toBe('週一至週五')
    expect(daysName([4, 2])).toBe('週二、四')
    expect(courseTime(mk('C1'))).toBe('週一至週五 08:00–10:00')
    expect(timeLabel(mk('C1', { days: [4], start: 15 }))).toBe('每週四 15:00–17:00')
  })
  it('有共同上課日而且時間交疊才算重疊', () => {
    expect(overlap(mk('a'), mk('b', { days: [3], start: 9 }))).toBe(true)
    expect(overlap(mk('a'), mk('b', { start: 10 }))).toBe(false)
    expect(overlap(mk('a', { days: [1] }), mk('b', { days: [2] }))).toBe(false)
  })
  it('季別行事曆決定哪一天有課', () => {
    const c = mk('C1')
    expect(occursOn(c, '2026-12-07', W)).toBe(true)
    expect(occursOn(c, '2026-12-12', W)).toBe(false)
    expect(occursOn(c, '2027-02-22', W)).toBe(false)
    const two = mk('C2', { days: [1], repeat: { rule: '每兩週', until: null, count: 2 } })
    expect(['2026-12-07', '2026-12-14', '2026-12-21', '2027-01-04'].map((d) => occursOn(two, d, W))).toEqual([
      true,
      false,
      true,
      false,
    ])
    expect(weekNo('2026-12-21', W.start)).toBe(3)
    expect(repeatText(c.repeat, W)).toBe('每週重複，至 2027/02/19（共 10 週）')
  })
})

describe('班別代碼', () => {
  it('級數＋時段；同時段同級數編成平行班 -1、-2', () => {
    const out = recode([
      mk('C002'),
      mk('C001'),
      mk('C003', { start: 10 }),
      mk('C004', { type: '選修', level: '—', start: 15, days: [1] }),
      mk('C005', { type: '選修', level: '—', start: 15, days: [2] }),
      mk('C006', { term: 'X' }),
    ])
    expect(out.map((c) => c.code)).toEqual(['A1-2', 'A1-1', 'A2', '選修', '選修', 'A1'])
    expect(out[0]!.grp).toBe('W|wk|1|A')
    expect(out[2]!.grp).toBeNull()
  })
  it('升級保留原時段：A1 → B1，不會變成 B2', () => {
    expect(nextCode({ level: 'A', slot: 1, grp: null, sec: 1 })).toBe('B1')
    expect(nextCode({ level: 'A', slot: 3, grp: 'g', sec: 2 })).toBe('B3-2')
    expect(nextCode({ level: 'I', slot: 1, grp: null, sec: 1 })).toBe('I1')
  })
})

describe('衝堂', () => {
  it('找出教室、教師、學生重複', () => {
    const a = mk('C1', { students: ['S1', 'S2'] })
    const b = mk('C2', { teacher: 'T002', students: ['S2'] })
    const c = mk('C3', { room: 'R2', start: 9 })
    expect(conflicts([a, b, c]).map((x) => `${x.a.id}-${x.b.id}:${x.kind}`)).toEqual([
      'C1-C2:教室重複',
      'C1-C2:學生重複',
      'C1-C3:教師重複',
    ])
  })
  it('待指派老師的班不算教師重複', () => {
    expect(conflicts([mk('C1', { teacher: '' }), mk('C2', { teacher: '', room: 'R2' })])).toHaveLength(0)
  })
  it('不同類別日期重疊時，教師與教室一起檢查；日期不重疊就不算', () => {
    const tour = mk('C2', { term: 'TR', level: 'T', start: 9, dur: 3, students: ['S1'] })
    const list = [mk('C1', { students: ['S1'] }), tour]
    const hit = conflicts(list, [W, term('TR', '2027-01-11', '2027-02-05', 'tour')])
    expect(hit.map((x) => [x.kind, x.cross])).toEqual([
      ['教室重複', true],
      ['教師重複', true],
    ])
    expect(conflicts(list, [W, term('TR', '2027-03-01', '2027-03-26', 'tour')])).toHaveLength(0)
    expect(conflicts(list)).toHaveLength(0)
  })
  it('時間改變後，忽略過的提醒要重新跳出', () => {
    const b = mk('C2', { teacher: 'T002' })
    const before = conflictKey(conflicts([mk('C1'), b])[0]!)
    expect(conflictKey(conflicts([mk('C1', { students: ['S1'] }), b])[0]!)).toBe(before)
    expect(conflictKey(conflicts([mk('C1', { days: [1] }), b])[0]!)).not.toBe(before)
  })
  it('移動前先列出會撞到的老師與教室', () => {
    const a = mk('C1')
    const b = mk('C2', { start: 10, code: 'A2' })
    expect(moveConflicts(a, { days: WD, start: 10, dur: 2 }, [a, b])).toEqual([
      '教師 T001 在 週一至週五 10:00–12:00 已有 A2',
      '教室 R1 在 週一至週五 10:00–12:00 已被 A2 使用',
    ])
    expect(moveConflicts(a, { days: WD, start: 13, dur: 2 }, [a, b])).toEqual([])
  })
})

describe('教師與人數', () => {
  it('每週時數＝時數×上課天數，同期間的其他類別合併計算', () => {
    const list = [mk('C1'), mk('C2', { term: 'TR', dur: 3 }), mk('C3', { term: 'NX' })]
    const terms = [W, term('TR', '2027-01-11', '2027-02-05', 'tour'), term('NX', '2027-03-08', '2027-05-28')]
    expect(teacherHours({ id: 'T001', extra: 4 }, list, 'W', terms)).toBe(4 + 10 + 15)
    expect(teacherState(19, 18).key).toBe('over')
    expect(teacherState(17, 18).key).toBe('near')
    expect(teacherState(10, 18).key).toBe('ok')
  })
  it('可授課級數與志願名次', () => {
    const t = { lv: ['A', 'B'], wishes: ['會話', '發音'], others: ['新聞華語'] }
    expect([canTeach(t, 'B'), canTeach(t, 'C'), canTeach(t, 'T'), canTeach(t, '—')]).toEqual([true, false, true, true])
    expect(['發音', '新聞華語', '書法與文化'].map((s) => wishRank(t, s))).toEqual([1, 5, null])
    expect(wishRank({ wishes: null, others: [] }, '會話')).toBeUndefined()
  })
  it('人數顏色與小班人數不足', () => {
    const c = (n: number) => mk('C', { students: Array(n).fill('x') })
    expect([heat(c(5)), heat(c(9)), heat(c(12)), heat(mk('E', { type: '選修' }))]).toEqual(['g', 'o', 'r', 'el'])
    expect([lowClass(c(5)), lowClass(c(6)), lowClass(mk('T', { level: 'T', students: ['x'] }))]).toEqual([
      true,
      false,
      false,
    ])
  })
})

describe('學生排課提醒', () => {
  it('必排時段', () => {
    expect(forcedOk({ slot: '上午 08:00–10:00', why: '' }, 10)).toBe(false)
    expect(forcedOk({ slot: '上午（週一至週五 08:00–12:00）', why: '' }, 10)).toBe(true)
    expect(forcedOk({ slot: '下午 13:00–15:00', why: '' }, 15)).toBe(false)
    expect(forcedOk(null, 15)).toBe(true)
  })
  it('同時段衝堂、意願時段、級數不符', () => {
    const s = stu('S1', { level: 'B' })
    const list = [mk('C1', { students: ['S1'] })]
    const issues = studentIssues([s], { days: WD, start: 8, dur: 2 }, list, { term: 'W', level: 'A' })
    expect(issues.map((x) => x.kind)).toEqual(['同時段衝堂', '級數不符'])
    const pref = studentIssues([s], { days: WD, start: 13, dur: 2, exclude: ['C1'] }, list, {
      term: 'W',
      checkPref: true,
    })
    expect(pref.map((x) => x.detail)).toEqual(['填的時段是 時段1 上午 08–10'])
  })
})

describe('時段意願與開班', () => {
  it('依決定算出還要開幾班，併入的人數一起算', () => {
    const students = [...Array(15)].map((_, i) => stu('S' + i, { code: i < 10 ? '1' : '2' }))
    const d = {
      students,
      courses: [mk('C1')],
      term: 'W',
      decisions: { [planKey('W', 'A', '1')]: '2', [planKey('W', 'A', '2')]: 'm1' },
      size: 13,
    }
    expect(planRow('A', '1', d)).toMatchObject({ need: 1, suggest: 2, from: ['2'], decision: '2' })
    expect(planRow('A', '3', d)).toMatchObject({ need: 0, suggest: 0 })
  })
})

describe('自動分配下一季', () => {
  const src = recode([mk('C1', { cap: 2, students: ['S1', 'S2', 'S3'] }), mk('C2', { start: 10, students: ['S4'] })])
  const all = [
    stu('S1'),
    stu('S2'),
    stu('S3'),
    stu('S4', { renew: '未回覆', code: '2' }),
    stu('S5', { type: 'ret', gap: 1, code: '2', hist: [['2026夏季班', 'A']] }),
    stu('S6', { type: 'ret', gap: 2, hist: [['2026春季班', 'A']] }),
    stu('S7', { type: 'new', level: '—' }),
    stu('S8', { renew: '不續讀' }),
  ]
  it('依續讀意願分流，滿班留在未編班', () => {
    const p = planNextTerm(src, all, 'W', { scope: 'students' })
    expect(p.map.map((m) => m.code)).toEqual(['B1', 'B2'])
    expect(p.stu.map((x) => x.st)).toEqual([
      '自動分配',
      '自動分配',
      '自動分配',
      '待確認續讀',
      '待確認',
      '建議重新分級',
      '送智慧分班',
      '不續讀',
    ])
    expect(p.stu[5]!.to).toBe('A1')
    expect(p.seats).toEqual({ C1: ['S1', 'S2'], C2: [] })
    expect(p.wait).toEqual(['S3'])
  })
  it('人工確認與手動改班', () => {
    const p = planNextTerm(src, all, 'W', { scope: 'students', confirmed: ['S5'], studentTo: { S3: 'B2' } })
    expect(p.seats.C2).toEqual(['S3', 'S5'])
    expect(p.wait).toEqual([])
  })
})

describe('時段志願序', () => {
  const src = recode([
    mk('C1', { cap: 2, students: ['S1', 'S2'] }),
    mk('C2', { start: 10, cap: 1, students: ['S3'] }),
    mk('C3', { start: 13, cap: 5 }),
  ])
  const plan = (all: Student[], o = {}) => planNextTerm(src, all, 'W', { scope: 'students', ...o })
  const at = (p: ReturnType<typeof plan>, id: string) => p.stu.find((x) => x.s.id === id)!

  it('先排完第一志願，額滿的再看第二志願；原班學生優先', () => {
    const p = plan([
      stu('S1', { prefs: ['2', '3'] }),
      stu('S2', { prefs: ['1'] }),
      stu('S3', { code: '2', prefs: ['2'] }),
      stu('S4', { type: 'cont', prefs: ['2', '1'], enroll: '2026-01-01 09:00' }),
    ])
    expect(p.seats).toEqual({ C1: ['S2', 'S4'], C2: ['S3'], C3: ['S1'] })
    expect(at(p, 'S1')).toMatchObject({ to: 'B3', rank: 2, full: false })
    expect(at(p, 'S1').why).toContain('前 1 個志願額滿或沒有開班')
    expect(at(p, 'S2')).toMatchObject({ to: 'B1', rank: 1 })
  })
  it('志願都排不進去：列為額滿待安排；手動改班就不看志願', () => {
    const all = [stu('S3', { code: '2', prefs: ['2'] }), stu('S1', { prefs: ['2', '4'] })]
    const p = plan(all)
    expect(at(p, 'S1')).toMatchObject({ to: 'B2', full: true, rank: 0 })
    expect(p.wait).toEqual(['S1'])
    expect(plan(all, { studentTo: { S1: 'B3' } }).seats.C3).toEqual(['S1'])
  })
  it('不續讀的不排；本季新生交了調查就當舊生排', () => {
    const p = plan([stu('S1', { renew: '不續讀', prefs: ['3'] }), stu('S2', { type: 'new', prefs: ['3'] })])
    expect(p.seats.C3).toEqual(['S2'])
    expect(at(p, 'S1').to).toBe('—')
  })
})

it('自動編班：同級、同時段、有名額，依報名先後', () => {
  const list = recode([mk('C1', { cap: 2, students: ['S1'] }), mk('C2', { start: 10 })])
  const r = fillSeats(
    list,
    [
      stu('S1'),
      stu('S2', { enroll: '2026-12-02 09:00' }),
      stu('S3', { enroll: '2026-12-01 09:00' }),
      stu('S4', { code: '2' }),
      stu('S5', { level: '—' }),
    ],
    [{ id: 'R1', cap: 20 }],
    'W',
  )
  expect(r.added.map((x) => x.student.id + ' ' + x.course.id).sort()).toEqual(['S3 C1', 'S4 C2'])
  expect(r.none.map((s) => s.id)).toEqual(['S2'])
  expect(r.ungraded).toBe(1)
})

it('學生申請換時段：找同級、有名額、人數最少的班', () => {
  const list = recode([
    mk('C1'),
    mk('C2', { start: 13, students: ['a', 'b'] }),
    mk('C3', { start: 13, students: ['a'] }),
  ])
  expect(findTransferCourse(list, { id: 'S1', level: 'A' }, '3', 'W')?.id).toBe('C3')
  expect(findTransferCourse(list, { id: 'S1', level: 'A' }, '4', 'W')).toBeNull()
})
