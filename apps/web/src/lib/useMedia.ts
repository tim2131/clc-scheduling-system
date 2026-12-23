import { useSyncExternalStore } from 'react'

/** 符合媒體查詢時為 true；旋轉、調整視窗大小會自動更新 */
export function useMedia(query: string) {
  return useSyncExternalStore(
    (f) => {
      const m = window.matchMedia(query)
      m.addEventListener('change', f)
      return () => m.removeEventListener('change', f)
    },
    () => window.matchMedia(query).matches,
  )
}
/** 手機寬度：排課改用點選操作，不用拖曳 */
export const PHONE = '(max-width: 760px)'
export const isPhone = () => window.matchMedia(PHONE).matches
export const usePhone = () => useMedia(PHONE)
