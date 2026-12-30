// Excel 批次匯入：選類型 → 上傳 → 對映欄位 → 檢查 → 只匯入正確的資料
import { useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import type { Course, Room, Settings, Student, Subject, Teacher } from '@sched/shared'
import { api } from '../../lib/api'
import { downloadXlsx, type Cell } from '../../lib/export'
import { run, useData, usePatch, withTerm } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { FormBody } from '../../ui/FormBody'
import { openModal, toast } from '../../ui/store'
import { FieldError } from '../common'
import { checkRows, guess, importTypesOf, isPersonal, type ImportType } from './importTypes'

interface Sheet {
  name: string
  header: string[]
  rows: Cell[][]
}

async function readSheet(f: File): Promise<Cell[][]> {
  if (/\.csv$/i.test(f.name)) {
    const text = (await f.text()).replace(/^\uFEFF/, '')
    return text
      .split(/\r?\n/)
      .filter((l) => l.trim())
      .map((l) =>
        l
          .match(/("([^"]|"")*"|[^,]*)(,|$)/g)!
          .slice(0, -1)
          .map((c) => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"')),
      )
  }
  const { default: readXlsxFile } = await import('read-excel-file/browser')
  const sheets = await readXlsxFile(f)
  return (sheets[0]?.data ?? []).map((r) =>
    r.map((c) => (c === null || c === undefined ? '' : c instanceof Date ? c.toISOString().slice(0, 10) : String(c))),
  )
}

export function ImportTab() {
  const d = useData()
  const types = importTypesOf(d)
  const [params, setParams] = useSearchParams()
  const kind = params.get('type') ?? 'students'
  const t = (types.find((x) => x.kind === kind) ?? types[0]!) as ImportType
  return (
    // 換類型或換季別時，整個流程重來
    <ImportFlow key={t.kind + d.term} t={t} types={types} onKind={(k) => setParams({ type: k }, { replace: true })} />
  )
}

/** 每個 Excel 欄位對到系統的哪個欄位；重複或缺必填欄位時不能存 */
function MapForm({
  t,
  header,
  first,
  onSave,
}: {
  t: ImportType
  header: string[]
  first: string[]
  onSave: (m: string[]) => void
}) {
  const [map, setMap] = useState(first)
  const [err, setErr] = useState('')
  const dup = (i: number) => !!map[i] && map.some((k, j) => j !== i && k === map[i])
  const save = () => {
    const miss = t.fields.filter((f) => f.required && !map.includes(f.key))
    const e = map.some((_, i) => dup(i))
      ? '有兩個欄位對到同一個系統欄位'
      : miss.length
        ? `還沒對應：${miss.map((f) => f.label).join('、')}`
        : ''
    setErr(e)
    if (e) return false
    onSave(map)
    toast('欄位對映已更新')
  }
  return (
    <FormBody onSave={save}>
      <p className="muted" style={{ marginTop: 0 }}>
        左邊是 Excel 的欄位，右邊選要匯入到系統的哪個欄位。
      </p>
      {header.map((h, i) =>
        isPersonal(h) ? (
          <div key={i} className="wrow">
            <span>{h}</span>
            <span className="muted">個資欄位，系統不保存</span>
          </div>
        ) : (
          <div key={i} className="wrow">
            <span>{h}</span>
            <select
              className={'in' + (dup(i) ? ' bad' : '')}
              aria-label={h + ' 對映欄位'}
              value={map[i]}
              onChange={(e) => {
                setMap(map.map((m, j) => (j === i ? e.target.value : m)))
                setErr('')
              }}
            >
              {t.fields.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
              <option value="">（不匯入）</option>
            </select>
          </div>
        ),
      )}
      <FieldError msg={err} />
    </FormBody>
  )
}

function ImportFlow({
  t,
  types,
  onKind,
}: {
  t: ImportType
  types: ImportType[]
  onKind: (k: ImportType['kind']) => void
}) {
  const d = useData()
  const patch = usePatch()
  const nav = useNavigate()
  const file = useRef<HTMLInputElement>(null)
  const [sheet, setSheet] = useState<Sheet>(() => t.sample(d))
  const [map, setMap] = useState<string[]>(() => guess(t, sheet.header))
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ ok: number; bad: number } | null>(null)
  const checked = useMemo(() => (done ? [] : checkRows(t, sheet.rows, map, d)), [t, sheet, map, d, done])
  const good = checked.filter((r) => !r.err)
  const notes = done ? undefined : t.notes?.(good, d)
  const warned = notes ? [...notes.values()].filter((x) => x.warn).length : 0
  const bad = checked.length - good.length
  const dup = (i: number) => !!map[i] && map.some((k, j) => j !== i && k === map[i])
  const missing = t.fields.filter((f) => f.required && !map.includes(f.key))

  const load = async (f: File) => {
    if (f.size > 2 * 1024 * 1024) return toast('檔案太大（上限 2 MB）')
    try {
      const rows = await readSheet(f)
      if (rows.length < 2) return toast('檔案沒有資料列')
      if (rows.length > 501) return toast('一次最多匯入 500 筆')
      const header = rows[0]!.map(String)
      setSheet({ name: f.name, header, rows: rows.slice(1) })
      setMap(guess(t, header))
      setDone(null)
      toast(`已讀取 ${f.name}（${rows.length - 1} 筆）`)
    } catch {
      toast('無法讀取這個檔案，請確認是 .xlsx 或 .csv 格式')
    }
  }
  const submit = async () => {
    if (map.some((_, i) => dup(i)) || missing.length) return toast('欄位對映還有重複或未對應的欄位，請先調整')
    setBusy(true)
    const r = await run(
      api.post<{
        count: number
        students: Student[]
        teachers: Teacher[]
        rooms: Room[]
        courses: Course[]
        subjects: Subject[]
        settings: Settings
      }>(withTerm('/import/' + t.kind, d.term), { rows: good.map((x) => t.toRow(x.v, d)) }),
    )
    setBusy(false)
    if (!r) return
    setDone({ ok: r.count, bad })
    patch.students(r.students)
    patch.teachers(r.teachers)
    patch.rooms(r.rooms)
    patch.courses(r.courses)
    patch.subjects(r.subjects)
    patch.settings(r.settings)
    toast(`已匯入 ${r.count} 筆${t.label}${bad ? `，${bad} 筆錯誤未匯入` : ''}`)
  }

  return (
    <>
      {d.locked && (
        <div className="note" style={{ marginBottom: 16 }}>
          <Icon n="lock" c="#4a5b66" />
          <div>{d.term}已結束，不能再匯入資料。要匯入請先切換到其他季別。</div>
        </div>
      )}
      <div className="grid3" style={{ marginBottom: 20 }}>
        <div className="fld">
          <label htmlFor="impType">匯入資料類型：</label>
          <select
            className="in"
            id="impType"
            value={t.kind}
            onChange={(e) => onKind(e.target.value as ImportType['kind'])}
          >
            {types.map((x) => (
              <option key={x.kind} value={x.kind}>
                {x.label}
              </option>
            ))}
          </select>
        </div>
        <div className="fld">
          <label>系統標準格式：</label>
          <button
            type="button"
            className="btn sm ol"
            style={{ minWidth: 0 }}
            onClick={async () => {
              await downloadXlsx(t.label + '匯入範本', t.template.header, t.template.rows)
              toast(`已下載範本：${t.label}匯入範本.xlsx`)
            }}
          >
            <Icon n="excel" /> 下載範本 .xlsx
          </button>
        </div>
      </div>
      {t.hint && (
        <p className="muted" style={{ margin: '-6px 0 16px' }}>
          {t.hint}
        </p>
      )}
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
        <b>
          <span className="nw">拖曳 Excel 檔案到這裡，</span>
          <span className="nw">或點擊選擇檔案</span>
        </b>
        <br />
        <span className="small muted">
          <span>目前載入：「{sheet.name}」</span>
          <span className="nw">支援 .xlsx、.csv（上限 500 筆）</span>
        </span>
        <input
          ref={file}
          type="file"
          className="vh"
          accept=".xlsx,.csv"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) load(f)
            e.target.value = ''
          }}
        />
      </label>
      <div className="row hrow">
        <h3>欄位對映</h3>
        {!done && (
          <button
            type="button"
            className="btn sm ol2 right"
            onClick={() =>
              openModal({
                title: '修改欄位對映',
                cls: 'mid',
                raw: true,
                body: <MapForm t={t} header={sheet.header} first={map} onSave={setMap} />,
              })
            }
          >
            <Icon n="pencil" /> 修改對映
          </button>
        )}
      </div>
      <div className="scroll">
        <table className="tbl mapt">
          <thead>
            <tr>
              <th>Excel 欄位</th>
              <th>系統欄位</th>
              <th>狀態</th>
            </tr>
          </thead>
          <tbody>
            {sheet.header.map((h, i) => (
              <tr key={i}>
                <td>{h}</td>
                <td>
                  {isPersonal(h) ? (
                    <span className="muted">個資欄位，系統不保存</span>
                  ) : (
                    (t.fields.find((f) => f.key === map[i])?.label ?? <span className="muted">（不匯入）</span>)
                  )}
                </td>
                <td>
                  {!map[i] ? (
                    <span className="chip gy">略過</span>
                  ) : dup(i) ? (
                    <span className="chip red">欄位重複</span>
                  ) : (
                    <span className="chip mt">已對應</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3 style={{ marginTop: 26 }}>資料預覽與格式檢查</h3>
      {done ? (
        <div className="note blue">
          <Icon n="check" c="#28737d" />
          <div>
            已匯入 <b>{done.ok} 筆</b>
            {done.bad > 0 && `，${done.bad} 筆錯誤未匯入`}。
            <div style={{ marginTop: 8 }}>
              <button type="button" className="btn sm blue" onClick={() => nav(t.to)}>
                到{t.page}查看
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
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
          {warned > 0 && (
            <div className="note amb" style={{ marginBottom: 10 }}>
              <Icon n="info" c="#b7770f" />
              <div>
                有 <b>{warned} 筆會衝堂</b>，仍然可以匯入，匯入後再到行事曆調整。
              </div>
            </div>
          )}
          <div className="scroll">
            <table className="tbl tight">
              <thead>
                <tr>
                  <th>行數</th>
                  {t.fields.map((f) => (
                    <th key={f.key}>{f.label}</th>
                  ))}
                  <th>{t.notes ? '檢查結果' : '錯誤原因'}</th>
                </tr>
              </thead>
              <tbody>
                {checked.map((r) => (
                  <tr key={r.line} className={r.err ? 'err' : ''}>
                    <td className="nw">第 {r.line} 列</td>
                    {t.fields.map((f) => (
                      <td key={f.key}>
                        {r.v[f.key] || (
                          <span style={f.required ? { color: '#b83a2e' } : undefined}>
                            {f.required ? '（空白）' : '—'}
                          </span>
                        )}
                      </td>
                    ))}
                    {r.err || !notes ? (
                      <td style={{ color: '#b83a2e', fontWeight: 600 }}>{r.err}</td>
                    ) : (
                      <td style={{ color: '#1f6a73', fontWeight: 600 }}>
                        {notes.get(r.line)?.text}
                        {notes.get(r.line)?.warn && (
                          <small style={{ color: '#8a5a06', display: 'block' }}>{notes.get(r.line)?.warn}</small>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="small muted">
        電子郵件、電話、護照與居留證號碼不蒐集、不保存，檔案裡有這些欄位時會自動略過，不會上傳。
      </p>
      <div className="row" style={{ justifyContent: 'center', marginTop: 24, gap: 18 }}>
        <button type="button" className="btn big ol" onClick={() => file.current?.click()}>
          <Icon n="refresh" /> {done ? '匯入其他檔案' : '修正後重新匯入'}
        </button>
        <button
          type="button"
          className="btn big ok"
          disabled={busy || !!done || !good.length || d.locked}
          onClick={submit}
        >
          <Icon n="importFile" /> {done ? '已匯入完成' : busy ? '匯入中…' : `匯入正確資料（${good.length} 筆）`}
        </button>
      </div>
    </>
  )
}
