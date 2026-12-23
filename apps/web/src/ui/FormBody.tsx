// 表格只顯示資料；要改就按「操作」開視窗，按儲存才生效。所有編輯視窗共用這個外框
import { useState, type ReactNode } from 'react'
import { Icon } from './Icon'
import type { IconName } from '../lib/icons'
import { closeModal } from './store'

/** 回傳 false 表示還不能存（例如有欄位沒填），視窗留著 */
type Save = () => boolean | void | Promise<boolean | void>

export function FormBody({
  children,
  onSave,
  saveText = '儲存',
  saveIcon = 'save',
  next,
  disabled,
}: {
  children: ReactNode
  onSave: Save
  saveText?: ReactNode
  saveIcon?: IconName
  /** 存完接著做下一筆 */
  next?: { text: ReactNode; go: () => void }
  disabled?: boolean
}) {
  const [busy, setBusy] = useState(false)
  const save = async (then?: () => void) => {
    setBusy(true)
    const ok = await onSave()
    setBusy(false)
    if (ok === false) return
    if (then) then()
    else closeModal()
  }
  const off = busy || disabled
  return (
    <>
      <div className="mb">{children}</div>
      <div className="mf">
        {next && (
          <button type="button" className="btn big pri" disabled={off} onClick={() => save(next.go)}>
            <Icon n="arrow" /> {next.text}
          </button>
        )}
        <button type="button" className={'btn big ' + (next ? 'ol2' : 'pri')} disabled={off} onClick={() => save()}>
          <Icon n={saveIcon} /> {saveText}
        </button>
        <button type="button" className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回取消
        </button>
      </div>
    </>
  )
}

/** 單選按鈕列：選項一次看完，不用打開下拉選單 */
export function Picks({
  label,
  value,
  onChange,
  items,
  wide,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  /** [值, 文字, 角落的小標籤] */
  items: readonly (readonly [string, string, string?])[]
  /** 選項文字比較長：一格寬一點 */
  wide?: boolean
}) {
  return (
    <div className={'lvpick pick1' + (wide ? ' wide' : '')} role="radiogroup" aria-label={label}>
      {items.map(([v, text, tag]) => (
        <label key={v}>
          <input type="radio" name={label} value={v} checked={value === v} onChange={() => onChange(v)} />
          <span>{text}</span>
          {tag && <em>{tag}</em>}
        </label>
      ))}
    </div>
  )
}
