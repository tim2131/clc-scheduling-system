import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'

/** 還有頁籤在畫面外的那一側淡出，看得出來可以滑 */
function fade(el: HTMLElement | null) {
  if (!el) return
  const left = el.scrollLeft > 4
  const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4
  el.dataset.more = left && right ? 'both' : left ? 'left' : right ? 'right' : ''
}

/** 頁籤：網址會跟著變時用 onPick 導頁 */
export function Tabs<K extends string>({
  items,
  value,
  onPick,
  label,
}: {
  items: readonly (readonly [K, ReactNode])[]
  value: K
  onPick: (k: K) => void
  label?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  // 手機的頁籤可以左右滑：把目前這一個捲到看得到的地方
  useLayoutEffect(() => {
    const el = box.current
    const on = el?.querySelector<HTMLElement>('.on')
    if (el && on) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2
    fade(el)
  }, [value])
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => fade(el))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <div className="tabs" role="tablist" aria-label={label} ref={box} onScroll={(e) => fade(e.currentTarget)}>
      {items.map(([k, l]) => (
        <button
          key={k}
          type="button"
          role="tab"
          aria-selected={k === value}
          className={k === value ? 'on' : ''}
          onClick={() => onPick(k)}
        >
          {l}
        </button>
      ))}
    </div>
  )
}
