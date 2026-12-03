import { afterAll, describe, expect, it } from 'vitest'
import { NEXT_TERM, TERM, type Course } from '@sched/shared'
import { pool } from '../src/db/pool'
import { visitor } from './helpers'

afterAll(() => pool.end())

const admin = async () => {
  const v = await visitor()
  await v.login(0).expect(200)
  return v
}

describe('沙盒隔離', () => {
  it('一位訪客改資料，另一位看不到', async () => {
    const a = await admin()
    const b = await admin()
    await a.del('/api/courses', { ids: ['C001'] }).expect(200)
    const ra = await a.get('/api/bootstrap').expect(200)
    const rb = await b.get('/api/bootstrap').expect(200)
    expect(ra.body.courses.some((c: Course) => c.id === 'C001')).toBe(false)
    expect(rb.body.courses.some((c: Course) => c.id === 'C001')).toBe(true)
  })

  it('還原示範資料', async () => {
    const a = await admin()
    await a.del('/api/courses', { ids: ['C001', 'C002'] }).expect(200)
    await a.post('/api/sandbox/reset').expect(200)
    await a.login(0)
    const r = await a.get('/api/bootstrap').expect(200)
    expect(r.body.courses).toHaveLength(19)
  })
})

describe('權限', () => {
  it('老師不能修改課程、不能看帳號與日誌', async () => {
    const t = await visitor()
    await t.login(1).expect(200)
    await t.get('/api/bootstrap').expect(200)
    await t.patch('/api/courses/C001', { day: 2 }).expect(403)
    await t.post('/api/students', { zh: '測', en: 'T', nat: '日本', special: '自費生', code: '111' }).expect(403)
    await t.patch('/api/students/S1150201', { active: false }).expect(403)
    await t.patch('/api/students/S1150201', { level: 'B', judge: '判定完成' }).expect(200)
    await t.get('/api/accounts').expect(403)
    await t.get('/api/logs').expect(403)
  })

  it('老師可以填寫自己的開課志願', async () => {
    const t = await visitor()
    await t.login(1)
    const r = await t.put('/api/me/wishes', { wishes: ['會話 B級'], others: [], avail: ['1-8', '1-9'] }).expect(200)
    expect(r.body.teacher).toMatchObject({ id: 'T001', wishes: ['會話 B級'] })
  })
})

describe('課程', () => {
  it('移動課程會重新編碼並寫入日誌', async () => {
    const v = await admin()
    const r = await v.patch('/api/courses/C006', { day: 5, start: 15, reason: '移動' }).expect(200)
    const c = r.body.courses.find((x: Course) => x.id === 'C006')
    expect(c).toMatchObject({ day: 5, start: 15, code: 'A4' })
    const logs = await v.get('/api/logs').expect(200)
    expect(logs.body.logs[0]).toMatchObject({ action: '排課異動', user: '林佩君' })
    expect(logs.body.logs[0].ip).toMatch(/x$|…$/)
  })

  it('移動到衝堂的時段會回傳警告', async () => {
    const v = await admin()
    // C004 與 C005 原本在週二 10:00；把 C001（教室 26311、教師 T001）移過去
    const r = await v.patch('/api/courses/C001', { day: 2, start: 10 }).expect(200)
    const kinds = r.body.warnings.map((w: { kind: string }) => w.kind)
    expect(kinds).toContain('教室重複')
    expect(kinds).toContain('教師重複')
  })

  it('超過 18:00 或時數不合法會被拒絕', async () => {
    const v = await admin()
    await v.patch('/api/courses/C001', { start: 17, dur: 2 }).expect(400)
    await v.patch('/api/courses/C001', { dur: 9 }).expect(400)
  })

  it('一般課程沒排學生不能建立；選修可以', async () => {
    const v = await admin()
    const base = {
      term: TERM,
      name: '會話',
      level: 'C',
      day: 3,
      start: 8,
      dur: 2,
      teacher: 'T004',
      room: '302',
      cap: 12,
      repeat: '',
      status: '正常',
    }
    const bad = await v.post('/api/courses', { courses: [{ ...base, type: '必修', students: [] }] }).expect(400)
    expect(bad.body.error.message).toContain('需排入學生')
    const ok = await v
      .post('/api/courses', {
        courses: [
          { ...base, type: '選修', name: '台語入門', level: '—', students: [] },
          { ...base, type: '小班', students: ['S1150201'] },
        ],
      })
      .expect(201)
    expect(ok.body.ids).toHaveLength(2)
  })

  it('引用不存在的教室會被拒絕', async () => {
    const v = await admin()
    await v.patch('/api/courses/C001', { room: 'NOPE' }).expect(400)
  })

  it('路徑參數不接受奇怪字元（防注入）', async () => {
    const v = await admin()
    await v.patch("/api/courses/C001' OR '1'='1", { day: 2 }).expect(400)
  })

  it('批次發布草稿', async () => {
    const v = await admin()
    const r = await v.post('/api/courses/batch', { action: 'publish', ids: ['C018', 'C019'] }).expect(200)
    expect(r.body.courses.filter((c: Course) => c.status === '草稿')).toHaveLength(0)
  })
})

describe('教師、學生、教室、設定', () => {
  it('新增教師與停用', async () => {
    const v = await admin()
    const r = await v
      .post('/api/teachers', {
        name: '測試老師',
        title: '兼任講師',
        type: '兼任',
        base: 10,
        lv: ['A'],
        wishes: null,
        others: [],
        avail: [],
        active: true,
      })
      .expect(201)
    expect(r.body.teacher.id).toBe('T013')
    const p = await v.patch('/api/teachers/T013', { active: false }).expect(200)
    expect(p.body.teacher.active).toBe(false)
  })

  it('新增學生、批次改級數、智慧判定', async () => {
    const v = await admin()
    const r = await v
      .post('/api/students', { zh: '測試生', en: 'Tester', nat: '日本', special: '自費生', code: '111' })
      .expect(201)
    expect(r.body.id).toMatch(/^S115\d{4}$/)
    const b = await v.post('/api/students/batch-level', { ids: [r.body.id], level: 'B' }).expect(200)
    expect(b.body.students.find((s: { id: string }) => s.id === r.body.id)).toMatchObject({
      level: 'B',
      judge: '判定完成',
    })
    const j = await v.post('/api/students/judge').expect(200)
    expect(j.body.count).toBeGreaterThan(0)
  })

  it('教室代碼重複會被拒絕', async () => {
    const v = await admin()
    await v.post('/api/rooms', { id: '26303', name: 'x', cap: 10, bld: '', eq: [], open: '', st: '正常' }).expect(409)
  })

  it('修改排序規則', async () => {
    const v = await admin()
    const r = await v.patch('/api/settings', { sort: 'name' }).expect(200)
    expect(r.body.settings.sort).toBe('name')
  })

  it('帳號管理：不能停用自己；新增帳號給臨時密碼', async () => {
    const v = await admin()
    const list = await v.get('/api/accounts').expect(200)
    const me = list.body.accounts.find((a: { username: string }) => a.username === 'lin.pj')
    await v.patch(`/api/accounts/${me.id}`, { status: '停用' }).expect(400)
    const r = await v
      .post('/api/accounts', { username: 'new.user', name: '新老師', role: 'teacher', teacherId: 'T003' })
      .expect(201)
    expect(r.body.tempPassword).toBeTruthy()
    expect(r.body.accounts.find((a: { username: string }) => a.username === 'new.user').status).toBe(
      '首次登入待變更密碼',
    )
  })
})

describe('下一季', () => {
  it('發佈下一季只能一次，續讀生自動分配', async () => {
    const v = await admin()
    const r = await v.post('/api/nextterm/publish', { scope: 'students' }).expect(200)
    const next = r.body.courses.filter((c: Course) => c.term === NEXT_TERM)
    expect(next.length).toBeGreaterThan(0)
    expect(next.some((c: Course) => c.students.length > 0)).toBe(true)
    expect(r.body.settings.nextTermPublished).toBe(true)
    await v.post('/api/nextterm/publish', { scope: 'students' }).expect(409)
  })
})
