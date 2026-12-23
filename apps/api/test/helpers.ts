import request from 'supertest'
import { DEMO_ACCOUNTS, type Bootstrap } from '@sched/shared'
import { createApp } from '../src/app'

export const app = createApp()

const WHO = { admin: 0, teacher: 1, placer: 2, first: 3, student: 4 } as const

/** 模擬一位訪客（自己的 cookie 與 CSRF token） */
export async function visitor() {
  const agent = request.agent(app)
  const res = await agent.get('/api/session').expect(200)
  const csrf: string = res.body.csrf
  const send = (method: 'post' | 'patch' | 'put' | 'delete', url: string, body?: object) =>
    agent[method](url)
      .set('x-csrf-token', csrf)
      .set('origin', 'http://localhost:5173')
      .send(body ?? {})
  return {
    agent,
    csrf,
    get: (url: string) => agent.get(url),
    post: (url: string, body?: object) => send('post', url, body),
    patch: (url: string, body?: object) => send('patch', url, body),
    put: (url: string, body?: object) => send('put', url, body),
    del: (url: string, body?: object) => send('delete', url, body),
    /** 用示範帳號登入：管理者、老師、分班老師、首次登入、學生 */
    login(who: keyof typeof WHO = 'admin') {
      const a = DEMO_ACCOUNTS[WHO[who]]
      return send('post', '/api/auth/login', { username: a.username, password: a.password })
    },
  }
}

/** 建立新的訪客並登入 */
export async function as(who: keyof typeof WHO) {
  const v = await visitor()
  await v.login(who).expect(200)
  return {
    ...v,
    /** 同一位訪客（同一個沙盒）換成另一個身分 */
    async switchTo(next: keyof typeof WHO) {
      await v.post('/api/auth/logout').expect(200)
      await v.login(next).expect(200)
    },
    boot: async (term?: string): Promise<Bootstrap> =>
      (await v.get('/api/bootstrap' + (term ? `?term=${encodeURIComponent(term)}` : '')).expect(200)).body,
  }
}
