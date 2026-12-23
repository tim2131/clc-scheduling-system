// 匯出：Excel（真的產生 .xlsx）、CSV、列印／存成 PDF
import { tr } from '../i18n'

export type Cell = string | number | null | undefined
/** 匯出的內容和畫面同一種語言 */
const cell = (v: Cell): Cell => (typeof v === 'string' ? tr(v) : v)

/** 產生並下載 .xlsx（套件只在需要時才載入） */
export async function downloadXlsx(name: string, header: string[], rows: Cell[][]) {
  const { default: writeExcelFile } = await import('write-excel-file/browser')
  const data = [
    header.map((h) => ({ value: tr(h), fontWeight: 'bold' as const, backgroundColor: '#E3EFEE' })),
    ...rows.map((r) =>
      r
        .map(cell)
        .map((v) =>
          v === null || v === undefined
            ? null
            : typeof v === 'number'
              ? { type: Number, value: v }
              : { type: String, value: String(v) },
        ),
    ),
  ]
  const columns = header.map((h, i) => ({
    width: Math.min(
      40,
      Math.max(8, h.length * 2 + 2, ...rows.slice(0, 50).map((r) => String(r[i] ?? '').length * 1.6)),
    ),
  }))
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await writeExcelFile(data as any, { columns }).toFile(tr(name) + '.xlsx')
}

/** 下載 CSV（加上 BOM，Excel 直接開中文不會亂碼） */
export function downloadCsv(name: string, header: string[], rows: Cell[][]) {
  const esc = (v: Cell) => {
    const s = String(v ?? '')
    // 防止 CSV 公式注入（=、+、-、@ 開頭的儲存格）
    const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s
    return /[",\n]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe
  }
  const text = '﻿' + [header, ...rows].map((r) => r.map((v) => esc(cell(v))).join(',')).join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  a.download = tr(name) + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/** 開新視窗列印表格（使用者可在列印對話框選「另存為 PDF」） */
export function printTable(title: string, header: string[], rows: Cell[][]) {
  const w = window.open('', '_blank', 'width=1000,height=700')
  if (!w) return false
  const doc = w.document
  doc.title = tr(title)
  const style = doc.createElement('style')
  style.textContent = `body{font:13px/1.5 "Noto Sans TC",sans-serif;margin:24px;color:#222}h1{font-size:18px;margin:0 0 12px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:5px 8px;text-align:left}th{background:#e3efee}
@page{size:A4 landscape;margin:12mm}`
  doc.head.appendChild(style)
  const h1 = doc.createElement('h1')
  h1.textContent = tr(title)
  const table = doc.createElement('table')
  const head = table.createTHead().insertRow()
  header.forEach((h) => {
    const th = doc.createElement('th')
    th.textContent = tr(h)
    head.appendChild(th)
  })
  const tb = table.createTBody()
  rows.forEach((r) => {
    const row = tb.insertRow()
    r.forEach((v) => (row.insertCell().textContent = String(cell(v) ?? '')))
  })
  doc.body.append(h1, table)
  setTimeout(() => w.print(), 300)
  return true
}
