import { useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  CALENDAR_MODES,
  LEVELS,
  SLOT_CODES,
  SPECIAL_STATUSES,
  TERM,
  type CalendarMode,
  type Student,
} from '@sched/shared'
import { api } from '../../lib/api'
import { downloadXlsx, type Cell } from '../../lib/export'
import type { IconName } from '../../lib/icons'
import { run, useData, usePatch } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { openExportPreview } from '../calendar/CourseView'
import { toast } from '../../ui/store'

type Field = 'id' | 'zh' | 'en' | 'nat' | 'level' | 'code' | 'special' | 'skip'
const FIELDS: [Field, string][] = [
  ['id', '學號'],
  ['zh', '中文姓名'],
  ['en', '英文姓名'],
  ['nat', '國籍'],
  ['level', '級數'],
  ['code', '編號時段'],
  ['special', '特殊身分'],
  ['skip', '（不匯入）'],
]
/** 依標題文字自動對應欄位；護照、居留證等個資欄位一律略過 */
function guessField(h: string): Field {
  const s = h.toLowerCase().replace(/\s/g, '')
  if (/passport|護照|居留|arc|身分證/.test(s)) return 'skip'
  if (/studentid|學號|^id$/.test(s)) return 'id'
  if (/中文/.test(s)) return 'zh'
  if (/english|英文|^name$/.test(s)) return 'en'
  if (/nation|國籍/.test(s)) return 'nat'
  if (/level|級/.test(s)) return 'level'
  if (/time|code|時段/.test(s)) return 'code'
  if (/special|身分|status/.test(s)) return 'special'
  return 'skip'
}

const SAMPLE: { name: string; header: string[]; rows: Cell[][] } = {
  name: '115冬季新生名單（範例）.xlsx',
  header: ['Student ID', '中文姓名', 'English Name', 'Nationality', 'Level', 'Time Code', 'Passport No.'],
  rows: [
    ['S1150301', '佐藤 美咲', 'Misaki Sato', '日本', 'B', '231', 'TK0000001'],
    ['S1150302', '金 敏俊', 'Minjun Kim', '韓國', 'A', '111', 'M00000002'],
    ['S1150303', 'Nguyen Linh', 'Linh Nguyen', '越南', 'C', '232', 'C0000003'],
    ['S1150302', '李 承恩', 'Seungeun Lee', '韓國', 'A', '121', 'M00000004'],
    ['S1150305', 'Emma Brown', 'Emma Brown', '美國', 'A', '341', '500000005'],
    ['S1150306', 'Budi Santoso', 'Budi Santoso', '印尼', 'Z', '122', 'B0000006'],
    ['S1150307', 'Pierre Martin', 'Pierre Martin', '', 'B', '231', '0000007'],
    ['S1150308', 'Anna Müller', 'Anna Müller', '德國', 'D', '342', 'C00000008'],
  ],
}

interface Parsed {
  name: string
  header: string[]
  rows: Cell[][]
}
type Checked = { line: number; v: Record<Field, string>; err: string }

function check(p: Parsed, map: Field[], existing: Set<string>): Checked[] {
  const seen = new Map<string, number>()
  return p.rows.map((r, i) => {
    const v = { id: '', zh: '', en: '', nat: '', level: '', code: '', special: '', skip: '' } as Record<Field, string>
    map.forEach((f, j) => f !== 'skip' && (v[f] = String(r[j] ?? '').trim()))
    const line = i + 2
    const errs: string[] = []
    if (!v.zh) errs.push('中文姓名欄位缺漏')
    if (!v.en) errs.push('英文姓名欄位缺漏')
    if (!v.nat) errs.push('國籍欄位缺漏')
    if (v.level && !(LEVELS as readonly string[]).includes(v.level.toUpperCase())) errs.push('級數格式不符（須為 A–H）')
    if (!SLOT_CODES[v.code]) errs.push('編號時段不正確')
    if (v.zh.length > 16 || v.en.length > 32) errs.push('姓名太長')
    if (v.id) {
      if (seen.has(v.id)) errs.push(`學號重複（第 ${seen.get(v.id)} 行）`)
      else if (existing.has(v.id)) errs.push('學號已存在於系統')
      else seen.set(v.id, line)
    }
    return { line, v, err: errs.join('、') }
  })
}

function ImportTab() {
  const d = useData()
  const patch = usePatch()
  const nav = useNavigate()
  const fileRef = useRef<HTMLInputElement>(null)
  const [p, setP] = useState<Parsed>({ name: SAMPLE.name, header: SAMPLE.header, rows: SAMPLE.rows })
  const [map, setMap] = useState<Field[]>(SAMPLE.header.map(guessField))
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const checked = check(p, map, new Set(d.students.map((s) => s.id)))
  const good = checked.filter((r) => !r.err)
  const bad = checked.length - good.length

  const load = async (f: File) => {
    if (f.size > 2 * 1024 * 1024) return toast('檔案太大（上限 2 MB）')
    try {
      let rows: Cell[][]
      if (/\.csv$/i.test(f.name)) {
        const text = (await f.text()).replace(/^﻿/, '')
        rows = text
          .split(/\r?\n/)
          .filter((l) => l.trim())
          .map((l) =>
            l
              .match(/("([^"]|"")*"|[^,]*)(,|$)/g)!
              .slice(0, -1)
              .map((c) => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"')),
          )
      } else {
        const { default: readXlsxFile } = await import('read-excel-file/browser')
        const sheets = await readXlsxFile(f)
        rows = (sheets[0]?.data ?? []).map((r) =>
          r.map((c) =>
            c === null || c === undefined ? '' : c instanceof Date ? c.toISOString().slice(0, 10) : String(c),
          ),
        )
      }
      if (rows.length < 2) return toast('檔案沒有資料列')
      if (rows.length > 501) return toast('一次最多匯入 500 筆')
      const header = rows[0]!.map(String)
      setP({ name: f.name, header, rows: rows.slice(1) })
      setMap(header.map(guessField))
      toast(`已讀取 ${f.name}（${rows.length - 1} 筆）`)
    } catch {
      toast('無法讀取這個檔案，請確認是 .xlsx 或 .csv 格式')
    }
  }

  const doImport = async () => {
    if (!good.length) return toast('沒有可匯入的正確資料')
    setBusy(true)
    const rowsOut = good.map((r) => ({
      zh: r.v.zh,
      en: r.v.en,
      nat: r.v.nat,
      code: r.v.code,
      special: (SPECIAL_STATUSES as readonly string[]).includes(r.v.special) ? r.v.special : '自費生',
      level: r.v.level ? r.v.level.toUpperCase() : '—',
    }))
    const res = await run(api.post<{ count: number; students: Student[] }>('/students/import', { rows: rowsOut }))
    setBusy(false)
    if (!res) return
    patch.students(res.students)
    toast(`已匯入 ${res.count} 筆學生資料${bad ? `，${bad} 筆錯誤未匯入` : ''}`)
    nav('/students')
  }

  return (
    <>
      <div className="grid3" style={{ marginBottom: 20 }}>
        <div className="fld">
          <label htmlFor="impType">匯入資料類型：</label>
          <select className="in" id="impType">
            <option>學生基本資料</option>
            <option disabled>教師基本資料（下階段）</option>
            <option disabled>教室基本資料（下階段）</option>
            <option disabled>學生測驗成績（下階段）</option>
          </select>
        </div>
        <div className="fld">
          <label>系統標準格式：</label>
          <button
            className="btn sm ol"
            style={{ minWidth: 0 }}
            id="tpl"
            onClick={async () => {
              await downloadXlsx(
                '學生基本資料匯入範本',
                ['Student ID', '中文姓名', 'English Name', 'Nationality', 'Level', 'Time Code', 'Special Status'],
                [
                  ['S1150401', '王 小華', 'Hana Wang', '日本', 'A', '111', '自費生'],
                  ['', '陳 大文', 'David Chen', '美國', '', '231', '交換生'],
                ],
              )
              toast('已下載範本：學生基本資料匯入範本.xlsx')
            }}
          >
            <Icon n="excel" /> 下載範本 .xlsx
          </button>
        </div>
      </div>
      <label
        className={'drop' + (over ? ' over' : '')}
        style={{ display: 'block', cursor: 'pointer' }}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          const f = e.dataTransfer.files[0]
          if (f) load(f)
        }}
      >
        <Icon n="upload" c="#28737d" style={{ width: 40, height: 40, margin: '0 auto 10px', display: 'block' }} />
        <b>拖曳 Excel 檔案到這裡，或點擊選擇檔案</b>
        <br />
        <span className="small muted">目前載入：「{p.name}」・支援 .xlsx、.csv（上限 500 筆）</span>
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.csv"
          hidden
          id="impF"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) load(f)
            e.target.value = ''
          }}
        />
      </label>
      <h3 style={{ marginTop: 26 }}>欄位對映</h3>
      <div className="scroll">
        <table className="tbl">
          <thead>
            <tr>
              <th>Excel 欄位</th>
              <th>系統欄位</th>
              <th>狀態</th>
            </tr>
          </thead>
          <tbody>
            {p.header.map((h, i) => (
              <tr key={i}>
                <td>{h}</td>
                <td>
                  <select
                    className="in"
                    style={{ height: 32, width: 280 }}
                    aria-label={h + ' 對應欄位'}
                    value={map[i]}
                    disabled={/passport|護照|居留/i.test(h)}
                    onChange={(e) => setMap(map.map((m, j) => (j === i ? (e.target.value as Field) : m)))}
                  >
                    {FIELDS.map(([v, l]) => (
                      <option key={v} value={v}>
                        {v === 'skip' && /passport|護照|居留/i.test(h) ? '（不匯入：個資欄位）' : l}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  {map[i] === 'skip' ? <span className="chip gy">略過</span> : <span className="chip mt">已對應</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3 style={{ marginTop: 26 }}>資料預覽與格式檢查</h3>
      {bad ? (
        <div className="note red" style={{ marginBottom: 10 }}>
          <Icon n="warn" c="#b83a2e" />
          <div>
            共 {checked.length} 筆，<b>{bad} 筆錯誤</b>：請修正後重新匯入，或僅匯入正確的 {good.length} 筆。
          </div>
        </div>
      ) : (
        <div className="note blue" style={{ marginBottom: 10 }}>
          <Icon n="check" c="#28737d" />
          <div>共 {checked.length} 筆，格式全部正確。</div>
        </div>
      )}
      <div className="scroll">
        <table className="tbl">
          <thead>
            <tr>
              <th>行數</th>
              <th>學號</th>
              <th>中文姓名</th>
              <th>英文姓名</th>
              <th>國籍</th>
              <th>級數</th>
              <th>編號時段</th>
              <th>錯誤原因</th>
            </tr>
          </thead>
          <tbody>
            {checked.map((r) => (
              <tr key={r.line} className={r.err ? 'err' : ''}>
                <td>{r.line}</td>
                {(['id', 'zh', 'en', 'nat', 'level', 'code'] as Field[]).map((k) => (
                  <td key={k}>
                    {r.v[k] || (
                      <span style={{ color: '#b83a2e' }}>{k === 'id' || k === 'level' ? '—' : '（空白）'}</span>
                    )}
                  </td>
                ))}
                <td style={{ color: '#b83a2e', fontWeight: 600 }}>{r.err}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small muted">
        匯入後由系統自動產生學號；檔案中的學號只用來檢查重複。護照、居留證號碼不會被讀取或儲存。
      </p>
      <div className="row" style={{ justifyContent: 'center', marginTop: 24, gap: 18 }}>
        <button className="btn big ol" id="reImp" onClick={() => fileRef.current?.click()}>
          <Icon n="refresh" /> 修正後重新匯入
        </button>
        <button className="btn big ok" id="doImp" disabled={busy || !good.length} onClick={doImport}>
          <Icon n="importFile" /> {busy ? '匯入中…' : `匯入正確資料（${good.length} 筆）`}
        </button>
      </div>
    </>
  )
}

const MODE_ICON: Record<CalendarMode, IconName> = {
  course: 'calendar',
  class: 'table',
  teacher: 'teacherBoard',
  room: 'school',
}

export default function ReportsPage() {
  const d = useData()
  const nav = useNavigate()
  const { tab } = useParams()
  const isImport = tab === 'import'
  const cur = d.courses.filter((c) => c.term === TERM)
  const sorted = (mode: CalendarMode) =>
    [...cur].sort((a, b) =>
      mode === 'teacher'
        ? a.teacher.localeCompare(b.teacher)
        : mode === 'room'
          ? a.room.localeCompare(b.room)
          : mode === 'class'
            ? a.code.localeCompare(b.code)
            : a.day - b.day || a.start - b.start,
    )
  return (
    <div className="panel">
      <h2>[報表匯出匯入]</h2>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={!isImport} className={!isImport ? 'on' : ''} onClick={() => nav('/reports')}>
          匯出報表
        </button>
        <button
          role="tab"
          aria-selected={isImport}
          className={isImport ? 'on' : ''}
          onClick={() => nav('/reports/import')}
        >
          Excel 批次匯入
        </button>
      </div>
      {isImport ? (
        <ImportTab />
      ) : (
        <div className="grid2">
          {CALENDAR_MODES.map(([m, label]) => (
            <div key={m} className="card" style={{ padding: '20px 22px' }}>
              <h3>
                <Icon n={MODE_ICON[m]} c="#28737d" /> {label}
              </h3>
              <p className="muted small">{TERM}・可一鍵列印或匯出 Excel／PDF</p>
              <div className="row">
                <button className="btn sm blue" onClick={() => openExportPreview(label, 'Excel', sorted(m))}>
                  <Icon n="excel" /> Excel
                </button>
                <button className="btn sm red" onClick={() => openExportPreview(label, 'PDF', sorted(m))}>
                  <Icon n="pdf" /> PDF
                </button>
                <button
                  className="btn sm ol"
                  style={{ minWidth: 0 }}
                  onClick={() => openExportPreview(label, '列印', sorted(m))}
                >
                  <Icon n="print" /> 列印
                </button>
              </div>
            </div>
          ))}
          <div className="card" style={{ padding: '20px 22px' }}>
            <h3>
              <Icon n="history" c="#28737d" /> 教師授課紀錄
            </h3>
            <p className="muted small">歷年各季教師授課科目、級數，提供人事與評鑑使用。</p>
            <div className="row">
              <button
                className="btn sm blue"
                onClick={async () => {
                  await downloadXlsx(
                    '教師授課紀錄',
                    ['教師', '專兼任', '季別', '科目', '級數'],
                    d.teachers.flatMap((t) =>
                      t.hist.length
                        ? t.hist.map((h) => [t.name, t.type, h[0], h[1], h[2]])
                        : [[t.name, t.type, '—', '—', '—']],
                    ),
                  )
                  toast('教師授課紀錄.xlsx 已下載')
                }}
              >
                <Icon n="excel" /> Excel
              </button>
            </div>
          </div>
          <div className="card" style={{ padding: '20px 22px' }}>
            <h3>
              <Icon n="book" c="#28737d" /> 課程總表
            </h3>
            <p className="muted small">全部課程（含選修、草稿）</p>
            <div className="row">
              <button className="btn sm blue" onClick={() => openExportPreview('課程總表', 'Excel', sorted('course'))}>
                <Icon n="excel" /> Excel
              </button>
              <button className="btn sm red" onClick={() => openExportPreview('課程總表', 'PDF', sorted('course'))}>
                <Icon n="pdf" /> PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
