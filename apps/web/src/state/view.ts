// 跨頁共用的檢視狀態（目前檢視的學期），對應原型的 S.term
import { useSyncExternalStore } from 'react'
import { TERM } from '@sched/shared'

let term: string = TERM
const subs = new Set<() => void>()
export const setViewTerm = (t: string) => {
  term = t
  subs.forEach((f) => f())
}
export const useViewTerm = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f)
      return () => subs.delete(f)
    },
    () => term,
  )
export const termShort = (t: string) => (t === TERM ? t.split('（')[0]! : t + '（預排）')
