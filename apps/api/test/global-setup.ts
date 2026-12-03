// 測試前把測試資料庫清空並重新建表
export default async function setup() {
  process.env.NODE_ENV = 'test'
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'mysql://sched:sched@127.0.0.1:3306/sched_test'
  process.env.JWT_SECRET = 'test-secret-that-is-long-enough-123'
  const { pool, q, exec } = await import('../src/db/pool')
  const { migrate } = await import('../src/db/migrate')
  const tables = await q<{ t: string }>(
    pool,
    'SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE()',
  )
  await exec(pool, 'SET FOREIGN_KEY_CHECKS = 0')
  for (const { t } of tables) await exec(pool, `DROP TABLE IF EXISTS \`${t}\``)
  await exec(pool, 'SET FOREIGN_KEY_CHECKS = 1')
  await migrate()
  await pool.end()
}
