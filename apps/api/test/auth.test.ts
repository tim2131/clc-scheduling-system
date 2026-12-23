import { afterAll, describe, expect, it } from 'vitest'
import { DEMO_ACCOUNTS } from '@sched/shared'
import { pool } from '../src/db/pool'
import { visitor } from './helpers'

afterAll(() => pool.end())

describe('沙盒與登入', () => {
  it('第一次進站建立沙盒並發 CSRF token', async () => {
    const v = await visitor()
    const res = await v.get('/api/session').expect(200)
    expect(res.body.user).toBeNull()
    expect(res.body.sandbox.created).toBe(false)
    const cookies = String(res.headers['set-cookie'] ?? '')
    expect(cookies).toContain('sbx=')
  })

  it('cookie 帶 HttpOnly、SameSite', async () => {
    const v = await visitor()
    const res = await v.login()
    const sid = (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('sid='))!
    expect(sid).toMatch(/HttpOnly/i)
    expect(sid).toMatch(/SameSite=Lax/i)
  })

  it('沒有 CSRF token 的寫入請求被拒絕', async () => {
    const v = await visitor()
    await v.agent.post('/api/auth/login').send({ username: 'lin.pj', password: 'x' }).expect(403)
  })

  it('不允許的來源網域被拒絕', async () => {
    const v = await visitor()
    await v.agent.post('/api/auth/logout').set('x-csrf-token', v.csrf).set('origin', 'https://evil.example').expect(403)
  })

  it('正確密碼可登入，錯誤密碼顯示剩餘次數', async () => {
    const v = await visitor()
    const bad = await v.post('/api/auth/login', { username: 'lin.pj', password: 'wrong-password' }).expect(401)
    expect(bad.body.error.message).toContain('再錯 4 次')
    const ok = await v.login().expect(200)
    expect(ok.body.user).toMatchObject({ username: 'lin.pj', roles: ['admin'] })
  })

  it('連續錯 5 次鎖定 15 分鐘', async () => {
    const v = await visitor()
    for (let i = 0; i < 4; i++) await v.post('/api/auth/login', { username: 'wang.dm', password: 'nope' }).expect(401)
    await v.post('/api/auth/login', { username: 'wang.dm', password: 'nope' }).expect(423)
    // 鎖定期間連正確密碼也不行
    await v.login('teacher').expect(423)
  })

  it('不存在的帳號回應與密碼錯誤相同', async () => {
    const v = await visitor()
    const res = await v.post('/api/auth/login', { username: 'ghost', password: 'whatever' }).expect(401)
    expect(res.body.error.message).toBe('帳號或密碼錯誤')
  })

  it('未登入不能讀資料', async () => {
    const v = await visitor()
    await v.get('/api/bootstrap').expect(401)
  })

  it('首次登入必須先變更密碼', async () => {
    const v = await visitor()
    const res = await v.login('first').expect(200)
    expect(res.body.user.mustChangePassword).toBe(true)
    await v.get('/api/bootstrap').expect(403)
    const current = DEMO_ACCOUNTS[3].password
    await v.post('/api/auth/password', { current, next: 'short', confirm: 'short' }).expect(400)
    await v.post('/api/auth/password', { current, next: 'NewPass#2026x', confirm: 'NewPass#2026y' }).expect(400)
    const ok = await v
      .post('/api/auth/password', { current, next: 'NewPass#2026x', confirm: 'NewPass#2026x' })
      .expect(200)
    expect(ok.body.user.mustChangePassword).toBe(false)
    await v.get('/api/bootstrap').expect(200)
  })

  it('閒置鎖定後需輸入密碼解鎖', async () => {
    const v = await visitor()
    await v.login()
    await v.post('/api/auth/unlock', { password: 'wrong' }).expect(401)
    await v.post('/api/auth/unlock', { password: DEMO_ACCOUNTS[0].password }).expect(200)
  })

  it('忘記密碼不透露帳號是否存在', async () => {
    const v = await visitor()
    const a = await v.post('/api/auth/forgot', { username: 'lin.pj' }).expect(200)
    const b = await v.post('/api/auth/forgot', { username: 'nobody' }).expect(200)
    expect(a.body).toEqual(b.body)
  })

  it('登出後無法再讀資料', async () => {
    const v = await visitor()
    await v.login()
    await v.post('/api/auth/logout').expect(200)
    await v.get('/api/bootstrap').expect(401)
  })
})
