// Vercel 入口：/api/* 由這個函式處理（實際程式在 apps/api/src/vercel.ts，建置後在 dist/vercel.js）
export { default } from '../apps/api/dist/vercel.js'
