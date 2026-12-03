import type { CSSProperties } from 'react'
import { ICONS, type IconName } from '../lib/icons'

/** 與原型相同的 <span class="i"> 圖示；SVG 內容是打包時固定的常數 */
export function Icon({
  n,
  c,
  style,
  className,
}: {
  n: IconName
  c?: string
  style?: CSSProperties
  className?: string
}) {
  return (
    <span
      className={'i' + (className ? ' ' + className : '')}
      style={c ? { color: c, ...style } : style}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICONS[n] }}
    />
  )
}
