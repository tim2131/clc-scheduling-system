import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // 開發時把 /api 轉給後端，前後端同網域，cookie 才能正常運作
    proxy: { '/api': { target: process.env.API_URL ?? 'http://localhost:4000', changeOrigin: false } },
    // Docker 掛載 Windows／macOS 資料夾時收不到檔案變更通知，改用輪詢
    watch: process.env.DOCKER_POLL ? { usePolling: true, interval: 300 } : undefined,
  },
  build: { sourcemap: false, target: 'es2020' },
})
