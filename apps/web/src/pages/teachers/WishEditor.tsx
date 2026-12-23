// 開課志願：第一到第五志願只選課程名稱、要依序填、不能重複；清單沒有的課程用「其他」，可以新增好幾筆
import { useRef } from 'react'
import { LEVELS, MAX_OTHER_WISHES, MAX_WISHES, SUBJECT_KINDS, WISH_NAMES } from '@sched/shared'
import { useData } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { toast } from '../../ui/store'
import { Check } from '../common'

export interface WishState {
  /** 已選的志願，依順位排；沒有空格 */
  wishes: string[]
  others: string[]
  /** 標記為「無回應」 */
  none: boolean
}
export const toWishState = (t?: { wishes: string[] | null; others: string[] }): WishState => ({
  wishes: t?.wishes ?? [],
  others: t?.others ?? [],
  none: !t?.wishes,
})
/** 存檔用：什麼都沒填就是無回應 */
export function fromWishState(v: WishState) {
  const others = v.others.map((o) => o.trim()).filter(Boolean)
  return v.none || (!v.wishes.length && !others.length) ? { wishes: null, others: [] } : { wishes: v.wishes, others }
}

/** 換掉第 i 志願：選到別的志願已有的課程就對調，清空中間的會自動往前遞補 */
export function changeWish(list: string[], i: number, v: string): { list: string[]; msg: string } {
  const out = [...list]
  const j = v ? list.indexOf(v) : -1
  let msg = ''
  if (j >= 0 && j !== i) {
    out[j] = list[i] ?? ''
    if (list[i]) msg = `${WISH_NAMES[i]}已和${WISH_NAMES[j]}對調`
  }
  out[i] = v
  const next = out.filter(Boolean)
  if (!msg && !v && i < list.length - 1) msg = '後面的志願已自動往前遞補'
  return { list: next, msg }
}

export function WishSelect({
  wishes,
  i,
  onChange,
  label,
}: {
  wishes: string[]
  i: number
  onChange: (wishes: string[]) => void
  label: string
}) {
  const d = useData()
  const locked = i > wishes.length
  const lang = d.subjectNames('lang')
  const elective = d.subjectNames('elective')
  // 以前選的課程已經停用：留在選單裡，才看得到原本填了什麼
  const off = wishes.filter((w) => !lang.includes(w) && !elective.includes(w))
  const group = (name: string, items: readonly string[]) => (
    <optgroup label={name}>
      {items.map((x) => {
        const j = wishes.indexOf(x)
        return (
          <option key={x} value={x}>
            {x}
            {j >= 0 && j !== i ? `（目前是${WISH_NAMES[j]}）` : ''}
          </option>
        )
      })}
    </optgroup>
  )
  return (
    <select
      className="in"
      aria-label={label}
      value={wishes[i] ?? ''}
      disabled={locked}
      title={locked ? `請先選${WISH_NAMES[i - 1]}` : undefined}
      onChange={(e) => {
        const r = changeWish(wishes, i, e.target.value)
        onChange(r.list)
        if (r.msg) toast(r.msg)
      }}
    >
      <option value="">{locked ? `請先選${WISH_NAMES[i - 1]}` : '（未填）'}</option>
      {group(SUBJECT_KINDS.lang, lang)}
      {group(SUBJECT_KINDS.elective, elective)}
      {off.length > 0 && group('已停用', off)}
    </select>
  )
}

export function WishEditor({
  value,
  onChange,
  self,
  disabled,
}: {
  value: WishState
  onChange: (v: WishState) => void
  /** 老師自己填（不顯示「無回應」） */
  self?: boolean
  disabled?: boolean
}) {
  const keep = useRef<WishState | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const set = (p: Partial<WishState>) => onChange({ ...value, none: false, ...p })
  const addOther = () => {
    const empty = value.others.findIndex((o) => !o.trim())
    if (empty >= 0) {
      box.current?.querySelectorAll('input')[empty]?.focus()
      return toast('請先填完這一筆「其他」志願')
    }
    set({ others: [...value.others, ''] })
    requestAnimationFrame(() => box.current?.querySelector<HTMLInputElement>('.oth:last-child input')?.focus())
  }
  return (
    <fieldset className="plain" disabled={disabled}>
      <p className="muted lvhint">從第一志願開始依序選課程。選到其他志願已有的課程，兩個志願會對調。</p>
      {Array.from({ length: MAX_WISHES }, (_, i) => (
        <div key={i} className="wrow">
          <span>{WISH_NAMES[i]}</span>
          <WishSelect wishes={value.wishes} i={i} label={WISH_NAMES[i]!} onChange={(wishes) => set({ wishes })} />
        </div>
      ))}
      <div ref={box}>
        {value.others.map((o, i) => (
          <div key={i} className="wrow oth">
            <span>其他</span>
            <input
              className="in"
              value={o}
              maxLength={20}
              placeholder="清單沒有的課程，例如：新聞華語"
              aria-label={`其他志願 ${i + 1}`}
              onChange={(e) => set({ others: value.others.map((x, j) => (j === i ? e.target.value : x)) })}
            />
            <button
              type="button"
              className="tbtn"
              aria-label="刪除這筆其他志願"
              title="刪除"
              onClick={() => set({ others: value.others.filter((_, j) => j !== i) })}
            >
              <Icon n="trash" />
            </button>
          </div>
        ))}
      </div>
      <div className="cbrow wfoot">
        <button
          type="button"
          className="btn xs"
          style={{ background: 'var(--teal)', color: '#fff' }}
          disabled={value.others.length >= MAX_OTHER_WISHES}
          onClick={addOther}
        >
          <Icon n="plus" /> 新增「其他」志願
        </button>
        {!self && (
          <Check
            checked={value.none}
            onChange={(on) => {
              if (on) {
                keep.current = value
                onChange({ wishes: [], others: [], none: true })
                if (value.wishes.length || value.others.length) toast('已標記為無回應並清空志願，取消勾選可復原')
              } else {
                onChange({ ...(keep.current ?? value), none: false })
                keep.current = null
              }
            }}
          >
            標記為「無回應」
          </Check>
        )}
      </div>
    </fieldset>
  )
}

/** 可授課級數 A～I，可複選 */
export function LevelPicker({
  value,
  onChange,
  disabled,
}: {
  value: string[]
  onChange: (v: string[]) => void
  disabled?: boolean
}) {
  return (
    <fieldset className="plain" disabled={disabled}>
      <p className="muted lvhint">勾選可以教的級數，可複選。</p>
      <div className="lvpick" role="group" aria-label="可授課級數">
        {LEVELS.map((l) => (
          <label key={l}>
            <input
              type="checkbox"
              checked={value.includes(l)}
              onChange={(e) =>
                onChange(LEVELS.filter((x) => (x === l ? e.target.checked : value.includes(x))) as string[])
              }
            />
            <span>{l}級</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
