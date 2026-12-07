// 站內通知清單（學生端、老師端共用）：管理者／老師的動作會出現在這裡
import { useEffect } from 'react'
import type { Notice } from '@sched/shared'
import { Icon } from './Icon'

const ICON: Record<string, Parameters<typeof Icon>[0]['n']> = {
  課程: 'calendar',
  分級: 'award',
  申請: 'swap',
  提醒: 'bell',
  分班: 'grad',
  課表: 'calendar',
}

export function NoticeList({ list, onSeen, max = 5 }: { list: Notice[]; onSeen?: () => void; max?: number }) {
  const unread = list.filter((n) => !n.read).length
  // 看過 2 秒後標為已讀（未讀的仍會先以醒目樣式顯示）
  useEffect(() => {
    if (!unread || !onSeen) return
    const t = setTimeout(onSeen, 2000)
    return () => clearTimeout(t)
  }, [unread, onSeen])
  return (
    <div className="panel" id="noticePanel">
      <h2>[通知] {unread > 0 && <span className="tab-badge">{unread} 則未讀</span>}</h2>
      {list.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>
          目前沒有通知。
        </p>
      ) : (
        <ul className="notice-list">
          {list.slice(0, max).map((n) => (
            <li key={n.id} className={n.read ? '' : 'unread'}>
              <span className="ni">
                <Icon n={ICON[n.kind] ?? 'bell'} c="#28737d" />
              </span>
              <div>
                <b>{n.title}</b>
                {n.body && <p>{n.body}</p>}
                <small className="muted">
                  {n.sender ? `${n.sender}・` : ''}
                  {n.createdAt}
                </small>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
