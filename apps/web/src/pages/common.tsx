// 各頁共用的小元件與格式化函式（對應原型的 typeChip、lvChip、page、opt…）
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { levelName, NO_LEVEL, slotLabel, STUDENT_TYPES, type Settings, type Student } from '@sched/shared'
import { useData } from '../state/data'
import { Icon } from '../ui/Icon'

export const typeLabel = (s: Pick<Student, 'type' | 'gap'>) =>
  s.type === 'ret' ? `回流生・空${s.gap}季` : STUDENT_TYPES[s.type].label

export function TypeChip({ s }: { s: Pick<Student, 'type' | 'gap'> }) {
  return (
    <span className="pill" style={{ background: STUDENT_TYPES[s.type].color, color: '#fff', fontSize: 12.5 }}>
      {typeLabel(s)}
    </span>
  )
}

export function LvChip({ l }: { l: string | null | undefined }) {
  if (l && l !== '—') return <span className={'lv lv' + l[0]}>{levelName(l)}</span>
  return (
    <span className="lv" style={{ background: '#f8eedc', color: '#7a4f08' }}>
      尚未判定
    </span>
  )
}

export const hasLevel = (l: string | null | undefined) => !!l && l !== '—'

/** 班別代碼（A1-2）不在「-」斷行 */
export function Codes({ children }: { children: string }) {
  return (
    <>
      {children.split(/([A-IT]\d-\d)/g).map((x, i) =>
        i % 2 ? (
          <span key={i} className="nw">
            {x}
          </span>
        ) : (
          x
        ),
      )}
    </>
  )
}

/** 搜尋框（左側放大鏡） */
export function SearchBox({
  id,
  value,
  onChange,
  placeholder,
}: {
  id: string
  value: string
  onChange: (v: string) => void
  placeholder: string
}) {
  return (
    <div className="sbox">
      <Icon n="search" />
      <input
        className="in"
        id={id}
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}

export function FieldError({ msg }: { msg?: string }) {
  if (!msg) return null
  return (
    <small className="ferr" role="alert" style={{ color: 'var(--red)', display: 'block', marginTop: 4 }}>
      {msg}
    </small>
  )
}

/** 下拉選單選項：字串或 [值, 標籤] */
export function Options({
  items,
  placeholder,
}: {
  items: readonly (string | readonly [string, string])[]
  placeholder?: string
}) {
  return (
    <>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {items.map((x) => {
        const [v, l] = typeof x === 'string' ? [x, x] : x
        return (
          <option key={v} value={v}>
            {l}
          </option>
        )
      })}
    </>
  )
}

/** 依系統設定排序學生（設定 › 排課規則） */
export function sortStudents(list: Student[], s: Pick<Settings, 'sort' | 'sortCustomCont'>) {
  const a = [...list]
  if (s.sort === 'enroll') a.sort((x, y) => x.enroll.localeCompare(y.enroll))
  else if (s.sort === 'id') a.sort((x, y) => x.id.localeCompare(y.id))
  else if (s.sort === 'name') a.sort((x, y) => x.zh.localeCompare(y.zh, 'zh-Hant-TW-u-co-stroke'))
  if (s.sortCustomCont && s.sort === 'custom')
    a.sort((x, y) => Number(x.type === 'new') - Number(y.type === 'new') || x.enroll.localeCompare(y.enroll))
  return a
}

/** 分頁（與原型同樣的頁碼列）；right 放在頁碼右邊。每頁筆數改變時，停在原本第一筆所在的那一頁 */
export function usePager<T>(list: T[], per: number, resetKey?: unknown, right?: ReactNode) {
  const [first, setFirst] = useState(0)
  useEffect(() => setFirst(0), [resetKey])
  const n = Math.max(1, Math.ceil(list.length / per))
  const cur = Math.min(Math.floor(first / per) + 1, n)
  const setP = (page: number) => setFirst((page - 1) * per)
  const items = list.slice((cur - 1) * per, cur * per)
  const start = Math.max(1, Math.min(cur - 2, n - 4))
  const pages = Array.from({ length: Math.min(n, 5) }, (_, i) => start + i)
  const bar = (
    <div className="pager">
      <span>
        顯示資料 {cur} of {n}，共{list.length}筆
      </span>
      <div className="pgr">
        <div className="pg" role="navigation" aria-label="分頁">
          <button type="button" className="pgb" disabled={cur <= 1} onClick={() => setP(cur - 1)}>
            前一頁
          </button>
          {pages.map((i) => (
            <button
              type="button"
              key={i}
              className={'pgb' + (i === cur ? ' on' : '')}
              aria-current={i === cur ? 'page' : undefined}
              onClick={() => setP(i)}
            >
              {i}
            </button>
          ))}
          <button type="button" className="pgb" disabled={cur >= n} onClick={() => setP(cur + 1)}>
            下一頁
          </button>
        </div>
        {right}
      </div>
    </div>
  )
  return { items, bar, page: cur, setPage: setP }
}

export function Panel({
  title,
  children,
  className,
  style,
}: {
  title?: ReactNode
  children: ReactNode
  className?: string
  style?: React.CSSProperties
}) {
  return (
    <div className={'panel' + (className ? ' ' + className : '')} style={style}>
      {title && <h2>{title}</h2>}
      {children}
    </div>
  )
}

/** 勾選框（原型的 .cb 樣式） */
export function Check({
  checked,
  onChange,
  children,
  disabled,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  children?: ReactNode
  disabled?: boolean
}) {
  return (
    <label className="cb">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />{' '}
      {children}
    </label>
  )
}

/* ---------- 學生詳細資訊浮窗（滑鼠移過或點「!」） ---------- */

function useUiScale() {
  const [k, setK] = useState(1)
  useLayoutEffect(() => {
    const t = document.createElement('div')
    t.style.cssText = 'position:fixed;left:100px;top:0;width:10px;height:10px'
    document.body.appendChild(t)
    setK(t.getBoundingClientRect().left / 100 || 1)
    t.remove()
  }, [])
  return k
}

export function StudentInfoPop() {
  const d = useData()
  const [sid, setSid] = useState<string | null>(null)
  const [pinned, setPinned] = useState<HTMLElement | null>(null)
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const anchor = useRef<HTMLElement | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const k = useUiScale()

  useEffect(() => {
    const target = (e: Event) => (e.target as HTMLElement | null)?.closest?.('[data-info]') as HTMLElement | null
    let pin: HTMLElement | null = null
    const show = (b: HTMLElement) => {
      anchor.current = b
      setSid(b.dataset.info ?? null)
    }
    const hide = () => {
      pin = null
      setPinned(null)
      setSid(null)
    }
    const over = (e: Event) => {
      const b = target(e)
      if (b && !pin) show(b)
    }
    const out = (e: MouseEvent) => {
      const b = target(e)
      if (b && !pin && !b.contains(e.relatedTarget as Node)) hide()
    }
    const click = (e: Event) => {
      const b = target(e)
      if (b) {
        e.preventDefault()
        e.stopPropagation()
        if (pin === b) return hide()
        pin = b
        setPinned(b)
        show(b)
        return
      }
      if (!(e.target as HTMLElement).closest?.('#ipop')) hide()
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && hide()
    const scroll = () => (pin ? show(pin) : hide())
    document.addEventListener('mouseover', over)
    document.addEventListener('mouseout', out)
    document.addEventListener('click', click, true)
    document.addEventListener('focusin', over)
    document.addEventListener('keydown', key)
    document.addEventListener('scroll', scroll, true)
    document.addEventListener('dragstart', hide, true)
    document.addEventListener(
      'pointerdown',
      (e) => (e.target as HTMLElement).closest?.('[data-s],[data-t],[data-r]') && !target(e) && hide(),
      true,
    )
    return () => {
      document.removeEventListener('mouseover', over)
      document.removeEventListener('mouseout', out)
      document.removeEventListener('click', click, true)
      document.removeEventListener('focusin', over)
      document.removeEventListener('keydown', key)
      document.removeEventListener('scroll', scroll, true)
      document.removeEventListener('dragstart', hide, true)
    }
  }, [])

  // 依按鈕位置決定浮窗放右邊、左邊或上下
  useLayoutEffect(() => {
    const b = anchor.current
    const p = box.current
    if (!sid || !b || !p) return
    const z = parseFloat(document.documentElement.style.zoom) || 1
    const r = b.getBoundingClientRect()
    const bx = r.left / k,
      by = r.top / k,
      bw = r.width / k,
      bh = r.height / k
    const vw = innerWidth / z,
      vh = innerHeight / z
    const pw = p.offsetWidth,
      ph = p.offsetHeight
    let x: number, y: number
    if (bx + bw + 10 + pw <= vw - 8) {
      x = bx + bw + 10
      y = Math.max(8, Math.min(vh - ph - 8, by - 10))
    } else if (bx - pw - 10 >= 8) {
      x = bx - pw - 10
      y = Math.max(8, Math.min(vh - ph - 8, by - 10))
    } else {
      x = Math.max(8, Math.min(vw - pw - 8, bx + bw / 2 - pw / 2))
      y = by + bh + 8 + ph <= vh - 8 || by < vh / 2 ? by + bh + 8 : by - ph - 8
    }
    setPos({ x, y })
  }, [sid, pinned, k])

  const s = sid ? d.sById(sid) : undefined
  if (!s) return null
  const c = d.studentCourses(s.id)
  const rows: [string, ReactNode][] = [
    ['中文姓名', s.zh],
    ['英文姓名', s.en],
    ['學號', s.id],
    ['國籍', s.nat],
    ['級數', hasLevel(s.level) ? levelName(s.level) : `待判定（系統建議 ${s.sug}級）`],
    ['編號時段', slotLabel(s.code, d.program)],
    [s.level === NO_LEVEL ? '團別' : '特殊身分', s.special],
    ['學生類型', typeLabel(s)],
    ['目前班別', c.map((x) => `${x.code} ${x.name}`).join('、') || '未編班'],
    ['報名時間', s.enroll],
    ['出席率', s.att + '%'],
  ]
  return (
    <div
      id="ipop"
      className={'ipop' + (pinned ? ' pinned' : '')}
      role="tooltip"
      ref={box}
      style={pos ? { left: pos.x, top: pos.y } : { visibility: 'hidden' }}
    >
      <div className="ip-h">
        {s.zh} <span>{s.en}</span>
        <TypeChip s={s} />
      </div>
      <dl>
        {rows.map(([a, b]) => (
          <div key={a} style={{ display: 'contents' }}>
            <dt>{a}</dt>
            <dd>{b}</dd>
          </div>
        ))}
      </dl>
      {s.forced && (
        <div className="ip-f">
          <Icon n="flag" /> 必排：{s.forced.slot}
          <br />
          <small>{s.forced.why}</small>
        </div>
      )}
      {s.notes.length > 0 && (
        <div className="ip-n">
          <b>備註</b>
          {s.notes.map((n, i) => (
            <p key={i}>
              <span className="chip amb">{n[0]}</span> {n[1]}
            </p>
          ))}
        </div>
      )}
    </div>
  )
}
