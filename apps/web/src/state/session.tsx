// 登入狀態：進站先取 /api/session（同時建立訪客沙盒），再依角色決定可進入的頁面
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import type { DEMO_ACCOUNTS, Me } from '@sched/shared'
import { api, onApiError, setCsrf } from '../lib/api'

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
          qc.removeQueries({ queryKey: ['bootstrap'] })
          if (e.code === 'NO_SANDBOX') qc.invalidateQueries({ queryKey: ['session'] })
        }
      }),
    [qc],
  )
  return q
}

export function useSetUser() {
  const qc = useQueryClient()
  return (user: Me | null) => {
    qc.setQueryData<Session>(['session'], (s) => (s ? { ...s, user } : s))
    if (!user) qc.removeQueries({ queryKey: ['bootstrap'] })
  }
}

export const useMe = () => useQueryClient().getQueryData<Session>(['session'])?.user ?? null
