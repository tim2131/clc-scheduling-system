// 行事曆拖曳：上下拖換時段（自動對齊）、拖下緣改時數；一週上好幾天的課每天一起改。滑鼠和觸控都可用
import { useEffect, type RefObject } from 'react'
import { daysName, hs, moveConflicts, slotOf, slotsOf, type Course } from '@sched/shared'
import { tr } from '../../i18n'
import type { Data } from '../../state/data'
import { GC, zoomOf } from './calendarUtil'

export type MoveTarget = Pick<Course, 'days' | 'start' | 'dur'> & {
  /** 換時間時一起換教室（原教室那個時段有人用） */
  room?: string
}

export function useCalendarDrag(
  ref: RefObject<HTMLDivElement | null>,
  o: {
    enabled: boolean
    d: Data
    onOpen: (c: Course, el: HTMLElement) => void
    onMove: (c: Course, t: MoveTarget, label: string) => void
    onStart: () => void
  },
) {
  useEffect(() => {
    const root = ref.current
    if (!root || !o.enabled) return
    const { d } = o
    const slots = slotsOf(d.program)
    const colAt = (x: number) =>
      [...root.querySelectorAll<HTMLElement>('.gcol')].find((c) => {
        const r = c.getBoundingClientRect()
        return x >= r.left && x <= r.right
      })
    const yToH = (col: HTMLElement, y: number) => GC.H0 + (y - col.getBoundingClientRect().top) / zoomOf() / GC.RH
    const mid = (s: readonly [number, number]) => (s[0] + s[1]) / 2
    const snap = (h: number) => slots.reduce((a, s) => (Math.abs(h - mid(s)) < Math.abs(h - mid(a)) ? s : a))[0]

    const onDown = (e: PointerEvent) => {
      const el = e.target as HTMLElement
      const ev = el.closest<HTMLElement>('.gev')
      const c = ev && d.cById(ev.dataset.c!)
      if (!ev || !c || e.button !== 0) return
      const resize = el.classList.contains('rz')
      // 觸控：手指滑動要留給頁面捲動，長按 0.35 秒（或按住下緣）才開始拖
      const touch = e.pointerType === 'touch' && !resize
      let armed = !touch
      const home = ev.parentElement as HTMLElement
      const [sx, sy] = [e.clientX, e.clientY]
      const grab = yToH(home, sy) - c.start
      const g2 = ev.querySelector('.g2')
      const [oldText, oldHeight] = [g2?.textContent ?? '', ev.style.height]
      let moved = false
      let ghost: HTMLElement | null = null
      let t: MoveTarget | null = null

      const begin = () => {
        moved = true
        o.onStart()
        ev.classList.add('dragging')
        document.body.classList.add('gdragging')
        ghost = ev.cloneNode(true) as HTMLElement
        ghost.classList.add('gghost')
        ghost.classList.remove('dragging')
      }
      const hold = touch
        ? setTimeout(() => {
            armed = true
            navigator.vibrate?.(15)
            begin()
          }, 350)
        : undefined
      const noScroll = (x: TouchEvent) => armed && x.preventDefault()
      const off = () => {
        clearTimeout(hold)
        document.removeEventListener('pointermove', mv)
        document.removeEventListener('pointerup', up)
        document.removeEventListener('pointercancel', up)
        document.removeEventListener('touchmove', noScroll)
        document.body.classList.remove('gdragging')
        ev.classList.remove('dragging')
        ghost?.remove()
      }
      const mv = (m: PointerEvent) => {
        if (!moved) {
          const far = Math.hypot(m.clientX - sx, m.clientY - sy)
          if (!armed) return far > 8 ? off() : undefined
          if (far < 6) return
          begin()
        }
        if (resize) {
          const dur = Math.max(1, Math.min(4, 18 - c.start, Math.round(yToH(home, m.clientY) - c.start)))
          ev.style.height = dur * GC.RH - 3 + 'px'
          if (g2) g2.textContent = `${hs(c.start)}–${hs(c.start + dur)}`
          t = { days: c.days, start: c.start, dur }
          return
        }
        const col = c.days.length > 1 ? home : colAt(m.clientX)
        if (!col || col.classList.contains('off') || !ghost) return
        const start = snap(yToH(col, m.clientY) - grab + c.dur / 2)
        const days = c.days.length > 1 ? c.days : [Number(col.dataset.d)]
        if (ghost.parentElement !== col) col.appendChild(ghost)
        Object.assign(ghost.style, {
          top: (start - GC.H0) * GC.RH + 1 + 'px',
          left: '2px',
          width: 'calc(100% - 4px)',
        })
        t = { days, start, dur: c.dur }
        const bad = moveConflicts(c, t, d.courses, d.terms).length > 0
        ghost.classList.toggle('bad', bad)
        const b = ghost.querySelector('.g1 b')
        if (b) b.textContent = c.type === '選修' ? tr('選修') : c.level + slotOf(start)
        const label = ghost.querySelector('.g2')
        if (label) label.textContent = tr(`${daysName(days)} ${hs(start)}–${hs(start + c.dur)}${bad ? '・會衝堂' : ''}`)
      }
      const up = (u: PointerEvent) => {
        off()
        // 拖曳中改過的樣式先還原，再交給 React 依新資料重畫
        ev.style.height = oldHeight
        if (g2) g2.textContent = oldText
        if (u.type === 'pointercancel') return
        if (!moved) return o.onOpen(c, ev)
        if (!t || (t.days.join() === c.days.join() && t.start === c.start && t.dur === c.dur)) return
        o.onMove(c, t, resize ? `調整時數為 ${t.dur} 小時` : `移到 ${daysName(t.days)} ${hs(t.start)}`)
      }
      document.addEventListener('pointermove', mv)
      document.addEventListener('pointerup', up)
      document.addEventListener('pointercancel', up)
      if (e.pointerType === 'touch') document.addEventListener('touchmove', noScroll, { passive: false })
      else e.preventDefault()
    }
    root.addEventListener('pointerdown', onDown)
    return () => root.removeEventListener('pointerdown', onDown)
  })

  // 鍵盤 Enter／空白鍵開預覽卡；不能拖曳時點一下也開
  useEffect(() => {
    const root = ref.current
    if (!root) return
    const open = (t: EventTarget | null) => {
      const ev = (t as HTMLElement).closest<HTMLElement>('.gev')
      const c = ev && o.d.cById(ev.dataset.c!)
      if (ev && c) o.onOpen(c, ev)
      return !!c
    }
    const key = (e: KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && open(e.target) && e.preventDefault()
    const click = (e: MouseEvent) => !o.enabled && open(e.target)
    root.addEventListener('keydown', key)
    root.addEventListener('click', click)
    return () => {
      root.removeEventListener('keydown', key)
      root.removeEventListener('click', click)
    }
  })
}
