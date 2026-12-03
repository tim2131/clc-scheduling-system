import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../../lib/api'
import { useData } from '../../state/data'
import { useSetUser } from '../../state/session'
import { Icon } from '../../ui/Icon'
import { toast } from '../../ui/store'

/** 閒置自動鎖定：一段時間沒操作就蓋上鎖定畫面，需輸入密碼解鎖 */
export function IdleLock({ minutes }: { minutes: number }) {
  const [locked, setLocked] = useState(false)
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const d = useData()
  const setUser = useSetUser()
  const nav = useNavigate()

  // 系統設定的「預覽閒置鎖定畫面」
  useEffect(() => {
    const f = () => setLocked(true)
    window.addEventListener('sched:lock', f)
    return () => window.removeEventListener('sched:lock', f)
  }, [])

  useEffect(() => {
    if (locked) return
    const reset = () => {
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setLocked(true), minutes * 60e3)
    }
    const evs = ['mousemove', 'keydown', 'pointerdown', 'scroll', 'touchstart'] as const
    evs.forEach((e) => window.addEventListener(e, reset, { passive: true }))
    reset()
    return () => {
      clearTimeout(timer.current)
      evs.forEach((e) => window.removeEventListener(e, reset))
    }
  }, [locked, minutes])

  if (!locked) return null
  const unlock = async () => {
    try {
      await api.post('/auth/unlock', { password: pw })
      setLocked(false)
      setPw('')
      setErr('')
      toast('已解鎖')
    } catch (e) {
      setErr(e instanceof Error ? e.message : '解鎖失敗')
    }
  }
  return (
    <div className="mask" id="lockM" style={{ zIndex: 300 }}>
      <div className="modal sm" role="dialog" aria-modal="true" aria-labelledby="lkTitle">
        <header id="lkTitle">
          <Icon n="lock" /> 已閒置 {minutes} 分鐘，系統已鎖定
        </header>
        <div className="mb">
          <p>請重新輸入密碼解鎖（{d.me.name} 老師）。</p>
          <input
            className={'in' + (err ? ' bad' : '')}
            type="password"
            id="lkP"
            autoFocus
            autoComplete="current-password"
            value={pw}
            aria-label="密碼"
            onChange={(e) => setPw(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && unlock()}
          />
          {err && (
            <p className="small" style={{ color: 'var(--red)', margin: '8px 0 0' }} role="alert">
              {err}
            </p>
          )}
        </div>
        <div className="mf">
          <button className="btn big pri" id="lkGo" onClick={unlock}>
            解鎖
          </button>
          <button
            className="btn big grey"
            id="lkOut"
            onClick={async () => {
              await api.post('/auth/logout').catch(() => null)
              setUser(null)
              nav('/login')
            }}
          >
            <Icon n="logout" /> 登出
          </button>
        </div>
      </div>
    </div>
  )
}
