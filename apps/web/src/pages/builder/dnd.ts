// 卡片拖曳：滑鼠移動 6px 開始、觸控長按 250ms 開始（避免和捲動衝突），放到同類型的區塊
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

export type DragKind = 't' | 'r' | 's'
interface Opts {
  /** cls：有好幾個班的畫布時，放到第幾個班 */
  onDrop: (kind: DragKind, id: string, cls?: number) => void
  onWrongZone: (zone: DragKind) => void
  /** 雙擊（或點兩下）卡片直接排入 */
  onQuickAdd: (kind: DragKind, id: string) => void
}

/** 清單上的卡片，以及畫布裡的學生（可以在班級之間拖） */
const cardOf = (t: EventTarget | null) =>
  (t as HTMLElement | null)?.closest?.<HTMLElement>('.bl [data-t],.bl [data-r],.bl [data-s],.plist [data-s]') ?? null
const kindOf = (el: HTMLElement): [DragKind, string] =>
  el.dataset.t ? ['t', el.dataset.t] : el.dataset.r ? ['r', el.dataset.r] : ['s', el.dataset.s!]

export function useCardDrag(root: RefObject<HTMLElement | null>, enabled: boolean, opts: Opts) {
  // 事件只註冊一次，處理函式一律用最新的：拖到一半或兩次點擊之間畫面更新了也不受影響
  const latest = useRef(opts)
  useLayoutEffect(() => {
    latest.current = opts
  })
  useEffect(() => {
    const el = root.current
    if (!el || !enabled) return
    let lastTap = { id: '', t: 0 }

    const onDown = (e: PointerEvent) => {
      const card = cardOf(e.target)
      if (!card || e.button !== 0) return
      if ((e.target as HTMLElement).closest('[data-info],[data-pick],button,input,select,a')) return
      const [kind, id] = kindOf(card)
      const sx = e.clientX,
        sy = e.clientY
      const touch = e.pointerType !== 'mouse'
      let started = false
      let ghost: HTMLElement | null = null
      let over: HTMLElement | null = null
      let timer: ReturnType<typeof setTimeout> | undefined
      const zones = () => [...el.querySelectorAll<HTMLElement>('[data-zone]')]

      const start = () => {
        started = true
        card.classList.add('drag')
        zones().forEach((z) => z.dataset.zone === kind && z.classList.add('hint'))
        const r = card.getBoundingClientRect()
        ghost = card.cloneNode(true) as HTMLElement
        ghost.classList.add('dghost')
        ghost.style.cssText = `position:fixed;left:0;top:0;width:${r.width}px;pointer-events:none;z-index:400;opacity:.92;transform:translate(${r.left}px,${r.top}px) rotate(2deg);box-shadow:0 12px 30px rgba(0,0,0,.25)`
        // 被縮放的頁面上，固定定位要除以 zoom 才會跟著指標
        const z = parseFloat(document.documentElement.style.zoom) || 1
        ghost.dataset.z = String(z)
        ghost.dataset.ox = String((sx - r.left) / z)
        ghost.dataset.oy = String((sy - r.top) / z)
        document.body.appendChild(ghost)
        if (navigator.vibrate && touch) navigator.vibrate(15)
      }
      const move = (m: PointerEvent) => {
        if (!started) {
          if (touch) {
            if (Math.hypot(m.clientX - sx, m.clientY - sy) > 10) cleanup()
            return
          }
          if (Math.hypot(m.clientX - sx, m.clientY - sy) < 6) return
          start()
        }
        m.preventDefault()
        if (ghost) {
          const z = Number(ghost.dataset.z)
          ghost.style.transform = `translate(${m.clientX / z - Number(ghost.dataset.ox)}px,${m.clientY / z - Number(ghost.dataset.oy)}px) rotate(2deg)`
        }
        const hit = document.elementFromPoint(m.clientX, m.clientY)?.closest<HTMLElement>('[data-zone]') ?? null
        if (hit !== over) {
          over?.classList.remove('over')
          over = hit && el.contains(hit) ? hit : null
          over?.classList.add('over')
        }
        // 拖到視窗邊緣自動捲動
        const edge = 60
        if (m.clientY < edge) window.scrollBy(0, -12)
        else if (m.clientY > innerHeight - edge) window.scrollBy(0, 12)
      }
      const cleanup = () => {
        clearTimeout(timer)
        document.removeEventListener('pointermove', move)
        document.removeEventListener('pointerup', up)
        document.removeEventListener('pointercancel', cleanup)
        card.classList.remove('drag')
        zones().forEach((z) => z.classList.remove('hint', 'over'))
        ghost?.remove()
      }
      const up = () => {
        const target = over
        const wasStarted = started
        cleanup()
        if (!wasStarted) {
          // 點兩下快速排入
          const now = Date.now()
          if (card.closest('.plist')) return
          if (lastTap.id === kind + id && now - lastTap.t < 350) {
            lastTap = { id: '', t: 0 }
            latest.current.onQuickAdd(kind, id)
          } else lastTap = { id: kind + id, t: now }
          return
        }
        if (!target) return
        const zk = target.dataset.zone as DragKind
        if (zk !== kind) latest.current.onWrongZone(zk)
        else latest.current.onDrop(kind, id, target.dataset.ci === undefined ? undefined : Number(target.dataset.ci))
      }
      // 開始拖曳後擋住觸控捲動（否則瀏覽器會取消指標事件）
      const noScroll = (t: TouchEvent) => started && t.cancelable && t.preventDefault()
      document.addEventListener('touchmove', noScroll, { passive: false })
      const done = () => document.removeEventListener('touchmove', noScroll)
      document.addEventListener('pointerup', done, { once: true })
      document.addEventListener('pointercancel', done, { once: true })
      if (touch) timer = setTimeout(start, 250)
      document.addEventListener('pointermove', move, { passive: false })
      document.addEventListener('pointerup', up)
      document.addEventListener('pointercancel', cleanup)
    }
    // 觸控長按拖曳時不要觸發瀏覽器的長按選單
    const ctx = (e: Event) => cardOf(e.target) && e.preventDefault()
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('contextmenu', ctx)
    return () => {
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('contextmenu', ctx)
    }
  }, [root, enabled])
}
