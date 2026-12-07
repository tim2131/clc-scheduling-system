import request from 'supertest'
import { DEMO_ACCOUNTS } from '@sched/shared'
import { createApp } from '../src/app'

export const app = createApp()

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
    login(i: 0 | 1 | 2 | 3 = 0) {
      const a = DEMO_ACCOUNTS[i]
      return send('post', '/api/auth/login', { username: a.username, password: a.password })
    },
  }
}
