import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts', 'src/db/setup.ts'],
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  clean: true,
  sourcemap: true,
  // 共用套件是 TS 原始碼，直接打包進來
  noExternal: ['@sched/shared'],
  onSuccess: 'cp -r src/db/migrations dist/',
})
