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

export async function migrate() {
  await exec(
    pool,
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       version VARCHAR(64) NOT NULL PRIMARY KEY,
       applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
     ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  )
  const done = new Set(
    (await q<{ version: string }>(pool, 'SELECT version FROM schema_migrations')).map((r) => r.version),
  )
  const dir = await findDir()
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()
  for (const f of files) {
    if (done.has(f)) continue
    const sql = await readFile(join(dir, f), 'utf8')
    // 去掉註解後依分號切成單句執行（連線關閉了 multipleStatements）
    const statements = sql
      .replace(/^\s*--.*$/gm, '')
      .split(/;\s*$/m)
      .map((s) => s.trim())
      .filter(Boolean)
    for (const s of statements) await exec(pool, s)
    await exec(pool, 'INSERT INTO schema_migrations (version) VALUES (?)', [f])
    logger.info({ migration: f }, '已套用資料庫遷移')
  }
}
