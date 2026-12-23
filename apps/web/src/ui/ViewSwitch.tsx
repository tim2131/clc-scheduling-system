// 名單的「清單／卡片」切換：教師、學生各自記住自己的選擇。平板、手機放不下表格，固定用卡片
import { useState } from 'react'
import { useMedia } from '../lib/useMedia'
import { Icon } from './Icon'

export type ListView = 'list' | 'card'
/** 一頁幾筆 */
export const PER: Record<ListView, number> = { list: 20, card: 9 }
const WIDE = '(min-width: 1100px)'

const read = (key: string): ListView => {
  try {
    return localStorage.getItem(key) === 'card' ? 'card' : 'list'
  } catch {
    return 'list'
  }
}

export function useListView(name: 'teachers' | 'students') {
  const key = 'view-' + name
  const [saved, setSaved] = useState(() => read(key))
  const wide = useMedia(WIDE)
  const set = (v: ListView) => {
    setSaved(v)
    try {
      localStorage.setItem(key, v)
    } catch {
      /* 無痕模式不能存，這次有效就好 */
    }
  }
  const view: ListView = wide ? saved : 'card'
  return { view, switcher: wide ? <ViewSwitch value={view} onPick={set} /> : null }
}

const VIEWS = [
  ['list', 'list', '清單'],
  ['card', 'cards', '卡片'],
] as const

function ViewSwitch({ value, onPick }: { value: ListView; onPick: (v: ListView) => void }) {
  return (
    <div className="vsw" role="group" aria-label="顯示方式">
      {VIEWS.map(([k, icon, label]) => (
        <button
          key={k}
          type="button"
          className={k === value ? 'on' : ''}
          aria-pressed={k === value}
          onClick={(e) => {
            if (k === value) return
            // 清單和卡片高度不同：切換後讓按鈕停在原本的位置，畫面不會跳走
            const el = e.currentTarget.parentElement!
            const y = el.getBoundingClientRect().top
            onPick(k)
            requestAnimationFrame(() => {
              const now = document.querySelector('.vsw')
              if (now) window.scrollBy({ top: now.getBoundingClientRect().top - y, behavior: 'instant' })
            })
          }}
        >
          <Icon n={icon} />
          {label}
        </button>
      ))}
    </div>
  )
}
