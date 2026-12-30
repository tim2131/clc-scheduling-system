// 新增學生：基本資料一筆，加上這一季的報名資料
import type { StudentCreate, Term } from '@sched/shared'
import { exec, type Db } from '../db/pool'
import { sandboxNow } from '../lib/time'
import { nextId } from './repo'
import type { Sandbox } from './sandbox'

export async function insertStudent(db: Db, sandbox: Sandbox, term: Term, v: StudentCreate & { id?: string }) {
  const sbx = sandbox.id
  const id = v.id ?? (await nextId(db, 'students', sbx, 'S115', 4))
  const level = term.program === 'tour' ? 'T' : v.level
  await exec(
    db,
    `INSERT INTO students (sandbox_id, id, zh, en, nat, special, enroll, notes, history, active, entry)
     VALUES (?, ?, ?, ?, ?, ?, ?, '[]', '[]', 1, ?)`,
    [sbx, id, v.zh, v.en, v.nat, v.special, sandboxNow(sandbox).slice(0, 16), term.id],
  )
  await exec(
    db,
    `INSERT INTO enrollments (sandbox_id, term_id, student_id, level, slot_code, type, tests, attendance, suggested, judge, renew)
     VALUES (?, ?, ?, ?, ?, ?, '{"listen":0,"read":0,"total":0}', 100, ?, ?, ?)`,
    [
      sbx,
      term.id,
      id,
      level,
      v.code,
      v.type,
      level === '—' ? 'A' : level,
      level === '—' ? '尚未判定' : '判定完成',
      v.type === 'cont' ? '未回覆' : v.type === 'ret' ? '確定續讀' : '—',
    ],
  )
  return id
}
