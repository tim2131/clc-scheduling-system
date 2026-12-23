// 目前檢視的季別：頁首下方的類別／季別切換列改這裡，各頁跟著換資料。空字串＝本季
import { useSyncExternalStore } from 'react'

let term = ''
const subs = new Set<() => void>()
export const setViewTerm = (t: string) => {
  if (t === term) return
  term = t
  subs.forEach((f) => f())
}
export const getViewTerm = () => term
export const useViewTerm = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f)
      return () => subs.delete(f)
    },
    () => term,
  )
