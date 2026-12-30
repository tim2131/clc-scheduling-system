// 全域的提示、彈窗、抽屜：用指令式呼叫（toast('…')、await confirm(…)），寫法接近原型
import { useSyncExternalStore, type ReactNode } from 'react'

export interface ModalSpec {
  title: ReactNode
  body: ReactNode
  foot?: ReactNode
  cls?: string
  onClose?: () => void
  /** body 自己輸出 .mb 與 .mf（表單需要狀態時使用） */
  raw?: boolean
}
interface UiState {
  toast: { id: number; msg: string; warn: boolean } | null
  snack: { id: number; msg: ReactNode; undo?: () => void } | null
  modal: (ModalSpec & { id: number }) | null
  drawer: { id: number; title: ReactNode; body: ReactNode } | null
}

let state: UiState = { toast: null, snack: null, modal: null, drawer: null }
const subs = new Set<() => void>()
const set = (p: Partial<UiState>) => {
  state = { ...state, ...p }
  subs.forEach((f) => f())
}
let seq = 0
export const useUi = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f)
      return () => subs.delete(f)
    },
    () => state,
  )

let tt: ReturnType<typeof setTimeout>
/** 要使用者補資料的提示用驚嘆號，其他是完成的打勾 */
const ASK = /^(請|至少|還有|沒有|「|無法|檔案|欄位|一次最多|找不到)|不能|已經有了|重疊|重複/
export function toast(msg: string) {
  clearTimeout(tt)
  const id = ++seq
  set({ toast: { id, msg, warn: ASK.test(msg) } })
  tt = setTimeout(() => state.toast?.id === id && set({ toast: null }), 2800)
}

let st: ReturnType<typeof setTimeout>
/** 行事曆底部的操作提示，可附「復原」 */
export function snack(msg: ReactNode, undo?: () => void) {
  clearTimeout(st)
  const id = ++seq
  set({ snack: { id, msg, undo } })
  st = setTimeout(() => state.snack?.id === id && set({ snack: null }), 8000)
}
export const closeSnack = () => set({ snack: null })

export function openModal(spec: ModalSpec) {
  const id = ++seq
  set({ modal: { ...spec, id } })
  return () => {
    if (state.modal?.id === id) closeModal()
  }
}
export function closeModal() {
  const m = state.modal
  set({ modal: null })
  m?.onClose?.()
}
export const modalOpen = () => !!state.modal

export function openDrawer(title: ReactNode, body: ReactNode) {
  set({ drawer: { id: ++seq, title, body } })
}
export const closeDrawer = () => set({ drawer: null })

export interface ConfirmOpts {
  title: string
  msg: ReactNode
  okText: string
  kind?: 'warn' | 'danger'
  /** 只有一個「我知道了」按鈕 */
  alert?: boolean
}
let confirmImpl: (o: ConfirmOpts) => Promise<boolean> = async () => false
export const registerConfirm = (fn: typeof confirmImpl) => {
  confirmImpl = fn
}
/** 確認框；按確定回傳 true */
export const confirmBox = (o: ConfirmOpts) => confirmImpl(o)
export const alertBox = (title: string, msg: ReactNode, okText = '我知道了') =>
  confirmImpl({ title, msg, okText, alert: true })
