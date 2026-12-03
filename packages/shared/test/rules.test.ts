import { describe, expect, it } from 'vitest'
import { conflicts, forcedOk, heat, moveConflicts, overlap, recode, slotOf, teacherState, timeLabel } from '../src'
import type { Course } from '../src'

const base = {
  term: 'T',
  type: '必修' as const,
  name: '綜合聽讀',
  level: 'A',
  dur: 2,
  cap: 25,
  students: [] as string[],
  repeat: '',
  status: '正常' as const,
  teacher: 'T001',
  room: 'R1',
}
const mk = (id: string, o: Partial<Course>): Course => ({
  ...base,
  id,
  day: 1,
  start: 8,
  slot: 0,
  sec: 0,
  grp: null,
  code: '',
  ...o,
})

describe('slotOf', () => {
  it('對應四個時段', () => {
    expect([8, 9, 10, 11, 13, 14, 15, 16].map(slotOf)).toEqual([1, 1, 2, 2, 3, 3, 4, 4])
  })
})

describe('overlap', () => {
  it('同日時間交疊才算', () => {
    expect(overlap({ day: 1, start: 8, dur: 2 }, { day: 1, start: 9, dur: 2 })).toBe(true)
    expect(overlap({ day: 1, start: 8, dur: 2 }, { day: 1, start: 10, dur: 2 })).toBe(false)
    expect(overlap({ day: 1, start: 8, dur: 2 }, { day: 2, start: 8, dur: 2 })).toBe(false)
  })
})

describe('recode', () => {
  it('同時段同級數編成平行班 -1、-2', () => {
    const out = recode([
      mk('C002', {}),
      mk('C001', {}),
      mk('C003', { day: 2 }),
      mk('C004', { type: '選修', level: '—', start: 15 }),
    ])
    expect(out.map((c) => c.code)).toEqual(['A1-2', 'A1-1', 'A1', '選修'])
    expect(out[0]!.grp).toBe('T|1|1|A')
    expect(out[2]!.grp).toBeNull()
  })
})

describe('conflicts', () => {
  it('找出教室、教師、學生重複', () => {
    const a = mk('C1', { students: ['S1', 'S2'] })
    const b = mk('C2', { teacher: 'T002', students: ['S2'] })
    const c = mk('C3', { room: 'R2', start: 9 })
    const kinds = conflicts([a, b, c]).map((x) => `${x.a.id}-${x.b.id}:${x.kind}`)
    expect(kinds).toEqual(['C1-C2:教室重複', 'C1-C2:學生重複', 'C1-C3:教師重複'])
  })
  it('不同學期不算', () => {
    expect(conflicts([mk('C1', {}), mk('C2', { term: 'X' })])).toHaveLength(0)
  })
})

describe('moveConflicts', () => {
  it('列出移動後撞到的項目', () => {
    const a = mk('C1', { students: ['S1'], code: 'A1' })
    const b = mk('C2', { day: 2, students: ['S1'], code: 'A1-x' })
    expect(moveConflicts(a, 2, 8, 2, [a, b])).toEqual([
      '教師 T001 已有 A1-x',
      '教室 R1 已被 A1-x 使用',
      '1 位學生已在 A1-x 上課',
    ])
    expect(moveConflicts(a, 3, 8, 2, [a, b])).toEqual([])
  })
})

describe('其他規則', () => {
  it('teacherState', () => {
    expect(teacherState(19, 18).key).toBe('over')
    expect(teacherState(17, 18).key).toBe('near')
    expect(teacherState(10, 18).key).toBe('ok')
  })
  it('heat', () => {
    expect(heat({ type: '必修', students: Array(5).fill('x'), cap: 25 })).toBe('g')
    expect(heat({ type: '必修', students: Array(20).fill('x'), cap: 25 })).toBe('o')
    expect(heat({ type: '必修', students: Array(22).fill('x'), cap: 25 })).toBe('r')
    expect(heat({ type: '選修', students: [], cap: 25 })).toBe('el')
  })
  it('forcedOk', () => {
    expect(forcedOk({ slot: '上午 08:00–10:00', why: '' }, 10)).toBe(false)
    expect(forcedOk({ slot: '上午（週一至週五 08:00–12:00）', why: '' }, 10)).toBe(true)
    expect(forcedOk({ slot: '下午 13:00–15:00', why: '' }, 15)).toBe(false)
    expect(forcedOk(null, 15)).toBe(true)
  })
  it('timeLabel', () => {
    expect(timeLabel({ day: 1, start: 8, dur: 2 })).toBe('每週一上午08:00-上午10:00')
  })
})
