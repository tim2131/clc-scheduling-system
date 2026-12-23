// 依序執行 migrations/ 內尚未套用的 SQL；可重複執行
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { exec, pool, q } from './pool'
import { logger } from '../lib/logger'

const here = dirname(fileURLToPath(import.meta.url))
// 開發時在 src/db/migrations，打包後 SQL 會複製到 dist/migrations
const dirs = [join(here, 'migrations')]

async function findDir() {
  for (const d of dirs) {
    try {
      await readdir(d)
      return d
    } catch {
      /* 試下一個 */
    }
  }
  throw new Error('找不到 migrations 資料夾')
}

/** 註解標了 @optional 的句子失敗時略過（例如刪除某些資料庫不會建立的 CHECK 條件） */
const split = (sql: string) =>
  sql
    .split(/;\s*$/m)
    .map((s) => ({ optional: /^\s*--\s*@optional/m.test(s), text: s.replace(/^\s*--.*$/gm, '').trim() }))
    .filter((s) => s.text)

/** 「已經存在／已經刪除」類的錯誤：表示上次做完這一句、但還沒記錄就中斷了 */
const ALREADY_DONE = new Set([1005, 1050, 1060, 1061, 1062, 1091, 1826])

export async function migrate() {
  await exec(
    pool,
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       version VARCHAR(64) NOT NULL PRIMARY KEY,
       applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
     ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  )
  const dir = await findDir()
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()
  const applied = async () =>
    new Set((await q<{ version: string }>(pool, 'SELECT version FROM schema_migrations')).map((r) => r.version))
  if (
    files.every(
      (
        (done) => (f: string) =>
          done.has(f)
      )(await applied()),
    )
  )
    return

  // 雲端函式可能同時啟動好幾個：用資料庫鎖確保只有一個在執行遷移，其他的等它做完
  const conn = await pool.getConnection()
  try {
    await q(conn, "SELECT GET_LOCK('sched_migrate', 25)")
    const done = await applied()
    for (const f of files) {
      if (done.has(f)) continue
      const steps = split(await readFile(join(dir, f), 'utf8'))
      // DDL 不能包在交易裡：每做完一句就記錄，中途斷掉時下次從斷點繼續
      let resuming = done.has(f + '#1')
      for (const [i, s] of steps.entries()) {
        const step = `${f}#${i + 1}`
        if (done.has(step)) continue
        try {
          await exec(conn, s.text)
        } catch (e) {
          const applied = resuming && ALREADY_DONE.has((e as { errno?: number }).errno ?? 0)
          if (!s.optional && !applied) throw e
          logger.warn({ migration: step }, applied ? '這一步上次已經完成' : '略過選用的遷移語句')
        }
        resuming = false
        await exec(conn, 'INSERT INTO schema_migrations (version) VALUES (?)', [step])
      }
      await exec(conn, 'INSERT INTO schema_migrations (version) VALUES (?)', [f])
      await exec(conn, 'DELETE FROM schema_migrations WHERE version LIKE ?', [f + '#%'])
      logger.info({ migration: f }, '已套用資料庫遷移')
    }
  } finally {
    await q(conn, "SELECT RELEASE_LOCK('sched_migrate')").catch(() => {})
    conn.release()
  }
}
