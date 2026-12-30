import { afterAll, describe, expect, it } from 'vitest'
import { addDays, DEFAULT_REPEAT, yearDraft, type Course, type Student, type Teacher, type Term } from '@sched/shared'
import { pool } from '../src/db/pool'
import { demoShift } from '../src/services/sandbox'
import { as, visitor } from './helpers'

afterAll(() => pool.end())

const T = '2027冬季班'
const NX = '2027春季班'
const S1 = '2027暑期短期班 I'
const TOUR = '2027冬季遊學團'
const q = (term: string) => '?term=' + encodeURIComponent(term)
const newCourse = {
  term: T,
  type: '小班',
  name: '會話',
  level: 'A',
  days: [1, 2, 3, 4, 5],
  start: 15,
  dur: 2,
  teacher: 'T004',
  room: '301',
  cap: 13,
  repeat: DEFAULT_REPEAT,
  status: '正常',
}
const cById = (list: Course[], id: string) => list.find((c) => c.id === id)!

describe('沙盒隔離', () => {
  it('一位訪客改資料，另一位看不到', async () => {
    const [a, b] = [await as('admin'), await as('admin')]
    await a.del('/api/courses', { ids: ['C001'] }).expect(200)
    expect((await a.boot()).courses.some((c) => c.id === 'C001')).toBe(false)
    expect((await b.boot()).courses.some((c) => c.id === 'C001')).toBe(true)
  })

  it('還原示範資料', async () => {
    const a = await as('admin')
    const n = (await a.boot()).courses.length
    await a.del('/api/courses', { ids: ['C001', 'C002'] }).expect(200)
    await a.post('/api/sandbox/reset').expect(200)
    await a.login('admin')
    expect((await a.boot()).courses).toHaveLength(n)
  })
})

describe('身分與權限', () => {
  it('老師只看得到自己的課和學生，不能改課程、級數、帳號', async () => {
    const t = await as('teacher')
    const b = await t.boot()
    const mine = b.courses.filter((c) => c.teacher === 'T001')
    expect(mine.length).toBeGreaterThan(0)
    // 只多帶「和自己衝堂」的課，而且不含學生名單
    expect(b.courses.filter((c) => c.teacher !== 'T001').every((c) => c.students.length === 0)).toBe(true)
    expect(b.teachers.map((x) => x.id)).toEqual(['T001'])
    expect(b.students.map((s) => s.id).sort()).toEqual([...new Set(mine.flatMap((c) => c.students))].sort())
    expect(b.requests).toEqual([])
    await t.patch('/api/courses/C001', { start: 10 }).expect(403)
    await t.post('/api/students' + q(T), {}).expect(403)
    await t.patch('/api/students/S1150201', { active: false }).expect(403)
    await t.post('/api/students/level', { ids: ['S1150201'], level: 'B', why: '想改' }).expect(403)
    await t.get('/api/accounts').expect(403)
    await t.get('/api/logs').expect(403)
  })

  it('分班老師只能判定級數', async () => {
    const p = await as('placer')
    const b = await p.boot()
    expect(b.students.length).toBe(200)
    expect(b.placers).toContain('楊淑芬')
    await p.patch('/api/courses/C001', { start: 10 }).expect(403)
    await p.patch('/api/students/S1150201', { zh: '改名' }).expect(403)
    await p.put('/api/me/wishes', { wishes: ['會話'], others: [], lv: ['A'] }).expect(403)
    await p.patch('/api/settings', { sort: 'name' }).expect(403)
    await p.post('/api/students/level', { ids: ['S1150201'], level: 'sug' }).expect(200)
  })

  it('一個帳號有兩種身分時權限合併', async () => {
    const a = await as('admin')
    const list = (await a.get('/api/accounts').expect(200)).body.accounts
    const wang = list.find((x: { username: string }) => x.username === 'wang.dm')
    const r = await a.patch(`/api/accounts/${wang.id}`, { roles: ['placer', 'teacher'] }).expect(200)
    expect(r.body.accounts.find((x: { id: number }) => x.id === wang.id).roles).toEqual(['teacher', 'placer'])
    await a.switchTo('teacher')
    expect((await a.boot()).students.length).toBe(200)
    await a.put('/api/me/wishes', { wishes: ['會話'], others: [], lv: ['A'] }).expect(200)
  })
})

describe('課程名稱', () => {
  const list = async (v: Awaited<ReturnType<typeof as>>) => (await v.boot()).subjects
  it('只有管理者能維護；同一類不能重複', async () => {
    const t = await as('teacher')
    await t.post('/api/subjects', { name: '新聞華語', en: '', kind: 'lang' }).expect(403)
    const a = await as('admin')
    const r = await a.post('/api/subjects', { name: '新聞華語', en: 'News', kind: 'elective' }).expect(201)
    expect(r.body.subjects.at(-1)).toMatchObject({ kind: expect.any(String) })
    expect((await list(a)).find((s) => s.name === '新聞華語')).toMatchObject({ en: 'News', active: true })
    await a.post('/api/subjects', { name: '新聞華語', en: '', kind: 'elective' }).expect(409)
    await a.post('/api/subjects', { name: '', en: '', kind: 'elective' }).expect(400)
  })

  it('改名時，已排的課和老師的志願一起更新', async () => {
    const a = await as('admin')
    const before = await a.boot()
    const s = before.subjects.find((x) => x.name === '綜合聽讀' && x.kind === 'lang')!
    const n = before.courses.filter((c) => c.name === '綜合聽讀' && !c.term.includes('遊學團')).length
    const w = before.teachers.filter((t) => t.wishes?.includes('綜合聽讀')).length
    const r = await a.patch('/api/subjects/' + s.id, { name: '綜合聽說' }).expect(200)
    expect(r.body.moved).toEqual({ courses: n, teachers: w })
    const after = await a.boot()
    expect(after.courses.filter((c) => c.name === '綜合聽說')).toHaveLength(n)
    expect(after.teachers.some((t) => t.wishes?.includes('綜合聽讀'))).toBe(false)
    // 遊學團有自己的名單，不受影響
    expect(after.subjects.some((x) => x.kind === 'tour' && x.name === '綜合聽讀')).toBe(true)
  })

  it('有在用的不能刪；停用後不能再排、不能再選為志願', async () => {
    const a = await as('admin')
    const all = await list(a)
    const used = all.find((x) => x.name === '會話' && x.kind === 'lang')!
    await a.del('/api/subjects/' + used.id, {}).expect(409)
    await a.patch('/api/subjects/' + used.id, { active: false }).expect(200)
    await a.post('/api/courses', { courses: [{ ...newCourse, type: '選修', students: [] }] }).expect(400)
    await a.put('/api/teachers/wishes', { rows: [{ id: 'T003', wishes: ['沒有這門課'], others: [] }] }).expect(400)
    const add = (await a.post('/api/subjects', { name: '測試用', en: '', kind: 'lang' }).expect(201)).body.subjects
    const id = add.find((x: { name: string }) => x.name === '測試用').id
    await a.del('/api/subjects/' + id, {}).expect(200)
  })

  it('調整順序', async () => {
    const a = await as('admin')
    const ids = (await list(a)).filter((s) => s.kind === 'elective').map((s) => s.id)
    const r = await a.put('/api/subjects/order', { ids: [...ids].reverse() }).expect(200)
    expect(
      r.body.subjects.filter((s: { kind: string }) => s.kind === 'elective').map((s: { id: string }) => s.id),
    ).toEqual([...ids].reverse())
    await a.put('/api/subjects/order', { ids: ids.slice(1) }).expect(409)
  })

  it('匯入開課總表：新名稱加進清單，有時間的列建立成草稿', async () => {
    const a = await as('admin')
    const plan = { level: 'B', days: [1, 2, 3, 4, 5], start: 15, dur: 2, teacher: null, room: '301', cap: 13 }
    const rows = [
      { name: '綜合聽讀', type: '小班', plan },
      { name: '語法練習', type: '小班', plan: { ...plan, start: 8 } },
      { name: '華語歌謠', type: '選修', plan: null },
    ]
    const r = await a.post('/api/import/courses' + q(T), { rows }).expect(201)
    const names = r.body.subjects.map((s: { name: string }) => s.name)
    expect(names).toEqual(expect.arrayContaining(['語法練習', '華語歌謠']))
    const made = (r.body.courses as Course[]).filter((c) => c.status === '草稿' && c.name === '語法練習')
    expect(made).toMatchObject([{ term: T, level: 'B', teacher: '', students: [], days: [1, 2, 3, 4, 5] }])
    await a
      .post('/api/import/courses' + q(T), { rows: [{ name: '會話', type: '小班', plan: { ...plan, room: '999' } }] })
      .expect(400)
  })
})

describe('續讀調查', () => {
  it('匯入舊生的續讀意願和時段志願序，發佈後照志願排', async () => {
    const a = await as('admin')
    const b = await a.boot()
    const inClass = (code: string) => b.courses.find((c) => c.term === T && c.code === code)!
    const s = b.students.find((x) => x.type === 'cont' && inClass('A1-1').students.includes(x.id))!
    const rows = [{ id: s.id, renew: '確定續讀', prefs: ['3', '1'] }]
    const r = await a.post('/api/import/renew' + q(T), { rows }).expect(201)
    const now = (r.body.students as Student[]).find((x) => x.id === s.id)!
    expect(now).toMatchObject({ renew: '確定續讀', prefs: ['3', '1'], zh: s.zh, level: s.level })
    expect(r.body.students).toHaveLength(b.students.length)
    await a.post('/api/nextterm/publish', { from: T, to: NX, scope: 'students' }).expect(200)
    const next = await a.boot(NX)
    const cls = next.courses.find((c) => c.term === NX && c.students.includes(s.id))
    if (cls) expect(['3', '1']).toContain(String(cls.slot))
    expect(next.students.find((x) => x.id === s.id)).toMatchObject({ level: 'B', prefs: [], renew: '未回覆' })
  })
  it('學號不在本季、志願重複、檔案重複都擋下', async () => {
    const a = await as('admin')
    const post = (rows: object[]) => a.post('/api/import/renew' + q(T), { rows })
    await post([{ id: 'S1159999', renew: '確定續讀', prefs: [] }]).expect(404)
    await post([{ id: 'S1150201', renew: '確定續讀', prefs: ['1', '1'] }]).expect(400)
    const one = { id: 'S1150201', renew: '不續讀', prefs: [] }
    await post([one, one]).expect(409)
  })
  it('舊生用新生名單匯入時，提示改用續讀調查', async () => {
    const a = await as('admin')
    const row = { id: 'S1150201', zh: '甲', en: 'A', nat: '日本', code: '1', special: '自費生', level: '—' }
    const r = await a.post('/api/import/students' + q(T), { rows: [row] }).expect(409)
    expect(JSON.stringify(r.body)).toContain('續讀調查結果')
  })
  it('自動編班：新生判定級數後排進剩下的名額', async () => {
    const a = await as('admin')
    const row = { id: 'S1159001', zh: '新同學', en: 'New', nat: '日本', code: '1', special: '自費生', level: 'A' }
    await a.post('/api/import/students' + q(T), { rows: [row] }).expect(201)
    const r = await a.post('/api/students/place' + q(T)).expect(200)
    expect(r.body.count).toBeGreaterThan(0)
    const again = await a.post('/api/students/place' + q(T)).expect(200)
    expect(again.body.count).toBe(0)
  })
})

describe('開課志願', () => {
  it('第一到第五志願只能選課程名稱、不能重複；其他志願可自填', async () => {
    const t = await as('teacher')
    const r = await t
      .put('/api/me/wishes', { wishes: ['會話', '發音'], others: ['新聞華語', '華語歌謠'], lv: ['C', 'A'] })
      .expect(200)
    expect(r.body.teacher as Teacher).toMatchObject({
      id: 'T001',
      wishes: ['會話', '發音'],
      others: ['新聞華語', '華語歌謠'],
      lv: ['A', 'C'],
    })
    expect(r.body.teacher.wishAt).toBeTruthy()
    const bad = (body: object) =>
      t.put('/api/me/wishes', { wishes: ['會話'], others: [], lv: ['A'], ...body }).expect(400)
    await bad({ wishes: ['會話 B級'] })
    await bad({ wishes: ['會話', '會話'] })
    await bad({ wishes: ['會話', '發音', '閱讀寫作', '綜合聽讀', '生活詞語', '台語入門'] })
    await bad({ lv: [] })
    await bad({ wishes: [], others: [] })
    await bad({ others: ['會話'] })
  })

  it('管理者批次編輯志願：清空就是無回應', async () => {
    const v = await as('admin')
    const rows = [
      { id: 'T001', wishes: null, others: [] },
      { id: 'T005', wishes: ['會話'], others: ['新聞華語'] },
    ]
    const r = await v.put('/api/teachers/wishes', { rows }).expect(200)
    const by = (id: string) => r.body.teachers.find((t: Teacher) => t.id === id)
    expect(by('T001')).toMatchObject({ wishes: null, wishAt: null })
    expect(by('T005')).toMatchObject({ wishes: ['會話'], others: ['新聞華語'] })
  })

  it('截止後老師不能修改，管理者可以重新開放', async () => {
    const v = await as('admin')
    const { wishStart: start, wishEnd: end } = (await v.boot()).settings
    await v.patch('/api/teachers/wish-collect', { start, end, open: false }).expect(200)
    await v.patch('/api/teachers/wish-collect', { start: '2020-01-01', end: '2020-01-02', open: true }).expect(409)
    await v.patch('/api/teachers/wish-collect', { start: '2027-02-02', end: '2027-02-01', open: true }).expect(400)
    await v.switchTo('teacher')
    await t409(v)
    await v.switchTo('admin')
    await v.patch('/api/teachers/wish-collect', { start, end, open: true }).expect(200)
    await v.switchTo('teacher')
    await v.put('/api/me/wishes', { wishes: ['會話'], others: [], lv: ['A'] }).expect(200)
  })
  const t409 = (v: { put: (u: string, b: object) => { expect: (n: number) => Promise<unknown> } }) =>
    v.put('/api/me/wishes', { wishes: ['會話'], others: [], lv: ['A'] }).expect(409)
})

describe('課程', () => {
  it('換時段會重新編碼並寫入日誌', async () => {
    const v = await as('admin')
    const r = await v.patch('/api/courses/C001', { start: 15, reason: '移動' }).expect(200)
    expect(cById(r.body.courses, 'C001')).toMatchObject({ days: [1, 2, 3, 4, 5], start: 15, code: 'A4' })
    const logs = await v.get('/api/logs').expect(200)
    expect(logs.body.logs[0]).toMatchObject({ action: '排課異動', user: '林佩君' })
    expect(logs.body.logs[0].ip).toMatch(/x$|…$/)
  })

  it('移動到衝堂的時段會回傳警告', async () => {
    const v = await as('admin')
    const r = await v.patch('/api/courses/C001', { start: 10 }).expect(200)
    expect(r.body.warnings.map((w: { kind: string }) => w.kind)).toContain('教室重複')
  })

  it('不同類別共用教室也會檢查衝堂', async () => {
    const v = await as('admin')
    const { courses } = await v.boot()
    const tour = courses.find((c) => c.term === TOUR && c.start === 9)!
    const r = await v.patch(`/api/courses/${tour.id}`, { room: '26311' }).expect(200)
    expect(r.body.warnings.some((w: { a: string; kind: string }) => w.a === 'C001' && w.kind === '教室重複')).toBe(true)
  })

  it('超過 18:00、時數不合法、沒有上課日會被拒絕', async () => {
    const v = await as('admin')
    await v.patch('/api/courses/C001', { start: 17, dur: 2 }).expect(400)
    await v.patch('/api/courses/C001', { dur: 9 }).expect(400)
    await v.patch('/api/courses/C001', { days: [] }).expect(400)
    await v.patch('/api/courses/C001', { room: 'NOPE' }).expect(400)
    await v.patch("/api/courses/C001' OR '1'='1", { start: 10 }).expect(400)
  })

  it('小班要排學生才能建立；選修可以不排；學生要報名那一季', async () => {
    const v = await as('admin')
    const bad = await v.post('/api/courses', { courses: [{ ...newCourse, students: [] }] }).expect(400)
    expect(bad.body.error.message).toContain('還沒排學生')
    const ok = await v
      .post('/api/courses', {
        courses: [
          { ...newCourse, type: '選修', name: '台語入門', level: '—', days: [3], students: [] },
          { ...newCourse, students: ['S1150220'] },
        ],
      })
      .expect(201)
    expect(ok.body.ids).toHaveLength(2)
    const other = (await v.boot(S1)).students[0]!.id
    await v.post('/api/courses', { courses: [{ ...newCourse, students: [other] }] }).expect(400)
    await v.post('/api/courses', { courses: [{ ...newCourse, term: '沒有這季', students: ['S1150220'] }] }).expect(400)
    await v
      .post('/api/courses', { courses: [{ ...newCourse, term: '2026秋季班', students: ['S1150220'] }] })
      .expect(409)
  })

  it('編輯同時段的一組班：更新、新增、移除一次完成', async () => {
    const v = await as('admin')
    const { courses } = await v.boot()
    const grp = courses.filter((c) => ['C001', 'C002', 'C003'].includes(c.id))
    const form = (c: Course) => {
      const { slot: _s, sec: _c, grp: _g, code: _d, ...x } = c
      return x
    }
    const move = grp[0]!.students[0]!
    const r = await v
      .put('/api/courses/group', {
        ids: grp.map((c) => c.id),
        courses: [
          { ...form(grp[0]!), students: grp[0]!.students.filter((s) => s !== move) },
          { ...form(grp[1]!), students: [move, ...grp[1]!.students.slice(0, 5)] },
          { ...newCourse, start: 8, name: '綜合聽讀', students: grp[2]!.students },
        ],
      })
      .expect(200)
    expect(r.body.ids.slice(0, 2)).toEqual(['C001', 'C002'])
    expect(r.body.courses.some((c: Course) => c.id === 'C003')).toBe(false)
    expect(cById(r.body.courses, 'C002').students[0]).toBe(move)
  })

  it('批次發布草稿：沒有老師的班不能發布', async () => {
    const v = await as('admin')
    const draft = (await v.boot()).courses.filter((c) => c.term === T && c.status === '草稿').map((c) => c.id)
    expect(draft.length).toBeGreaterThan(0)
    const r = await v.post('/api/courses/batch', { action: 'publish', ids: draft }).expect(200)
    expect(r.body.courses.filter((c: Course) => c.term === T && c.status === '草稿')).toHaveLength(0)
  })

  it('學生換班、復原，學生收到通知', async () => {
    const v = await as('admin')
    const r = await v.post('/api/courses/transfer', { student: 'S1150201', from: 'C001', to: 'C002' }).expect(200)
    expect(cById(r.body.courses, 'C001').students).not.toContain('S1150201')
    expect(cById(r.body.courses, 'C002').students).toContain('S1150201')
    await v.post('/api/courses/transfer', { student: 'S1150201', from: 'C001', to: 'C002' }).expect(409)
    const back = await v
      .post('/api/courses/transfer', { student: 'S1150201', from: 'C002', to: 'C001', at: 0 })
      .expect(200)
    expect(cById(back.body.courses, 'C001').students[0]).toBe('S1150201')
    await v.switchTo('student')
    const home = (await v.get('/api/my').expect(200)).body
    expect(home.notices.map((n: { kind: string }) => n.kind).slice(0, 2)).toEqual(['換班', '換班'])
  })
})

describe('季別與課程類別', () => {
  it('切換季別只拿到那一季的學生，新增學生也進那一季', async () => {
    const v = await as('admin')
    const b = await v.boot(S1)
    expect(b.term).toBe(S1)
    expect(b.students.every((s) => s.term === S1)).toBe(true)
    const one = { zh: '測試生', en: 'Tester', nat: '日本', special: '自費生', code: '1' }
    const r = await v.post('/api/students' + q(S1), one).expect(201)
    expect(r.body.students.length).toBe(b.students.length + 1)
    expect((await v.boot()).students.length).toBe(200)
    await v.get('/api/bootstrap?term=nope').expect(400)
    const t = await v.post('/api/students' + q(TOUR), { ...one, special: '大阪研習團' }).expect(201)
    expect(t.body.students.find((s: Student) => s.id === t.body.id).level).toBe('T')
  })

  it('修改日期：重疊、順序不對都擋下', async () => {
    const v = await as('admin')
    const url = '/api/terms/' + encodeURIComponent(T)
    const ok = await v.patch(url, { start: '2026-12-14', end: '2027-02-26', weeks: 11 }).expect(200)
    expect(ok.body.terms.find((t: Term) => t.id === T)).toMatchObject({ start: '2026-12-14', end: '2027-02-26' })
    const bad = await v.patch(url, { start: '2026-12-14', end: '2026-12-01', weeks: 11 }).expect(400)
    expect(bad.body.error.message).toBe('結束日要晚於開課日')
    await v.patch(url, { start: '2026-12-14', end: '2027-03-10', weeks: 11 }).expect(400)
  })

  it('新增年度：要依序、不能重疊；空的季別可以刪除', async () => {
    const v = await as('admin')
    const { terms } = await v.boot()
    const rows = (y: number) => yearDraft(terms, y).map(({ id, start, end, weeks }) => ({ id, start, end, weeks }))
    await v.post('/api/terms/year', { year: 2029, terms: rows(2029) }).expect(400)
    const clash = rows(2028).map((r) => (r.id === '2028冬季班' ? { ...r, start: '2027-11-10' } : r))
    expect((await v.post('/api/terms/year', { year: 2028, terms: clash }).expect(400)).body.error.message).toContain(
      '重疊',
    )
    const r = await v.post('/api/terms/year', { year: 2028, terms: rows(2028) }).expect(201)
    expect(r.body.terms.filter((t: Term) => t.year === 2028)).toHaveLength(6)
    await v.post('/api/terms/year', { year: 2028, terms: rows(2028) }).expect(400)
    await v.del('/api/terms/' + encodeURIComponent('2028秋季班')).expect(200)
    await v.del('/api/terms/' + encodeURIComponent(T)).expect(409)
    await v.del('/api/terms/' + encodeURIComponent(S1)).expect(409)
    await v.switchTo('teacher')
    await v.post('/api/terms/year', { year: 2028, terms: rows(2028) }).expect(403)
  })

  it('遊學團：新增梯次；改名時課程和學生一起更新，有學生的團不能移除', async () => {
    const v = await as('admin')
    const dates = { start: '2027-04-05', end: '2027-04-30', weeks: 4 }
    const add = {
      name: '2027春季遊學團',
      en: 'Spring 2027 Study Tour',
      ...dates,
      groups: [{ name: '京都研習團', en: '' }],
    }
    await v.post('/api/terms/tour', add).expect(201)
    await v.post('/api/terms/tour', add).expect(409)
    await v.post('/api/terms/tour', { ...add, name: '另一團', groups: [add.groups[0], add.groups[0]] }).expect(400)
    const b = await v.boot(TOUR)
    const old = b.terms.find((t) => t.id === TOUR)!
    const url = '/api/terms/tour/' + encodeURIComponent(TOUR)
    const base = { en: '', start: old.start, end: old.end, weeks: old.weeks }
    const [g1, g2] = old.groups.map((g) => g.name) as [string, string]
    await v.put(url, { ...base, name: TOUR, groups: [{ name: g1, en: '', old: g1 }] }).expect(409)
    const n1 = b.students.filter((s) => s.special === g1).length
    // 兩團互換名稱也不會混在一起
    const groups = [
      { name: g2, en: '', old: g1 },
      { name: g1, en: '', old: g2 },
    ]
    await v.put(url, { ...base, name: '寒假研習', groups }).expect(200)
    const after = await v.boot('寒假研習')
    expect(after.students).toHaveLength(b.students.length)
    expect(after.students.filter((s) => s.special === g2)).toHaveLength(n1)
    expect(after.courses.filter((c) => c.term === '寒假研習')).toHaveLength(
      b.courses.filter((c) => c.term === TOUR).length,
    )
    expect(after.terms.some((t) => t.id === TOUR)).toBe(false)
  })

  it('換季：到了開課日本季自動換，前一季只能查看；志願要重新收集，帶入上次填的', async () => {
    const v = await as('admin')
    const r = await v.post('/api/terms/clock', { date: '2027-03-08' }).expect(200)
    expect(r.body.today).toBe('2027-03-08')
    const b = await v.boot()
    expect(b.term).toBe(NX)
    expect((await v.get('/api/logs')).body.logs[0]).toMatchObject({ detail: `換季：${T} → ${NX}` })
    // 已結束的季別：看得到，不能改
    expect((await v.boot(T)).students.length).toBe(200)
    const no = async (p: Promise<{ body: { error: { message: string } } }>) =>
      expect((await p).body.error.message).toBe(`${T}已結束，只能查看`)
    await no(v.patch('/api/courses/C001', { start: 15 }).expect(409))
    await no(v.del('/api/courses', { ids: ['C001'] }).expect(409))
    await no(v.post('/api/courses/batch', { action: 'room', ids: ['C001'], room: '301' }).expect(409))
    await no(v.patch('/api/students/S1150201' + q(T), { zh: '改名' }).expect(409))
    await no(v.post('/api/students/level' + q(T), { ids: ['S1150201'], level: 'sug' }).expect(409))
    await no(v.post('/api/import/renew' + q(T), { rows: [{ id: 'S1150201', renew: '不續讀', prefs: [] }] }).expect(409))
    // 志願收集：換季後尚未設定
    await v.post('/api/teachers/remind', { ids: ['T001'] }).expect(409)
    await v.switchTo('teacher')
    await v.put('/api/me/wishes', { wishes: ['會話'], others: [], lv: ['A'] }).expect(409)
    await v.switchTo('admin')
    const had = b.teachers.find((t) => t.id === 'T001')!
    const w = await v
      .patch('/api/teachers/wish-collect', { start: '2027-03-08', end: '2027-04-10', open: true })
      .expect(200)
    expect(w.body.settings.wishTerm).toBe('2027夏季班')
    expect(w.body.teachers.find((t: Teacher) => t.id === 'T001')).toMatchObject({
      wishes: null,
      last: { wishes: had.wishes, others: had.others },
    })
    await v.switchTo('teacher')
    const sent = await v.put('/api/me/wishes', { wishes: had.wishes!, others: had.others, lv: had.lv }).expect(200)
    expect(sent.body.teacher).toMatchObject({ wishes: had.wishes, last: null })
    expect(sent.body.teacher.wishAt).toMatch(/^2027-03-08/)
  })

  it('學生端跟著換季：上一季結束、下一季還沒編班時不能申請調整', async () => {
    const v = await as('admin')
    await v.post('/api/terms/clock', { date: '2027-03-08' }).expect(200)
    await v.switchTo('student')
    const h = await v.get('/api/my').expect(200)
    expect(h.body).toMatchObject({ ended: true, term: { id: T } })
    await v.post('/api/my/requests', { want: '3', reason: '早上要打工' }).expect(409)
  })
})

describe('級數判定', () => {
  it('改判要填原因，留下判定紀錄，可以復原', async () => {
    const v = await as('placer')
    const s = (await v.boot()).students.find((x) => x.level === '—')!
    const other = s.sug === 'C' ? 'D' : 'C'
    await v.post('/api/students/level', { ids: [s.id], level: other }).expect(400)
    const r = await v.post('/api/students/level', { ids: [s.id], level: other, why: '口語流利' }).expect(200)
    const after = r.body.students.find((x: Student) => x.id === s.id)
    expect(after).toMatchObject({ level: other, judge: '判定完成', judgeBy: '楊淑芬', judgeWhy: '口語流利' })
    const u = await v.post('/api/students/level/undo', { rows: r.body.undo }).expect(200)
    expect(u.body.students.find((x: Student) => x.id === s.id)).toMatchObject({ level: '—', judge: s.judge })
  })

  it('批次套用各自的系統建議', async () => {
    const v = await as('placer')
    const wait = (await v.boot()).students.filter((x) => x.level === '—').slice(0, 6)
    const r = await v.post('/api/students/level', { ids: wait.map((s) => s.id), level: 'sug' }).expect(200)
    for (const s of wait) expect(r.body.students.find((x: Student) => x.id === s.id).level).toBe(s.sug)
  })
})

describe('提醒的忽略與恢復', () => {
  it('忽略、恢復單筆、全部恢復', async () => {
    const v = await as('admin')
    const items = [
      { key: 'cf|a', label: '週一 A' },
      { key: 'cf|b', label: '週二 B' },
      { key: 'cf|c', label: '週三 C' },
    ]
    const r = await v.post('/api/ignored', { items }).expect(200)
    expect(r.body.ignored).toHaveLength(3)
    expect((await v.del('/api/ignored', { keys: ['cf|a'] }).expect(200)).body.ignored).toHaveLength(2)
    expect((await v.del('/api/ignored', {}).expect(200)).body.ignored).toHaveLength(0)
  })
})

describe('教師、教室、設定', () => {
  it('新增教師與停用', async () => {
    const v = await as('admin')
    const body = {
      name: '測試老師',
      title: '兼任講師',
      type: '兼任',
      base: 10,
      max: 16,
      online: true,
      lv: ['A', 'I'],
      wishes: null,
      others: [],
      active: true,
    }
    const r = await v.post('/api/teachers', body).expect(201)
    expect(r.body.teacher).toMatchObject({ id: 'T013', lv: ['A', 'I'] })
    const p = await v.patch('/api/teachers/T013', { active: false }).expect(200)
    expect(p.body.teacher.active).toBe(false)
  })

  it('教室代碼重複會被拒絕', async () => {
    const v = await as('admin')
    await v.post('/api/rooms', { id: '26303', name: 'x', cap: 10, bld: '', eq: [], open: '', st: '正常' }).expect(409)
  })

  it('重複設定：隔週、開始日期存得起來，沒有上課日或超出季別就擋下', async () => {
    const a = await as('admin')
    const term = (await a.boot()).terms.find((t) => t.id === T)!
    const repeat = { rule: '每兩週', from: addDays(term.start, 7), until: null, count: 3 }
    const elective = { ...newCourse, type: '選修', name: '書法與文化', days: [4], start: 15, students: [], repeat }
    const made = await a.post('/api/courses', { courses: [elective] }).expect(201)
    const id = made.body.ids[0] as string
    expect(cById(made.body.courses, id).repeat).toEqual(repeat)
    // 換時間不會動到重複設定
    const moved = await a.patch('/api/courses/' + id, { days: [5] }).expect(200)
    expect(cById(moved.body.courses, id).repeat).toEqual(repeat)
    const bad = (r: object) =>
      a.put('/api/courses/group', { ids: [id], courses: [{ ...elective, id, repeat: { ...repeat, ...r } }] })
    await bad({ from: addDays(term.end, 3) }).expect(400)
    await bad({ count: null, until: term.start }).expect(400)
    const saved = await bad({ rule: '不重複', from: null, count: null }).expect(200)
    expect(cById(saved.body.courses, id).repeat).toEqual({ rule: '不重複', from: null, until: null, count: null })
  })

  it('教室借用：有課、已借出、非開放時段不能借；可以編輯、取消', async () => {
    const v = await as('admin')
    const boot = async () => (await v.get('/api/bootstrap' + q(T)).expect(200)).body
    const { loans, today } = await boot()
    expect(loans.length).toBeGreaterThan(3)
    // 找本季之後的一個週三：301 上午沒有課
    const day = (n: number) => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10)
    const wed = [...Array(7).keys()].map((i) => day(i + 7)).find((d) => new Date(d).getUTCDay() === 3)!
    const one = { room: '301', start: wed, end: wed, from: 10, to: 12, who: '圖書館', why: '新書發表' }
    const r = await v.post('/api/loans', one).expect(201)
    const made = r.body.loans.find((l: { id: number }) => l.id === r.body.id)
    expect(made).toMatchObject(one)
    // 同一時段再借：擋下，說明借給誰
    const again = await v.post('/api/loans', { ...one, from: 11, to: 13, who: '體育室' }).expect(409)
    expect(JSON.stringify(again.body)).toContain('已借給圖書館')
    // 不在開放時段、過去的日期、時間顛倒、維護中的教室
    await v.post('/api/loans', { ...one, from: 17, to: 18 }).expect(409)
    await v.post('/api/loans', { ...one, start: day(-3), end: day(-3) }).expect(409)
    await v.post('/api/loans', { ...one, from: 12, to: 10 }).expect(400)
    await v.post('/api/loans', { ...one, room: '303' }).expect(409)
    // 編輯自己那一筆不算重複
    const e = await v.put('/api/loans/' + made.id, { ...one, to: 13 }).expect(200)
    expect(e.body.loans.find((l: { id: number }) => l.id === made.id).to).toBe(13)
    const del = await v.del('/api/loans/' + made.id).expect(200)
    expect(del.body.loans).toHaveLength(loans.length)
    // 已經結束的只能看
    const old = loans.find((l: { end: string }) => l.end < today)
    if (old) await v.del('/api/loans/' + old.id).expect(409)
    // 老師看不到、也不能登記
    const t = await as('teacher')
    expect((await t.get('/api/bootstrap').expect(200)).body.loans).toEqual([])
    await t.post('/api/loans', one).expect(403)
  })

  it('排序規則與開班決定', async () => {
    const v = await as('admin')
    expect((await v.patch('/api/settings', { sort: 'name' }).expect(200)).body.settings.sort).toBe('name')
    const k = `${T}|B|1`
    const r = await v.patch('/api/settings', { openDecisions: { [k]: 'm2' } }).expect(200)
    expect(r.body.settings.openDecisions).toMatchObject({ [k]: 'm2', [`${T}|A|1`]: '3' })
    const c = await v.patch('/api/settings', { openDecisions: { [k]: '' } }).expect(200)
    expect(c.body.settings.openDecisions).not.toHaveProperty([k])
    await v.patch('/api/settings', { openDecisions: { [k]: 'm9' } }).expect(400)
  })

  it('決定開班要選課程；改成併入或不開班就不留課程名稱', async () => {
    const v = await as('admin')
    const k = `${T}|C|2`
    const r = await v
      .patch('/api/settings', { openDecisions: { [k]: '2' }, openSubjects: { [k]: '口語表達' } })
      .expect(200)
    expect(r.body.settings.openSubjects).toMatchObject({ [k]: '口語表達' })
    const m = await v.patch('/api/settings', { openDecisions: { [k]: 'x' } }).expect(200)
    expect(m.body.settings.openSubjects).not.toHaveProperty([k])
    // 老師登入不會拿到開班決定
    const t = await as('teacher')
    const b = await t.get('/api/bootstrap').expect(200)
    expect(b.body.settings.openSubjects).toEqual({})
  })

  it('匯入時段意願：只改想上的時段，記下匯入時間；查無學號整批不匯入', async () => {
    const v = await as('admin')
    const at = async () => (await v.get('/api/bootstrap' + q(T)).expect(200)).body
    const [x, y] = (await at()).students
    const other = (c: string) => (c === '1' ? '2' : '1')
    const post = (rows: object[]) => v.post('/api/import/slots' + q(T), { rows })
    await post([
      { id: x.id, code: other(x.code) },
      { id: 'S1159997', code: '1' },
    ]).expect(404)
    await post([
      { id: x.id, code: '1' },
      { id: x.id, code: '2' },
    ]).expect(409)
    await post([{ id: x.id, code: '5' }]).expect(400)
    expect((await at()).students.find((s: { id: string }) => s.id === x.id).code).toBe(x.code)
    const r = await post([
      { id: x.id, code: other(x.code) },
      { id: y.id, code: other(y.code) },
    ]).expect(201)
    expect(r.body.count).toBe(2)
    expect(r.body.settings.slotsAt[T]).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)
    const now = await at()
    const find = (id: string) => now.students.find((s: { id: string }) => s.id === id)
    expect([find(x.id).code, find(y.id).code]).toEqual([other(x.code), other(y.code)])
    expect({ ...find(x.id), code: '' }).toEqual({ ...x, code: '' })
    // 老師不能匯入
    await (await as('teacher')).post('/api/import/slots' + q(T), { rows: [{ id: x.id, code: '1' }] }).expect(403)
  })

  it('帳號管理：不能停用自己或拿掉自己的管理者身分；新增帳號給臨時密碼', async () => {
    const v = await as('admin')
    const list = await v.get('/api/accounts').expect(200)
    const me = list.body.accounts.find((a: { username: string }) => a.username === 'lin.pj')
    await v.patch(`/api/accounts/${me.id}`, { status: '停用' }).expect(400)
    await v.patch(`/api/accounts/${me.id}`, { roles: ['teacher'] }).expect(400)
    const body = { username: 'new.user', name: '新老師', roles: ['teacher'], teacherId: 'T003' }
    const r = await v.post('/api/accounts', body).expect(201)
    expect(r.body.tempPassword).toBeTruthy()
    expect(r.body.accounts.find((a: { username: string }) => a.username === 'new.user').status).toBe(
      '首次登入待變更密碼',
    )
    await v.post('/api/accounts', { ...body, username: 'x.user', roles: [] }).expect(400)
  })
})

describe('Excel 匯入', () => {
  it('四種資料；編號重複整批不匯入；多餘的個資欄位會被捨棄', async () => {
    const v = await as('admin')
    const one = { zh: '匯入生', en: 'Imported', nat: '日本', special: '自費生', code: '2' }
    const s = await v
      .post('/api/import/students' + q(S1), { rows: [{ ...one, id: 'S1151301', passport: 'X123', email: 'a@b.c' }] })
      .expect(201)
    expect(s.body.students.find((x: Student) => x.id === 'S1151301')).toMatchObject({ zh: '匯入生', term: S1 })
    expect(JSON.stringify(s.body.students)).not.toContain('X123')
    await v.post('/api/import/students' + q(S1), { rows: [{ ...one, id: 'S1151301' }] }).expect(409)
    const t = { id: 'T101', name: '周怡君', type: '專任', base: 18, lv: ['B', 'A'], phone: '0900' }
    const r = await v.post('/api/import/teachers', { rows: [t] }).expect(201)
    expect(r.body.teachers.find((x: Teacher) => x.id === 'T101')).toMatchObject({
      lv: ['A', 'B'],
      wishes: null,
      max: 36,
    })
    await v.post('/api/import/rooms', { rows: [{ id: '26312', name: '26312 教室', cap: 20, bld: '' }] }).expect(201)
    const c = await v
      .post('/api/import/scores' + q(S1), { rows: [{ id: 'S1151301', listen: 320, read: 410, total: 365 }] })
      .expect(201)
    expect(c.body.students.find((x: Student) => x.id === 'S1151301')).toMatchObject({ sug: 'B', judge: '待判定' })
    await v.post('/api/import/scores', { rows: [{ id: 'S1159999', listen: 1, read: 1, total: 1 }] }).expect(404)
    await v.post('/api/import/nope', { rows: [] }).expect(404)
  })
})

describe('下一季', () => {
  it('發佈後另成一季：升一級、時段不變、課程與學生各自獨立，而且只能發佈一次', async () => {
    const v = await as('admin')
    const before = await v.boot()
    const r = await v.post('/api/nextterm/publish', { from: T, to: NX, scope: 'students' }).expect(200)
    const next = r.body.courses.filter((c: Course) => c.term === NX) as Course[]
    const now = before.courses.filter((c) => c.term === T && c.type === '小班')
    expect(next.map((c) => c.code).sort()).toEqual(
      now.map((c) => String.fromCharCode(c.code.charCodeAt(0) + 1) + c.code.slice(1)).sort(),
    )
    expect(next.some((c) => c.students.length > 0)).toBe(true)
    const nb = await v.boot(NX)
    const quit = before.students.filter((s) => s.renew === '不續讀').map((s) => s.id)
    expect(quit.length).toBeGreaterThan(0)
    expect(nb.students.some((s) => quit.includes(s.id))).toBe(false)
    const rose = nb.students.find((s) => s.id === 'S1150201')!
    expect(rose).toMatchObject({ level: 'B', code: '1', renew: '未回覆' })
    // 本季的資料不受影響
    await v.post('/api/students/level' + q(NX), { ids: ['S1150201'], level: 'C', why: '表現優異' }).expect(200)
    expect((await v.boot()).students.find((s) => s.id === 'S1150201')!.level).toBe('A')
    await v.post('/api/nextterm/publish', { from: T, to: NX, scope: 'students' }).expect(409)
  })

  it('只複製課程結構：沒有老師的班存成草稿', async () => {
    const v = await as('admin')
    const r = await v
      .post('/api/nextterm/publish', {
        from: T,
        to: NX,
        scope: 'structure',
        overrides: { C001: { teacher: 'T003', room: '301' } },
      })
      .expect(200)
    const next = r.body.courses.filter((c: Course) => c.term === NX) as Course[]
    expect(next.filter((c) => c.status === '正常').map((c) => [c.teacher, c.room])).toEqual([['T003', '301']])
    const wait = next.find((c) => !c.teacher)!
    await v.post('/api/courses/batch', { action: 'publish', ids: [wait.id] }).expect(409)
  })
})

it('連續往下排：冬 → 春 → 夏，每一季各自獨立', async () => {
  const v = await as('admin')
  const SU = '2027夏季班'
  await v.post('/api/nextterm/publish', { from: NX, to: SU, scope: 'students' }).expect(409)
  await v.post('/api/nextterm/publish', { from: T, to: NX, scope: 'students' }).expect(200)
  const b = await v.boot(NX)
  const kid = b.students.find(
    (s) => s.level !== '—' && b.courses.some((c) => c.term === NX && c.students.includes(s.id)),
  )!
  await v.post('/api/import/renew' + q(NX), { rows: [{ id: kid.id, renew: '確定續讀', prefs: [] }] }).expect(201)
  const had = (await v.boot(SU)).students.length
  const r = await v.post('/api/nextterm/publish', { from: NX, to: SU, scope: 'students' }).expect(200)
  expect(r.body.terms.find((t: Term) => t.id === SU).from).toBe(NX)
  const su = await v.boot(SU)
  // 目標季別原本的學生保留
  expect(su.students.length).toBeGreaterThan(had)
  const me = su.students.find((s) => s.id === kid.id)!
  expect(me.level).toBe(String.fromCharCode(kid.level.charCodeAt(0) + 1))
  expect(me.hist[0]).toEqual([NX, kid.level])
  // 春季班沒判定級數的，夏季班仍待判定
  const wait = b.students.find((s) => s.type === 'cont' && s.level === '—')!
  expect(su.students.find((s) => s.id === wait.id)).toMatchObject({ level: '—', type: 'ret', gap: 1 })
  await v.post('/api/nextterm/publish', { from: SU, to: NX, scope: 'students' }).expect(400)
})

it('草稿可以先不排老師、教室和學生；排完才能發布', async () => {
  const v = await as('admin')
  const c = { ...newCourse, teacher: '', room: '', students: [], status: '草稿' }
  const r = await v.post('/api/courses', { courses: [c] }).expect(201)
  const id = r.body.ids[0] as string
  expect(cById(r.body.courses, id)).toMatchObject({ teacher: '', room: '', status: '草稿' })
  await v.post('/api/courses', { courses: [{ ...c, status: '正常' }] }).expect(400)
  await v.post('/api/courses/batch', { action: 'publish', ids: [id] }).expect(409)
  await v.patch('/api/courses/' + id, { status: '正常' }).expect(400)
  await v.patch('/api/courses/' + id, { teacher: 'T004', room: '302', students: ['S1150220'] }).expect(200)
  const p = await v.post('/api/courses/batch', { action: 'publish', ids: [id] }).expect(200)
  expect(cById(p.body.courses, id).status).toBe('正常')
  // 改回草稿後，老師端看不到
  await v.patch('/api/courses/' + id, { teacher: 'T001', status: '草稿' }).expect(200)
  await v.switchTo('teacher')
  expect((await v.boot()).courses.some((c) => c.id === id)).toBe(false)
})

it('示範環境的日期：不在冬季班期間進來，就挪到冬季班，星期幾不變', () => {
  const day = (d: string) => new Date(d + 'T00:00:00Z').getUTCDay()
  expect(demoShift('2026-12-30')).toBe(0)
  for (const d of ['2027-02-15', '2027-05-01', '2028-07-04', '2026-11-30']) {
    const t = addDays(d, demoShift(d))
    expect(t >= '2027-01-04' && t <= '2027-01-10').toBe(true)
    expect(day(t)).toBe(day(d))
  }
})

it('舊版沙盒的訪客回來時，換成新的示範環境', async () => {
  const v = await visitor()
  await pool.query('UPDATE sandboxes SET seed_version = 1')
  const r = await v.get('/api/session').expect(200)
  expect(r.body.sandbox.created).toBe(true)
})

describe('停課日', () => {
  type H = { id: number; start: string; end: string; name: string }
  const find = (l: H[], name: string) => l.find((h) => h.name === name)!
  const mine = async (v: Awaited<ReturnType<typeof as>>) =>
    ((await v.boot()).notices as { kind: string; title: string; body: string }[]).filter((n) => n.kind === '停課')
  const typhoon = { start: '2027-01-13', end: '2027-01-13', name: '颱風停班課', en: 'Typhoon', notify: true }

  it('新增後通知當天有課的老師；改日期會收回舊通知；刪除後通知恢復上課', async () => {
    const v = await as('admin')
    const r = await v.post('/api/holidays', typhoon).expect(201)
    expect(r.body.told).toBeGreaterThan(0)
    const { id } = find(r.body.holidays, '颱風停班課')
    await v.switchTo('teacher')
    expect(await mine(v)).toMatchObject([{ title: '1/13 停課通知：颱風停班課' }])
    await v.post('/api/holidays', typhoon).expect(403)

    await v.switchTo('admin')
    await v.put('/api/holidays/' + id, { ...typhoon, start: '2027-01-14', end: '2027-01-15' }).expect(200)
    await v.switchTo('teacher')
    expect(await mine(v)).toMatchObject([
      { title: '1/14–1/15 停課通知：颱風停班課', body: expect.stringContaining('1/13') },
    ])

    await v.switchTo('admin')
    const d = await v.del('/api/holidays/' + id, {}).expect(200)
    expect(find(d.body.holidays, '颱風停班課')).toBeUndefined()
    await v.switchTo('teacher')
    expect(await mine(v)).toMatchObject([{ title: '1/14–1/15 恢復上課' }])
  })

  it('日期不能重疊、不能倒過來；已經結束的季別不能改', async () => {
    const v = await as('admin')
    const list = (await v.boot()).holidays as H[]
    await v.post('/api/holidays', { ...typhoon, start: '2027-02-10', end: '2027-02-11' }).expect(409)
    await v.post('/api/holidays', { ...typhoon, start: '2027-01-14' }).expect(400)
    await v.post('/api/holidays', { ...typhoon, name: ' ' }).expect(400)
    await v.post('/api/holidays', { ...typhoon, start: '2026-10-14', end: '2026-10-14' }).expect(409)
    await v.del('/api/holidays/' + find(list, '颱風').id, {}).expect(409)
    // 不勾通知就不通知
    const r = await v.post('/api/holidays', { ...typhoon, notify: false }).expect(201)
    expect(r.body.told).toBe(0)
  })

  it('新增年度會帶入日期固定的國定假日，不會重複', async () => {
    const v = await as('admin')
    const b = await v.boot()
    const rows = yearDraft(b.terms, 2028).map(({ id, start, end, weeks }) => ({ id, start, end, weeks }))
    const r = await v.post('/api/terms/year', { year: 2028, terms: rows }).expect(201)
    const added = (r.body.holidays as H[]).slice((b.holidays as H[]).length)
    // 2027/12/25 遇週六，12/24 已經有補假，不再新增
    expect(added.map((h) => `${h.start} ${h.name}`)).toEqual([
      '2028-02-28 和平紀念日',
      '2028-05-01 勞動節',
      '2028-09-28 教師節',
      '2028-10-10 國慶日',
      '2028-10-25 臺灣光復節',
      '2028-12-25 行憲紀念日',
    ])
  })
})
