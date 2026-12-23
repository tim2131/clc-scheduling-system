import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** 產生畫面時順便換成目前的語言：JSX 改用 src/i18n/jsx-runtime.ts（說明見 README「中英文介面」） */
const JSX = '@i18n'
/** React 外掛會把 JSX runtime 預先打包成另一份，語言狀態就對不起來；這是自己的原始碼，不用預先打包 */
const keepRuntimeAsSource: Plugin = {
  name: 'i18n-runtime',
  enforce: 'post',
  config(c) {
    const deps = (c.optimizeDeps ??= {})
    deps.include = (deps.include ?? [])
      .filter((x) => !x.startsWith(JSX))
      .concat('react/jsx-runtime', 'react/jsx-dev-runtime')
  },
}

export default defineConfig({
  plugins: [react({ jsxImportSource: JSX }), keepRuntimeAsSource],
  resolve: { alias: { [JSX]: fileURLToPath(new URL('./src/i18n', import.meta.url)) } },
  server: {
    port: 5173,
    // 開發時把 /api 轉給後端，前後端同網域，cookie 才能正常運作
    proxy: { '/api': { target: process.env.API_URL ?? 'http://localhost:4000', changeOrigin: false } },
    // Docker 掛載 Windows／macOS 資料夾時收不到檔案變更通知，改用輪詢
    watch: process.env.DOCKER_POLL ? { usePolling: true, interval: 300 } : undefined,
  },
  build: { sourcemap: false, target: 'es2020' },
})
