import { afterAll, describe, expect, it } from 'vitest'
import type { StudentHome, StudentRequest, Student } from '@sched/shared'
import { pool } from '../src/db/pool'
import { visitor } from './helpers'

afterAll(() => pool.end())

const as = async (i: 0 | 1 | 3) => {
  const v = await visitor()
  await v.login(i).expect(200)
  return v
}

describe('學生帳號', () => {
  it('學生登入後只拿得到自己的課表', async () => {
    const s = await as(3)
    const r = await s.get('/api/my').expect(200)
    const home = r.body as StudentHome
    expect(home.student.id).toBe('S1150201')
    expect(home.courses.length).toBeGreaterThan(0)
    for (const c of home.courses) expect(c.teacher).not.toBe('')
    // 回傳內容不包含其他學生的名單
    expect(JSON.stringify(home)).not.toContain('S1150202')
  })

  it('學生不能呼叫管理與老師的 API', async () => {
    const s = await as(3)
    await s.get('/api/bootstrap').expect(403)
    await s.get('/api/accounts').expect(403)
    await s.get('/api/logs').expect(403)
    await s.patch('/api/students/S1150201', { level: 'H' }).expect(403)
    await s.post('/api/requests/1/decide', { approve: true, reply: '' }).expect(403)
  })

  it('老師、管理者不能進學生端 API', async () => {
    const t = await as(1)
    await t.get('/api/my').expect(403)
    const a = await as(0)
    await a.get('/api/my').expect(403)
  })

  it('提出、重複提出、撤回申請', async () => {
    const s = await as(3)
    const home = (await s.get('/api/my').expect(200)).body as StudentHome
    await s.post('/api/my/requests', { want: home.student.code, reason: '想換時段測試' }).expect(400)
    await s.post('/api/my/requests', { want: '999', reason: '想換時段測試' }).expect(400)
    await s.post('/api/my/requests', { want: '231', reason: '短' }).expect(400)
    const r = await s.post('/api/my/requests', { want: '231', reason: '早上要上語言交換課程' }).expect(201)
    const mine = (r.body as StudentHome).requests
    expect(mine).toHaveLength(1)
    expect(mine[0]!.status).toBe('待審核')
    await s.post('/api/my/requests', { want: '341', reason: '再申請一次看看' }).expect(409)
    const d = await s.del(`/api/my/requests/${mine[0]!.id}`).expect(200)
    expect((d.body as StudentHome).requests).toHaveLength(0)
  })

  it('帳號與權限頁面不列出學生帳號', async () => {
    const a = await as(0)
    const r = await a.get('/api/accounts').expect(200)
    expect(r.body.accounts.length).toBeGreaterThan(0)
    expect(r.body.accounts.every((u: { role: string }) => u.role !== 'student')).toBe(true)
  })
})

describe('調整申請審核', () => {
  it('管理者看得到待審核申請，老師看不到', async () => {
    const a = await as(0)
    const b = (await a.get('/api/bootstrap').expect(200)).body
    expect(b.requests.some((r: StudentRequest) => r.student === 'S1150204' && r.status === '待審核')).toBe(true)
    const t = await as(1)
    expect((await t.get('/api/bootstrap').expect(200)).body.requests).toEqual([])
  })

  it('同意後寫入學生的偏好時段與必排，學生看得到結果', async () => {
    const s = await as(3)
    const created = (await s.post('/api/my/requests', { want: '341', reason: '上午要去醫院復健' }).expect(201))
      .body as StudentHome
    const rid = created.requests[0]!.id
    // 同一個沙盒的管理者（同一位訪客切換帳號）
    await s.post('/api/auth/logout').expect(200)
    await s.login(0).expect(200)
    const r = await s.post(`/api/requests/${rid}/decide`, { approve: true, reply: '已幫你改到下午班' }).expect(200)
    const st = (r.body.students as Student[]).find((x) => x.id === 'S1150201')!
    expect(st.code).toBe('341')
    expect(st.forced?.why).toContain('上午要去醫院復健')
    await s.post(`/api/requests/${rid}/decide`, { approve: false, reply: '' }).expect(409)
    await s.post('/api/auth/logout').expect(200)
    await s.login(3).expect(200)
    const home = (await s.get('/api/my').expect(200)).body as StudentHome
    expect(home.student.code).toBe('341')
    expect(home.requests[0]).toMatchObject({ status: '已同意', reply: '已幫你改到下午班', decidedBy: '林佩君' })
    // 15–17 沒有 A 級的班：課表不變
    expect(home.courses.map((c) => c.code)).toContain('A1-1')
  })

  it('同意時有同級、同時段、有名額的班就直接轉班', async () => {
    const s = await as(3)
    const before = (await s.get('/api/my').expect(200)).body as StudentHome
    expect(before.courses.map((c) => c.id)).toContain('C001')
    const created = (
      await s.post('/api/my/requests', { want: '232', reason: '週一上午要打工，想改週二下午' }).expect(201)
    ).body as StudentHome
    await s.post('/api/auth/logout').expect(200)
    await s.login(0).expect(200)
    const r = await s.post(`/api/requests/${created.requests[0]!.id}/decide`, { approve: true, reply: '' }).expect(200)
    const courses = r.body.courses as { id: string; students: string[] }[]
    expect(courses.find((c) => c.id === 'C001')!.students).not.toContain('S1150201')
    expect(courses.find((c) => c.id === 'C013')!.students).toContain('S1150201')
    await s.post('/api/auth/logout').expect(200)
    await s.login(3).expect(200)
    const home = (await s.get('/api/my').expect(200)).body as StudentHome
    expect(home.courses.map((c) => c.id)).toEqual(['C013'])
    expect(home.requests[0]!.reply).toContain('A3-3')
  })

  it('不同意也會回覆學生，不改資料', async () => {
    const a = await as(0)
    const b = (await a.get('/api/bootstrap').expect(200)).body
    const rq = b.requests.find((r: StudentRequest) => r.student === 'S1150204')
    const r = await a.post(`/api/requests/${rq.id}/decide`, { approve: false, reply: '' }).expect(200)
    const st = (r.body.students as Student[]).find((x) => x.id === 'S1150204')!
    expect(st.code).toBe('232')
    expect(r.body.requests.find((x: StudentRequest) => x.id === rq.id).reply).toContain('額滿')
  })
})

describe('跨身分通知', () => {
  it('管理者發課程異動通知 → 學生與授課老師都收到', async () => {
    const v = await as(0)
    await v
      .post('/api/courses/batch', { action: 'notify', ids: ['C001'], msg: '下週一改到 26309 教室上課' })
      .expect(200)
    await v.post('/api/auth/logout').expect(200)
    await v.login(3).expect(200)
    const home = (await v.get('/api/my').expect(200)).body as StudentHome
    expect(home.notices[0]).toMatchObject({ kind: '課程', body: '下週一改到 26309 教室上課', read: false })
    expect(home.notices[0]!.title).toContain('A1-1')
    const after = (await v.post('/api/my/notices/read').expect(200)).body as StudentHome
    expect(after.notices.every((n) => n.read)).toBe(true)
    await v.post('/api/auth/logout').expect(200)
    await v.login(1).expect(200)
    const b = (await v.get('/api/bootstrap').expect(200)).body
    expect(b.notices[0].body).toBe('下週一改到 26309 教室上課')
  })

  it('老師判定級數 → 學生收到通知、級數同步', async () => {
    const v = await as(1)
    await v.patch('/api/students/S1150201', { level: 'B', judge: '判定完成' }).expect(200)
    await v.post('/api/auth/logout').expect(200)
    await v.login(3).expect(200)
    const home = (await v.get('/api/my').expect(200)).body as StudentHome
    expect(home.student.level).toBe('B')
    expect(home.notices[0]).toMatchObject({ kind: '分級', title: '分班級數更新：B 級', sender: '王大明' })
  })

  it('管理者提醒填志願 → 老師收到；審核申請 → 學生收到', async () => {
    const v = await as(0)
    await v.post('/api/teachers/remind', { ids: ['T001'] }).expect(200)
    await v.post('/api/auth/logout').expect(200)
    await v.login(1).expect(200)
    const b = (await v.get('/api/bootstrap').expect(200)).body
    expect(b.notices[0].title).toContain('開課志願')
    await v.post('/api/auth/logout').expect(200)
    await v.login(3).expect(200)
    const c = (await v.post('/api/my/requests', { want: '122', reason: '想換到上午十點的班' }).expect(201))
      .body as StudentHome
    await v.post('/api/auth/logout').expect(200)
    await v.login(0).expect(200)
    await v.post(`/api/requests/${c.requests[0]!.id}/decide`, { approve: false, reply: '十點班已額滿' }).expect(200)
    await v.post('/api/auth/logout').expect(200)
    await v.login(3).expect(200)
    const home = (await v.get('/api/my').expect(200)).body as StudentHome
    expect(home.notices[0]).toMatchObject({ kind: '申請', body: '十點班已額滿' })
  })
})
