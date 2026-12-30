import { useNavigate } from 'react-router-dom'
import { useEnter, useLogout } from '../../state/session'
import { Icon } from '../../ui/Icon'
import { toast } from '../../ui/store'
import { homeOf } from '../../state/roles'
import { lastLoginPassword } from '../LoginPage'
import { PasswordForm } from './AccountModals'

/** 首次登入、密碼重設後：在登入頁位置顯示，改完密碼才能進系統 */
export function ForcePassword() {
  const logout = useLogout()
  const enter = useEnter()
  const nav = useNavigate()
  return (
    <div className="modal sm" style={{ animation: 'none' }}>
      <header>請先變更密碼</header>
      <PasswordForm
        force
        current={lastLoginPassword() || undefined}
        onDone={async (u) => {
          await enter(u)
          nav(homeOf(u), { replace: true })
          toast('密碼已變更，歡迎使用')
        }}
      />
      <div style={{ padding: '0 24px 18px', textAlign: 'center' }}>
        <button
          className="btn sm grey"
          onClick={async () => {
            await logout()
            toast('已登出，下次登入仍要先變更密碼')
          }}
        >
          <Icon n="logout" /> 改用其他帳號登入
        </button>
      </div>
    </div>
  )
}
