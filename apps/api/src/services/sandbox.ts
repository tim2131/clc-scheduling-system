// 訪客沙盒：每位訪客第一次進站時複製一份示範資料，閒置超過期限自動清除
import { createHash, randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { addDays, currentTerm, daysBetween, DEMO_ACCOUNTS, type Term } from '@sched/shared'
import type { PoolConnection } from 'mysql2/promise'
import { config } from '../config'
import { exec, pool, q, tx, type Db } from '../db/pool'
import { logger } from '../lib/logger'
import { localNow, sandboxToday } from '../lib/time'
import { insertHolidays } from './repo'
import seed from '../db/seed.json' with { type: 'json' }

/** 示範資料結構有變時加一：帶著舊版沙盒回來的訪客會自動換到新的示範環境 */
export const SEED_VERSION = 5

export const BCRYPT_COST = config.isTest ? 4 : 12

// 示範帳號的密碼雜湊只在啟動時算一次，之後每個沙盒共用
let demoHashes: Promise<Record<string, string>> | null = null
function getDemoHashes() {
  demoHashes ??= (async () => {
    const [admin, teacher, placer, first, student] = DEMO_ACCOUNTS
    return {
      admin: await bcrypt.hash(admin.password, BCRYPT_COST),
      teacher: await bcrypt.hash(teacher.password, BCRYPT_COST),
      placer: await bcrypt.hash(placer.password, BCRYPT_COST),
      firstLogin: await bcrypt.hash(first.password, BCRYPT_COST),
      student: await bcrypt.hash(student.password, BCRYPT_COST),
    }
  })()
  return demoHashes
}

export interface Sandbox {
  id: string
  lastSeenAt: Date
  /** 模擬日期：和實際日期差幾天 */
  dayShift: number
}

/**
 * 示範資料排的是 2027 冬季班。訪客在這段期間以外進來時，把示範環境的日期挪到冬季班期間（星期幾不變），
 * 才不會一打開就是已經換季、沒有課表的畫面。
 */
export function demoShift(today = localNow().slice(0, 10)) {
  const cur = currentTerm(seed.terms as unknown as Term[], '2026-12-31')
  if (today >= cur.start && today <= addDays(cur.end, -14)) return 0
  const monday = (d: string) => (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7
  const base = '2027-01-04'
  return daysBetween(today, addDays(base, monday(today)))
}

const j = (v: unknown) => JSON.stringify(v ?? null)

async function bulk(conn: PoolConnection, table: string, cols: string[], rows: unknown[][]) {
  if (!rows.length) return
  await exec(conn, `INSERT INTO ${table} (${cols.join(', ')}) VALUES ?`, [rows])
}

/** 寫入示範資料（沙盒必須是空的） */
export async function seedSandbox(conn: PoolConnection, sandbox: Pick<Sandbox, 'id' | 'dayShift'>) {
  const sbx = sandbox.id
  const today = sandboxToday(sandbox)
  const hashes = await getDemoHashes()
  await bulk(
    conn,
    'terms',
    ['sandbox_id', 'id', 'program', 'year', 'start_date', 'end_date', 'weeks', 'name_en', 'class_groups'],
    seed.terms.map((t) => [
      sbx,
      t.id,
      t.program,
      t.year,
      t.start,
      t.end,
      t.weeks,
      'en' in t ? t.en : '',
      'groups' in t ? j(t.groups) : null,
    ]),
  )
  await insertHolidays(conn, sbx, seed.holidays)
  await bulk(
    conn,
    'rooms',
    ['sandbox_id', 'id', 'name', 'cap', 'bld', 'equipment', 'open_hours', 'status'],
    seed.rooms.map((r) => [sbx, r.id, r.name, r.cap, r.bld, j(r.eq), r.open, r.st]),
  )
  await bulk(
    conn,
    'room_loans',
    ['sandbox_id', 'room_id', 'start_date', 'end_date', 'from_hour', 'to_hour', 'borrower', 'reason'],
    seed.loans.map((l) => [sbx, l.room, l.start, l.end, l.from, l.to, l.who, l.why]),
  )
  await bulk(
    conn,
    'subjects',
    ['sandbox_id', 'id', 'name', 'name_en', 'kind', 'position'],
    seed.subjects.map((s, i) => [sbx, s.id, s.name, s.en, s.kind, i]),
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
      'max_hours',
      'online',
      'extra_hours',
      'levels',
      'wishes',
      'others',
      'wish_at',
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
      t.base * 2,
      t.online ? 1 : 0,
      t.extra,
      j(t.lv),
      t.wishes ? j(t.wishes) : null,
      j(t.others),
      t.wishAt,
      j(t.hist),
      t.active ? 1 : 0,
    ]),
  )
  await bulk(
    conn,
    'students',
    ['sandbox_id', 'id', 'zh', 'en', 'nat', 'special', 'enroll', 'notes', 'history', 'active', 'entry'],
    seed.students.map((s) => [
      sbx,
      s.id,
      s.zh,
      s.en,
      s.nat,
      s.special,
      s.enroll,
      j(s.notes),
      j(s.hist),
      s.active ? 1 : 0,
      s.entry,
    ]),
  )
  await bulk(
    conn,
    'enrollments',
    [
      'sandbox_id',
      'term_id',
      'student_id',
      'level',
      'slot_code',
      'type',
      'gap',
      'forced',
      'tests',
      'hours',
      'attendance',
      'suggested',
      'judge',
      'judged_by',
      'judged_at',
      'judge_reason',
      'renew',
    ],
    seed.students.flatMap((s) =>
      s.e.map((e) => [
        sbx,
        e.term,
        s.id,
        e.level,
        e.code,
        e.type,
        e.gap,
        e.forced ? j(e.forced) : null,
        j(e.tests),
        e.hours,
        e.att,
        e.sug,
        e.judge,
        e.judgeBy,
        e.judgeAt,
        e.judgeWhy,
        e.renew,
      ]),
    ),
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
      'start_hour',
      'duration',
      'teacher_id',
      'room_id',
      'cap',
      'repeat_rule',
      'status',
    ],
    seed.courses.map((c) => [
      sbx,
      c.id,
      c.term,
      c.type,
      c.name,
      c.level,
      c.start,
      c.dur,
      c.teacher,
      c.room,
      c.cap,
      c.repeat.rule,
      c.status,
    ]),
  )
  await bulk(
    conn,
    'course_days',
    ['sandbox_id', 'course_id', 'day'],
    seed.courses.flatMap((c) => c.days.map((d) => [sbx, c.id, d])),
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
      'roles',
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
      a.roles.join(','),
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
    ['sandbox_id', 'username', 'name', 'roles', 'student_id', 'password_hash', 'must_change_pw', 'status'],
    seed.students.filter((s) => s.active).map((s) => [sbx, s.id, s.zh, 'student', s.id, hashes.student, 0, '啟用']),
  )
  // 一筆待審核的調整申請，讓管理者一進來就看得到這個流程
  const req = seed.students.find((s) => s.id === 'S1150202')
  if (req) {
    const e = req.e.find((x) => x.term === '2027冬季班')!
    await bulk(
      conn,
      'student_requests',
      ['sandbox_id', 'student_id', 'term_id', 'from_code', 'want_code', 'reason', 'status', 'created_at'],
      [[sbx, req.id, e.term, e.code, '2', '早上八點要打工，希望改到 10–12 的班。', '待審核', '2026-12-17 19:42:00']],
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
        '2027冬季班分班結果已公布',
        '你被編入 A1-1 綜合聽讀（週一至週五 08:00–10:00，26311 教室，王大明老師）。課表可在「我的課表與分班」查看；時段不方便可以提出調整申請。',
        '林佩君',
        '2026-12-02 10:00:00',
      ],
      [
        sbx,
        'teacher',
        'T001',
        '課表',
        '2027冬季班課表已發布',
        '你的授課班級與時段已排定，請到「我的課表」確認；如需調整請聯絡排課老師。',
        '林佩君',
        '2026-12-02 10:00:00',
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
    // 志願收集期間跟著示範環境的日期走，訪客任何時候進來都還在收集期間
    Object.entries({ ...seed.settings, wishStart: addDays(today, -14), wishEnd: addDays(today, 21) }).map(([k, v]) => [
      sbx,
      k,
      j(v),
    ]),
  )
}

export const hashIp = (ip: string) =>
  createHash('sha256')
    .update(config.JWT_SECRET + '|' + ip)
    .digest('hex')

/** 建立新沙盒；總數超過上限時先清掉最久沒用的 */
export async function createSandbox(ip: string): Promise<Sandbox> {
  const id = randomBytes(16).toString('base64url')
  const [{ n }] = await q<{ n: number }>(pool, 'SELECT COUNT(*) AS n FROM sandboxes')
  if (n >= config.MAX_SANDBOXES) {
    await exec(pool, 'DELETE FROM sandboxes ORDER BY last_seen_at ASC LIMIT ?', [n - config.MAX_SANDBOXES + 1])
  }
  const now = new Date()
  const dayShift = demoShift()
  await tx(async (conn) => {
    await exec(
      conn,
      'INSERT INTO sandboxes (id, created_at, last_seen_at, ip_hash, seed_version, day_shift) VALUES (?, ?, ?, ?, ?, ?)',
      [id, now, now, hashIp(ip), SEED_VERSION, dayShift],
    )
    await seedSandbox(conn, { id, dayShift })
  })
  logger.info({ sandbox: id.slice(0, 6) }, '已建立訪客沙盒')
  return { id, lastSeenAt: now, dayShift }
}

const CHILD_TABLES = [
  'notices',
  'room_loans',
  'holidays',
  'student_requests',
  'ignored_issues',
  'course_students',
  'course_days',
  'courses',
  'enrollments',
  'students',
  'teachers',
  'rooms',
  'subjects',
  'terms',
  'users',
  'logs',
  'settings',
]

/** 把沙盒還原成示範資料 */
export async function resetSandbox(sbx: string) {
  await tx(async (conn) => {
    for (const t of CHILD_TABLES) await exec(conn, `DELETE FROM ${t} WHERE sandbox_id = ?`, [sbx])
    const dayShift = demoShift()
    await exec(conn, 'UPDATE sandboxes SET last_seen_at = ?, day_shift = ? WHERE id = ?', [new Date(), dayShift, sbx])
    await seedSandbox(conn, { id: sbx, dayShift })
  })
}

export async function findSandbox(db: Db, sbx: string): Promise<Sandbox | null> {
  const rows = await q<{ id: string; last_seen_at: string; day_shift: number }>(
    db,
    'SELECT id, last_seen_at, day_shift FROM sandboxes WHERE id = ? AND seed_version = ?',
    [sbx, SEED_VERSION],
  )
  if (!rows[0]) return null
  const lastSeenAt = new Date(rows[0].last_seen_at.replace(' ', 'T') + 'Z')
  if (Date.now() - lastSeenAt.getTime() > config.SANDBOX_TTL_HOURS * 3600e3) return null
  return { id: rows[0].id, lastSeenAt, dayShift: rows[0].day_shift }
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
