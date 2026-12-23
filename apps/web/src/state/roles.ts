// 身分 → 選單與可以進的頁面
import type { Me, StaffRole } from '@sched/shared'
import type { NavKey } from '../layout/labels'
import type { IconName } from '../lib/icons'

type NavItem = readonly [NavKey, IconName]
/** 選單依身分顯示：老師和分班老師只看得到自己的功能；同時有多種身分時合併，分組列出 */
const NAV: Record<StaffRole, NavItem[]> = {
  admin: [
    ['dashboard', 'gauge'],
    ['courses', 'book'],
    ['teachers', 'teacherBoard'],
    ['students', 'grad'],
    ['rooms', 'school'],
    ['calendar', 'calendar'],
    ['reports', 'excel'],
    ['settings', 'gear'],
  ],
  teacher: [
    ['mine', 'calendar'],
    ['mycourses', 'book'],
    ['mywish', 'list'],
  ],
  placer: [['placement', 'grad']],
}
export const HOME: Record<StaffRole, string> = { admin: '/dashboard', placer: '/placement', teacher: '/mine' }
export const homeOf = (me: Pick<Me, 'roles'>) =>
  HOME[(['admin', 'placer', 'teacher'] as const).find((r) => me.roles.includes(r)) ?? 'teacher']
export const navGroups = (me: Pick<Me, 'roles'>) =>
  (['admin', 'placer', 'teacher'] as const).filter((r) => me.roles.includes(r)).map((r) => ({ role: r, items: NAV[r] }))
/** 這個身分可不可以進這一頁 */
export const canOpen = (me: Pick<Me, 'roles'>, page: string) => {
  const p = NAVMAP[page] ?? page
  return navGroups(me).some((g) => g.items.some(([k]) => k === p))
}
/** 子頁面對應到哪個選單項目 */
export const NAVMAP: Record<string, string> = { builder: 'calendar', edit: 'courses', nextterm: 'courses' }
