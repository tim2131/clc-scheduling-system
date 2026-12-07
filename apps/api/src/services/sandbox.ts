// 訪客沙盒：每位訪客第一次進站時複製一份示範資料，閒置超過期限自動清除
import { createHash, randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { DEMO_ACCOUNTS } from '@sched/shared'
import type { PoolConnection } from 'mysql2/promise'
import { config } from '../config'
import { exec, pool, q, tx, type Db } from '../db/pool'
import { logger } from '../lib/logger'
import seed from '../db/seed.json' with { type: 'json' }

export const BCRYPT_COST = config.isTest ? 4 : 12

// 示範帳號的密碼雜湊只在啟動時算一次，之後每個沙盒共用
let demoHashes: Promise<Record<string, string>> | null = null
function getDemoHashes() {
  demoHashes ??= (async () => {
    const [admin, teacher, first, student] = DEMO_ACCOUNTS
    return {
      admin: await bcrypt.hash(admin.password, BCRYPT_COST),
      teacher: await bcrypt.hash(teacher.password, BCRYPT_COST),
      firstLogin: await bcrypt.hash(first.password, BCRYPT_COST),
      student: await bcrypt.hash(student.password, BCRYPT_COST),
    }
  })()
  return demoHashes
}

const j = (v: unknown) => JSON.stringify(v ?? null)

async function bulk(conn: PoolConnection, table: string, cols: string[], rows: unknown[][]) {
  if (!rows.length) return
  await exec(conn, `INSERT INTO ${table} (${cols.join(', ')}) VALUES ?`, [rows])
}

/** 寫入示範資料（沙盒必須是空的） */
export async function seedSandbox(conn: PoolConnection, sbx: string) {
  const hashes = await getDemoHashes()
  await bulk(
    conn,
    'rooms',
    ['sandbox_id', 'id', 'name', 'cap', 'bld', 'equipment', 'open_hours', 'status'],
    seed.rooms.map((r) => [sbx, r.id, r.name, r.cap, r.bld, j(r.eq), r.open, r.st]),
  )
  await bulk(
    conn,
    'teachers',
    [
      'sandbox_id',
      'id',
      'name',
      'title',
      'type',
      'base_hours',
      'extra_hours',
      'levels',
      'wishes',
      'others',
      'avail',
      'history',
      'active',
    ],
    seed.teachers.map((t) => [
      sbx,
      t.id,
      t.name,
      t.title,
      t.type,
      t.base,
      t.extra,
      j(t.lv),
      t.wishes ? j(t.wishes) : null,
      j(t.others),
      j(t.avail),
      j(t.hist),
      t.active ? 1 : 0,
    ]),
  )
  await bulk(
    conn,
    'students',
    [
      'sandbox_id',
      'id',
      'zh',
      'en',
      'nat',
      'level',
      'sec',
      'pref_code',
      'type',
      'gap',
      'special',
      'enroll',
      'pref',
      'forced',
      'notes',
      'tests',
      'hours',
      'attendance',
      'history',
      'judge',
      'sug',
      'active',
      'entry',
      'renew',
    ],
    seed.students.map((s) => [
      sbx,
      s.id,
      s.zh,
      s.en,
      s.nat,
      s.level,
      s.sec,
      s.code,
      s.type,
      s.gap,
      s.special,
      s.enroll,
      s.pref,
      s.forced ? j(s.forced) : null,
      j(s.notes),
      j(s.tests),
      s.hours,
      s.att,
      j(s.hist),
      s.judge,
      s.sug,
      s.active ? 1 : 0,
      s.entry,
      s.renew,
    ]),
  )
  await bulk(
    conn,
    'courses',
    [
      'sandbox_id',
      'id',
      'term',
      'type',
      'name',
      'level',
      'day',
      'start_hour',
      'duration',
      'teacher_id',
      'room_id',
      'cap',
      'repeat_text',
      'status',
    ],
    seed.courses.map((c) => [
      sbx,
      c.id,
      c.term,
      c.type,
      c.name,
      c.level,
      c.day,
      c.start,
      c.dur,
      c.teacher,
      c.room,
      c.cap,
      c.repeat,
      c.status,
    ]),
  )
  await bulk(
    conn,
    'course_students',
    ['sandbox_id', 'course_id', 'student_id', 'position'],
    seed.courses.flatMap((c) => c.students.map((s, i) => [sbx, c.id, s, i])),
  )
  await bulk(
    conn,
    'users',
    [
      'sandbox_id',
      'username',
      'name',
      'role',
      'teacher_id',
      'password_hash',
      'must_change_pw',
      'status',
      'last_login_at',
    ],
    seed.accounts.map((a) => [
      sbx,
      a.username,
      a.name,
      a.role,
      a.teacherId,
      hashes[a.password as keyof typeof hashes],
      a.password === 'firstLogin' ? 1 : 0,
      a.status === '停用' ? '停用' : '啟用',
      a.lastLoginAt,
    ]),
  )
  // 學生帳號：帳號＝學號（示範環境每位學生共用同一組示範密碼）
  await bulk(
    conn,
    'users',
    ['sandbox_id', 'username', 'name', 'role', 'student_id', 'password_hash', 'must_change_pw', 'status'],
    seed.students.filter((s) => s.active).map((s) => [sbx, s.id, s.zh, 'student', s.id, hashes.student, 0, '啟用']),
  )
  // 一筆待審核的調整申請，讓管理者一進來就看得到這個流程
  const req = seed.students.find((s) => s.id === 'S1150204')
  if (req) {
    await bulk(
      conn,
      'student_requests',
      ['sandbox_id', 'student_id', 'from_code', 'want_code', 'reason', 'status', 'created_at'],
      [[sbx, req.id, req.code, '111', '下午要到餐廳打工，希望改到上午 08–10 的班。', '待審核', '2026-11-26 19:42:00']],
    )
  }
  // 示範通知：分班結果公布（學生）、本季課表發布（老師）
  await bulk(
    conn,
    'notices',
    ['sandbox_id', 'target_type', 'target_id', 'kind', 'title', 'body', 'sender', 'created_at'],
    [
      [
        sbx,
        'student',
        'S1150201',
        '分班',
        '本季分班結果已公布',
        '你被編入 A1-1 綜合聽讀（週一 08:00–10:00，26311 教室，王大明老師）。課表可在「我的課表與分班」查看；時段不方便可以提出調整申請。',
        '林佩君',
        '2026-11-20 10:00:00',
      ],
      [
        sbx,
        'teacher',
        'T001',
        '課表',
        '115學年度第一學期課表已發布',
        '你本季的授課班級與時段已排定，請到「我的課表」確認；如需調整請聯絡排課老師。',
        '林佩君',
        '2026-11-20 10:00:00',
      ],
    ],
  )
  await bulk(
    conn,
    'logs',
    ['sandbox_id', 'at', 'user_name', 'action', 'detail', 'ip'],
    seed.logs.map((l) => [sbx, l.at, l.user, l.action, l.detail, l.ip]),
  )
  await bulk(
    conn,
    'settings',
    ['sandbox_id', 'k', 'v'],
    Object.entries(seed.settings).map(([k, v]) => [sbx, k, j(v)]),
  )
}

export const hashIp = (ip: string) =>
  createHash('sha256')
    .update(config.JWT_SECRET + '|' + ip)
    .digest('hex')

/** 建立新沙盒；總數超過上限時先清掉最久沒用的 */
export async function createSandbox(ip: string) {
  const id = randomBytes(16).toString('base64url')
  const [{ n }] = await q<{ n: number }>(pool, 'SELECT COUNT(*) AS n FROM sandboxes')
  if (n >= config.MAX_SANDBOXES) {
    await exec(pool, 'DELETE FROM sandboxes ORDER BY last_seen_at ASC LIMIT ?', [n - config.MAX_SANDBOXES + 1])
  }
  const now = new Date()
  await tx(async (conn) => {
    await exec(conn, 'INSERT INTO sandboxes (id, created_at, last_seen_at, ip_hash) VALUES (?, ?, ?, ?)', [
      id,
      now,
      now,
      hashIp(ip),
    ])
    await seedSandbox(conn, id)
  })
  logger.info({ sandbox: id.slice(0, 6) }, '已建立訪客沙盒')
  return { id, lastSeenAt: now }
}

const CHILD_TABLES = [
  'notices',
  'student_requests',
  'course_students',
  'courses',
  'students',
  'teachers',
  'rooms',
  'users',
  'logs',
  'settings',
]

/** 把沙盒還原成示範資料 */
export async function resetSandbox(sbx: string) {
  await tx(async (conn) => {
    for (const t of CHILD_TABLES) await exec(conn, `DELETE FROM ${t} WHERE sandbox_id = ?`, [sbx])
    await exec(conn, 'UPDATE sandboxes SET last_seen_at = ? WHERE id = ?', [new Date(), sbx])
    await seedSandbox(conn, sbx)
  })
}

export async function findSandbox(db: Db, sbx: string) {
  const rows = await q<{ id: string; last_seen_at: string }>(
    db,
    'SELECT id, last_seen_at FROM sandboxes WHERE id = ?',
    [sbx],
  )
  if (!rows[0]) return null
  const lastSeenAt = new Date(rows[0].last_seen_at.replace(' ', 'T') + 'Z')
  if (Date.now() - lastSeenAt.getTime() > config.SANDBOX_TTL_HOURS * 3600e3) return null
  return { id: rows[0].id, lastSeenAt }
}

export async function touchSandbox(sbx: string) {
  await exec(pool, 'UPDATE sandboxes SET last_seen_at = ? WHERE id = ?', [new Date(), sbx])
}

export async function purgeExpired() {
  const before = new Date(Date.now() - config.SANDBOX_TTL_HOURS * 3600e3)
  const res = await exec(pool, 'DELETE FROM sandboxes WHERE last_seen_at < ?', [before])
  if (res.affectedRows) logger.info({ count: res.affectedRows }, '已清除過期沙盒')
  return res.affectedRows
}

export const sandboxExpiresAt = (lastSeenAt: Date) =>
  new Date(lastSeenAt.getTime() + config.SANDBOX_TTL_HOURS * 3600e3).toISOString()
