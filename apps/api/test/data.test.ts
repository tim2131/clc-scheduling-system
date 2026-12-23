import { afterAll, describe, expect, it } from 'vitest'
import { DEFAULT_REPEAT, type Course, type Student, type Teacher, type Term } from '@sched/shared'
import { pool } from '../src/db/pool'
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
    await a.post('/api/nextterm/publish', { scope: 'students' }).expect(200)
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
    const end = (await v.boot()).settings.wishEnd
    await v.patch('/api/teachers/wish-collect', { end, open: false }).expect(200)
    await v.patch('/api/teachers/wish-collect', { end: '2020-01-01', open: true }).expect(409)
    await v.switchTo('teacher')
    await t409(v)
    await v.switchTo('admin')
    await v.patch('/api/teachers/wish-collect', { end, open: true }).expect(200)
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
    expect(bad.body.error.message).toContain('需要排入學生')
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
    await v.post('/api/courses', { courses: [{ ...newCourse, term: NX, students: ['S1150220'] }] }).expect(409)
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

  it('修改季別行事曆', async () => {
    const v = await as('admin')
    const ok = await v
      .patch('/api/terms', { terms: [{ id: T, start: '2026-12-14', end: '2027-02-26', weeks: 11 }] })
      .expect(200)
    expect(ok.body.terms.find((t: Term) => t.id === T)).toMatchObject({ start: '2026-12-14', end: '2027-02-26' })
    const bad = await v
      .patch('/api/terms', { terms: [{ id: T, start: '2026-12-14', end: '2026-12-01', weeks: 11 }] })
      .expect(400)
    expect(bad.body.error.message).toBe('結束日要晚於開課日')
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
    const r = await v.post('/api/nextterm/publish', { scope: 'students' }).expect(200)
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
    await v.post('/api/nextterm/publish', { scope: 'students' }).expect(409)
  })

  it('只複製課程結構：沒有老師的班存成草稿', async () => {
    const v = await as('admin')
    const r = await v
      .post('/api/nextterm/publish', { scope: 'structure', overrides: { C001: { teacher: 'T003', room: '301' } } })
      .expect(200)
    const next = r.body.courses.filter((c: Course) => c.term === NX) as Course[]
    expect(next.filter((c) => c.status === '正常').map((c) => [c.teacher, c.room])).toEqual([['T003', '301']])
    const wait = next.find((c) => !c.teacher)!
    await v.post('/api/courses/batch', { action: 'publish', ids: [wait.id] }).expect(409)
  })
})

it('舊版沙盒的訪客回來時，換成新的示範環境', async () => {
  const v = await visitor()
  await pool.query('UPDATE sandboxes SET seed_version = 1')
  const r = await v.get('/api/session').expect(200)
  expect(r.body.sandbox.created).toBe(true)
})
