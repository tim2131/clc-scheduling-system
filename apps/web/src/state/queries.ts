// 兩份主要資料：教職員端（bootstrap，依季別）與學生端（home）
import { keepPreviousData } from '@tanstack/react-query'
import type { Bootstrap, StudentHome } from '@sched/shared'
import { api } from '../lib/api'

export const bootstrapQuery = (term: string) => ({
  queryKey: ['bootstrap', term],
  queryFn: () => api.get<Bootstrap>('/bootstrap' + (term ? '?term=' + encodeURIComponent(term) : '')),
  staleTime: 60e3,
  // 切換季別時先留著原本的畫面，新資料到了再換，不會閃一下空白
  placeholderData: keepPreviousData,
})
export const homeQuery = { queryKey: ['my'], queryFn: () => api.get<StudentHome>('/my'), staleTime: 30e3 }
