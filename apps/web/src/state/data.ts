// 沙盒資料：登入後一次取回，寫入 API 回傳的新資料直接更新快取；衍生值（衝突、時數）在這裡統一計算
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import {
  conflicts,
  conflictIds,
  TERM,
  teacherHours,
  teacherState,
  type Bootstrap,
  type Course,
  type Room,
  type Settings,
  type Student,
  type StudentRequest,
  type Teacher,
} from '@sched/shared'
import { api } from '../lib/api'
import { toast } from '../ui/store'

const bootstrapQuery = { queryKey: ['bootstrap'], queryFn: () => api.get<Bootstrap>('/bootstrap'), staleTime: 60e3 }
export const useBootstrap = (enabled: boolean) => useQuery({ ...bootstrapQuery, enabled })

export function useData() {
  const { data } = useQuery({ ...bootstrapQuery, enabled: false })
  if (!data) throw new Error('資料尚未載入')
  return useDerived(data)
}

function useDerived(d: Bootstrap) {
  return useMemo(() => {
    const tMap = new Map(d.teachers.map((t) => [t.id, t]))
    const rMap = new Map(d.rooms.map((r) => [r.id, r]))
    const sMap = new Map(d.students.map((s) => [s.id, s]))
    const cMap = new Map(d.courses.map((c) => [c.id, c]))
    const cf = conflicts(d.courses)
    const cfIds = conflictIds(d.courses)
    const hours = (id: string) => {
      const t = tMap.get(id)
      return t ? teacherHours(t, d.courses) : 0
    }
    return {
      ...d,
      tById: (id: string) => tMap.get(id),
      rById: (id: string) => rMap.get(id),
      sById: (id: string) => sMap.get(id),
      cById: (id: string) => cMap.get(id),
      tName: (id: string) => tMap.get(id)?.name ?? id,
      conflicts: cf,
      isConf: (c: Course) => cfIds.has(c.id),
      tHours: hours,
      tState: (t: Teacher) => teacherState(hours(t.id), t.base),
      /** 學生目前所在的本季班別 */
      studentCourses: (sid: string, term = TERM) =>
        d.courses.filter((c) => c.term === term && c.students.includes(sid)),
    }
  }, [d])
}
export type Data = ReturnType<typeof useData>

/** 用 API 回傳值更新快取的小工具 */
export function usePatch() {
  const qc = useQueryClient()
  return {
    courses: (courses: Course[]) => qc.setQueryData<Bootstrap>(['bootstrap'], (d) => d && { ...d, courses }),
    teachers: (teachers: Teacher[]) => qc.setQueryData<Bootstrap>(['bootstrap'], (d) => d && { ...d, teachers }),
    teacher: (t: Teacher) =>
      qc.setQueryData<Bootstrap>(
        ['bootstrap'],
        (d) => d && { ...d, teachers: d.teachers.map((x) => (x.id === t.id ? t : x)) },
      ),
    students: (students: Student[]) => qc.setQueryData<Bootstrap>(['bootstrap'], (d) => d && { ...d, students }),
    student: (s: Student) =>
      qc.setQueryData<Bootstrap>(
        ['bootstrap'],
        (d) => d && { ...d, students: d.students.map((x) => (x.id === s.id ? s : x)) },
      ),
    rooms: (rooms: Room[]) => qc.setQueryData<Bootstrap>(['bootstrap'], (d) => d && { ...d, rooms }),
    room: (r: Room) =>
      qc.setQueryData<Bootstrap>(
        ['bootstrap'],
        (d) => d && { ...d, rooms: d.rooms.map((x) => (x.id === r.id ? r : x)) },
      ),
    settings: (settings: Settings) => qc.setQueryData<Bootstrap>(['bootstrap'], (d) => d && { ...d, settings }),
    requests: (requests: StudentRequest[]) => qc.setQueryData<Bootstrap>(['bootstrap'], (d) => d && { ...d, requests }),
    reload: () => qc.invalidateQueries({ queryKey: ['bootstrap'] }),
  }
}

/** 呼叫 API 並把錯誤用 toast 顯示；成功回傳結果，失敗回傳 null */
export async function run<T>(p: Promise<T>, onError?: (msg: string) => void): Promise<T | null> {
  try {
    return await p
  } catch (e) {
    const msg = e instanceof Error ? e.message : '系統發生錯誤'
    if (onError) onError(msg)
    else toast(msg)
    return null
  }
}
