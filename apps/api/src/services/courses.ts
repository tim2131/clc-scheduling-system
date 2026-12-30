// 課程寫入：主檔、上課日、學生名單一起處理（都在同一個交易裡呼叫）
import type { Course, CourseCreate } from '@sched/shared'
import { exec, type Db } from '../db/pool'
import { nextId } from './repo'

export async function setStudents(db: Db, sbx: string, courseId: string, students: string[]) {
  await exec(db, 'DELETE FROM course_students WHERE sandbox_id = ? AND course_id = ?', [sbx, courseId])
  const uniq = [...new Set(students)]
  if (uniq.length)
    await exec(db, 'INSERT INTO course_students (sandbox_id, course_id, student_id, position) VALUES ?', [
      uniq.map((s, i) => [sbx, courseId, s, i]),
    ])
}

export async function setDays(db: Db, sbx: string, courseId: string, days: number[]) {
  await exec(db, 'DELETE FROM course_days WHERE sandbox_id = ? AND course_id = ?', [sbx, courseId])
  await exec(db, 'INSERT INTO course_days (sandbox_id, course_id, day) VALUES ?', [days.map((d) => [sbx, courseId, d])])
}

export async function insertCourse(db: Db, sbx: string, c: CourseCreate) {
  const id = await nextId(db, 'courses', sbx, 'C', 3)
  await exec(
    db,
    `INSERT INTO courses (sandbox_id, id, term, type, name, level, start_hour, duration, teacher_id, room_id, cap,
       repeat_rule, repeat_from, repeat_until, repeat_count, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      sbx,
      id,
      c.term,
      c.type,
      c.name,
      c.type === '選修' ? '—' : c.level,
      c.start,
      c.dur,
      c.teacher || null,
      c.room || null,
      c.cap,
      c.repeat.rule,
      c.repeat.from,
      c.repeat.until,
      c.repeat.count,
      c.status,
    ],
  )
  await setDays(db, sbx, id, c.days)
  await setStudents(db, sbx, id, c.type === '選修' ? [] : c.students)
  return id
}

/** 一次建立很多門（匯入開課總表）：編號先算好，三張表各寫入一次 */
export async function insertCourses(db: Db, sbx: string, list: CourseCreate[]) {
  if (!list.length) return
  const first = parseInt((await nextId(db, 'courses', sbx, 'C', 3)).slice(1), 10)
  const rows = list.map((c, i) => ({ ...c, id: 'C' + String(first + i).padStart(3, '0') }))
  await exec(
    db,
    `INSERT INTO courses (sandbox_id, id, term, type, name, level, start_hour, duration, teacher_id, room_id, cap,
       repeat_rule, repeat_from, repeat_until, repeat_count, status) VALUES ?`,
    [
      rows.map((c) => [
        sbx,
        c.id,
        c.term,
        c.type,
        c.name,
        c.type === '選修' ? '—' : c.level,
        c.start,
        c.dur,
        c.teacher || null,
        c.room || null,
        c.cap,
        c.repeat.rule,
        c.repeat.from,
        c.repeat.until,
        c.repeat.count,
        c.status,
      ]),
    ],
  )
  await exec(db, 'INSERT INTO course_days (sandbox_id, course_id, day) VALUES ?', [
    rows.flatMap((c) => c.days.map((d) => [sbx, c.id, d])),
  ])
}

const COLS: Record<string, string> = {
  type: 'type',
  name: 'name',
  level: 'level',
  start: 'start_hour',
  dur: 'duration',
  teacher: 'teacher_id',
  room: 'room_id',
  cap: 'cap',
  status: 'status',
}
export async function updateCourse(db: Db, sbx: string, id: string, patch: Partial<Course>) {
  const sets: [string, unknown][] = Object.entries(patch)
    .filter(([k]) => k in COLS)
    .map(([k, v]) => [COLS[k]!, k === 'teacher' || k === 'room' ? v || null : v])
  if (patch.repeat)
    sets.push(
      ['repeat_rule', patch.repeat.rule],
      ['repeat_from', patch.repeat.from],
      ['repeat_until', patch.repeat.until],
      ['repeat_count', patch.repeat.count],
    )
  if (sets.length)
    await exec(db, `UPDATE courses SET ${sets.map(([k]) => `${k} = ?`).join(', ')} WHERE sandbox_id = ? AND id = ?`, [
      ...sets.map(([, v]) => v),
      sbx,
      id,
    ])
  if (patch.days) await setDays(db, sbx, id, patch.days)
  if (patch.students) await setStudents(db, sbx, id, patch.students)
}
