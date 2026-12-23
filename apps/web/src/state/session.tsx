// 登入狀態：進站先取 /api/session（同時建立訪客沙盒），再依角色決定可進入的頁面
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import type { Bootstrap, DEMO_ACCOUNTS, Me } from '@sched/shared'
import { api, onApiError, setCsrf } from '../lib/api'
import { loadPage } from '../pages/loaders'
import { clearData } from './data'
import { bootstrapQuery, homeQuery } from './queries'
import { homeOf } from './roles'
import { setViewTerm } from './view'

export interface Session {
  user: Me | null
  csrf: string
  sandbox: { expiresAt: string; created: boolean }
  demoAccounts: typeof DEMO_ACCOUNTS
}

export function useSession() {
  const qc = useQueryClient()
  const q = useQuery({
    queryKey: ['session'],
    queryFn: async () => {
      const s = await api.get<Session>('/session')
      setCsrf(s.csrf)
      return s
    },
    staleTime: Infinity,
    retry: 1,
  })
  // 任何 API 回 401（逾時、沙盒過期）就回到登入畫面
  useEffect(
    () =>
      onApiError((e) => {
        if (
          e.status === 401 &&
          (e.code === 'UNAUTHORIZED' || e.code === 'NO_SANDBOX') &&
          qc.getQueryData<Session>(['session'])?.user
        ) {
          qc.setQueryData<Session>(['session'], (s) => (s ? { ...s, user: null } : s))
          clearUserData(qc)
          if (e.code === 'NO_SANDBOX') qc.invalidateQueries({ queryKey: ['session'] })
        }
      }),
    [qc],
  )
  return q
}

/** 更新目前使用者：換人或登出時清掉前一個人的資料；同一個人（例如改名）只更新顯示 */
export function useSetUser() {
  const qc = useQueryClient()
  return (user: Me | null) => {
    const old = qc.getQueryData<Session>(['session'])?.user
    if (!user) clearUserData(qc)
    else if (old?.username === user.username)
      qc.setQueriesData<Bootstrap>({ queryKey: ['bootstrap'] }, (d) => d && { ...d, me: user })
    qc.setQueryData<Session>(['session'], (s) => (s ? { ...s, user } : s))
  }
}
const clearUserData = (qc: QueryClient) => {
  for (const k of ['bootstrap', 'accounts', 'logs', 'my']) qc.removeQueries({ queryKey: [k] })
  clearData()
}

/** 進系統：資料和首頁都載好，再一次換掉整個畫面，不會先閃過載入中 */
export function useEnter() {
  const qc = useQueryClient()
  const setUser = useSetUser()
  return async (user: Me) => {
    const q = user.roles.includes('student') ? homeQuery : bootstrapQuery('')
    const [data] = await Promise.all([
      (q.queryFn as () => Promise<unknown>)().catch(() => null),
      loadPage(user.roles.includes('student') ? '/my' : homeOf(user)),
    ])
    clearUserData(qc)
    setViewTerm('')
    if (data) qc.setQueryData(q.queryKey, data)
    setUser(user)
  }
}

/** 登入，或切換示範帳號 */
export function useSignIn() {
  const setUser = useSetUser()
  const enter = useEnter()
  return async (username: string, password: string) => {
    const { user } = await api.post<{ user: Me }>('/auth/login', { username, password })
    if (user.mustChangePassword) {
      setUser(null)
      setUser(user)
    } else await enter(user)
    return user
  }
}

export const useMe = () => useQueryClient().getQueryData<Session>(['session'])?.user ?? null
