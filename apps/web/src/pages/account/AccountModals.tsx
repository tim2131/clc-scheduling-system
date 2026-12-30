import { useState } from 'react'
import { changePasswordSchema, PASSWORD_RULE, profileSchema, ROLES, type Me } from '@sched/shared'
import { api } from '../../lib/api'
import { setLang, useLang } from '../../i18n'
import { Icon } from '../../ui/Icon'
import { useDemoPasswordChanged } from '../../state/session'
import { closeModal, openModal, toast } from '../../ui/store'
import { FieldError } from '../common'

function ProfileForm({ me, setUser }: { me: Me; setUser?: (u: Me) => void }) {
  const lang = useLang()
  const [l, setL] = useState(lang)
  const [name, setName] = useState(me.name)
  const [err, setErr] = useState('')
  const isStudent = me.roles.includes('student')
  // 學生姓名是學籍資料，只能由學校修改
  const canRename = !isStudent && !!setUser
  const save = async () => {
    if (canRename && name.trim() !== me.name) {
      const v = profileSchema.safeParse({ name })
      if (!v.success) return setErr(v.error.issues[0]!.message)
      try {
        const r = await api.patch<{ user: Me }>('/auth/profile', v.data)
        setUser(r.user)
      } catch (e) {
        return setErr(e instanceof Error ? e.message : '儲存失敗')
      }
    }
    closeModal()
    if (l !== lang) await setLang(l)
    toast('已儲存個人設定')
  }
  return (
    <>
      <div className="mb">
        <div className="mside">
          <div className="pc">
            <Icon n="avatar" c="#2f3e46" />
            <p>姓名：{me.name}</p>
            <p>身分：{me.roles.map((r) => ROLES[r]).join('、')}</p>
            <p>帳號：{me.username}</p>
          </div>
          <div>
            <div className="grid2">
              <div className="fld">
                <label htmlFor="pfName">顯示名稱</label>
                <input
                  className={'in' + (err ? ' bad' : '')}
                  id="pfName"
                  value={name}
                  maxLength={16}
                  readOnly={!canRename}
                  onChange={(e) => {
                    setName(e.target.value)
                    setErr('')
                  }}
                />
                <FieldError msg={err} />
              </div>
              <div className="fld">
                <label htmlFor="pfLang">介面語言</label>
                <select className="in" id="pfLang" value={l} onChange={(e) => setL(e.target.value as 'zh' | 'en')}>
                  <option value="zh">中文</option>
                  <option value="en">English</option>
                </select>
              </div>
            </div>
            <div className="note blue" style={{ marginTop: 16 }}>
              <Icon n="info" />
              <div>
                {isStudent
                  ? '依個資規範，本系統不儲存學生的護照、居留證與聯絡方式。'
                  : '依個資規範，本系統不儲存教師 Email 與電話。'}
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="mf">
        <button className="btn big ok" onClick={save}>
          <Icon n="save" /> 儲存
        </button>
        <button className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回取消
        </button>
      </div>
    </>
  )
}
export const openProfileModal = (me: Me, setUser?: (u: Me) => void) =>
  openModal({ title: '個人設定', raw: true, body: <ProfileForm me={me} setUser={setUser} /> })

/** 變更密碼（真的寫入資料庫；成功後其他裝置的登入會失效） */
export function PasswordForm({
  onDone,
  current: presetCurrent,
  force,
}: {
  onDone: (user: Me) => void
  current?: string
  force?: boolean
}) {
  const [v, setV] = useState({ current: presetCurrent ?? '', next: '', confirm: '' })
  const [err, setErr] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const changed = useDemoPasswordChanged()
  const submit = async () => {
    const r = changePasswordSchema.safeParse(v)
    if (!r.success) {
      const e: Record<string, string> = {}
      for (const i of r.error.issues) e[String(i.path[0])] ??= i.message
      setErr(e)
      return
    }
    setBusy(true)
    try {
      const res = await api.post<{ user: Me }>('/auth/password', v)
      changed(res.user.username)
      onDone(res.user)
    } catch (e) {
      const ae = e as { details?: Record<string, string>; message: string }
      setErr(ae.details ?? { current: ae.message })
    } finally {
      setBusy(false)
    }
  }
  const field = (k: keyof typeof v, label: string, ph?: string) => (
    <div className="fld">
      <label htmlFor={'pw-' + k}>{label}</label>
      <input
        className={'in' + (err[k] ? ' bad' : '')}
        id={'pw-' + k}
        type="password"
        autoComplete={k === 'current' ? 'current-password' : 'new-password'}
        placeholder={ph}
        value={v[k]}
        aria-invalid={!!err[k]}
        onChange={(e) => {
          setV({ ...v, [k]: e.target.value })
          setErr({ ...err, [k]: '' })
        }}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
      />
      <FieldError msg={err[k]} />
    </div>
  )
  return (
    <>
      <div className="mb">
        {force && (
          <div className="note" style={{ marginBottom: 14 }}>
            <Icon n="lock" c="#b7770f" />
            <div>首次登入或密碼重設後，要先改成自己的新密碼，才能使用系統。</div>
          </div>
        )}
        <div className="grid2 one">
          {!presetCurrent && field('current', '目前密碼')}
          {field('next', '新密碼', '至少 12 碼，含英數與符號')}
          {field('confirm', '確認新密碼')}
        </div>
        <p className="small muted">
          密碼規則：{PASSWORD_RULE.hint}。密碼以 bcrypt 雜湊儲存；連續錯誤 5 次鎖定 15 分鐘。
        </p>
      </div>
      <div className="mf">
        <button className={'btn big ' + (force ? 'pri' : 'ok')} onClick={submit} disabled={busy}>
          <Icon n="save" /> {force ? '變更密碼並繼續' : '確認變更'}
        </button>
        {!force && (
          <button className="btn big grey" onClick={closeModal}>
            <Icon n="undo" /> 返回取消
          </button>
        )}
      </div>
    </>
  )
}

export const openPasswordModal = (setUser: (u: Me) => void) =>
  openModal({
    title: '變更密碼',
    cls: 'sm',
    raw: true,
    body: (
      <PasswordForm
        onDone={(u) => {
          closeModal()
          setUser(u)
          toast('密碼已更新')
        }}
      />
    ),
  })
