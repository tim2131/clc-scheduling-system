import { useLayoutEffect, useRef, type ReactNode } from 'react'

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
  }, [value])
  return (
    <div className="tabs" role="tablist" aria-label={label} ref={box}>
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
