// 季別行事曆：新增年度、遊學團梯次與團別、修改日期、刪除空的季別、示範用的模擬日期
import { useState } from 'react'
import {
  addDays,
  datesError,
  lastYear,
  PROGRAMS,
  termDateError,
  termStatus,
  weeksOf,
  yearDraft,
  yearError,
  type DayOff,
  type Term,
  type TermDates,
  type TermStatus,
} from '@sched/shared'
import { api } from '../../lib/api'
import { slash } from '../../lib/date'
import { run, useData, usePatch } from '../../state/data'
import { FormBody } from '../../ui/FormBody'
import { Icon } from '../../ui/Icon'
import { closeModal, confirmBox, openModal, toast } from '../../ui/store'
import { FieldError, Options } from '../common'
import { HolidayTable } from './Holidays'

type Dates = { start: string; end: string; weeks: number }
type TermsRes = { terms: Term[]; holidays: DayOff[]; today: string; dayShift: number }

const PILL: Record<TermStatus, string> = {
  本季: 'p-ok',
  進行中: 'p-ok',
  下一季: 'p-blue',
  未開課: 'p-amb',
  已結束: 'p-draft',
}

/** 送出季別的修改；本季因此改變時整份資料重新載入 */
export function useTermApi() {
  const d = useData()
  const patch = usePatch()
  return async (p: Promise<TermsRes>, msg: string | ((r: TermsRes) => string), reload?: { view: string }) => {
    const r = await run(p)
    if (!r) return false
    await patch.calendar(r, d.base.id, reload)
    toast(typeof msg === 'string' ? msg : msg(r))
    return true
  }
}

/** 開課日、結束日、週數；改日期時週數自動換算 */
function DateFields({ v, set, bad }: { v: Dates; set: (p: Partial<Dates>) => void; bad?: boolean }) {
  const day = (k: 'start' | 'end', value: string) => {
    const n = { ...v, [k]: value }
    set({ [k]: value, ...(n.start && n.end > n.start ? { weeks: weeksOf(n.start, n.end) } : {}) })
  }
  const cls = 'in' + (bad ? ' bad' : '')
  return (
    <>
      <div>
        <label htmlFor="tfStart">開課日</label>
        <input
          className={cls}
          type="date"
          id="tfStart"
          value={v.start}
          onChange={(e) => day('start', e.target.value)}
        />
      </div>
      <div>
        <label htmlFor="tfEnd">結束日</label>
        <input className={cls} type="date" id="tfEnd" value={v.end} onChange={(e) => day('end', e.target.value)} />
      </div>
      <div>
        <label htmlFor="tfWeeks">週數</label>
        <input
          className={cls}
          type="number"
          id="tfWeeks"
          min={1}
          max={20}
          value={v.weeks || ''}
          onChange={(e) => set({ weeks: Number(e.target.value) })}
        />
      </div>
    </>
  )
}

function DateForm({ t }: { t: Term }) {
  const d = useData()
  const send = useTermApi()
  const [v, setV] = useState<Dates>({ start: t.start, end: t.end, weeks: t.weeks })
  const [err, setErr] = useState('')
  const save = async () => {
    const e = termDateError(d.terms, { id: t.id, ...v })
    setErr(e)
    if (e) return false
    return send(api.patch('/terms/' + encodeURIComponent(t.id), v), `已更新${t.id}的日期`)
  }
  return (
    <FormBody onSave={save} saveText="儲存日期">
      <div className="trf">
        <div>
          <span>類別</span>
          <b>{PROGRAMS[t.program].label}</b>
        </div>
        <DateFields
          v={v}
          bad={!!err}
          set={(p) => {
            setV({ ...v, ...p })
            setErr('')
          }}
        />
      </div>
      <FieldError msg={err} />
      <div className="note blue" style={{ marginTop: 16 }}>
        <Icon n="info" c="#4a5b66" />
        <div>儲存後，行事曆、重複課程和衝堂檢查會跟著更新。</div>
      </div>
    </FormBody>
  )
}

/** 新增年度：一次帶出四季班與暑期短期班，勾選要新增的，日期可以先改 */
function YearForm({ onDone }: { onDone: (year: number) => void }) {
  const d = useData()
  const send = useTermApi()
  const last = lastYear(d.terms)
  const [year, setYear] = useState(last + 1)
  const [rows, setRows] = useState(() => yearDraft(d.terms, last + 1).map((r) => ({ ...r, on: true })))
  const [err, setErr] = useState<[string, string] | null>(null)
  const late = year > last + 1
  const stop = late
    ? `請依序新增，下一個要新增的年度是 ${last + 1}。`
    : !(year >= 2020)
      ? '請輸入正確的年度。'
      : !rows.length
        ? `${year} 年度的季別都已經建立了。`
        : ''
  const pick = (y: number) => {
    setYear(y)
    setErr(null)
    setRows(y >= 2020 && y <= last + 1 ? yearDraft(d.terms, y).map((r) => ({ ...r, on: true })) : [])
  }
  const edit = (i: number, p: Partial<(typeof rows)[number]>) => {
    setErr(null)
    setRows(
      rows.map((r, j) => {
        if (j !== i) return r
        const n = { ...r, ...p }
        if ((p.start || p.end) && n.start && n.end > n.start) n.weeks = weeksOf(n.start, n.end)
        return n
      }),
    )
  }
  const save = async () => {
    const list: TermDates[] = rows.filter((r) => r.on).map(({ id, start, end, weeks }) => ({ id, start, end, weeks }))
    const e = yearError(d.terms, year, list)
    setErr(e)
    if (e) return false
    const ok = await send(
      api.post('/terms/year', { year, terms: list }),
      (r) => `已新增 ${year} 年度，共 ${list.length} 個季別、${r.holidays.length - d.holidays.length} 個停課日`,
    )
    if (ok) onDone(year)
    return ok
  }
  return (
    <FormBody onSave={save} saveText="新增年度" disabled={!!stop}>
      <div className="yr1">
        <div className="fld">
          <label htmlFor="yrY">年度（西元）：</label>
          <input
            className="in"
            type="number"
            id="yrY"
            value={year || ''}
            min={2020}
            max={2099}
            onChange={(e) => pick(Number(e.target.value))}
          />
        </div>
        <p className="muted">
          冬季班跨年，前一年 12 月開課的算在新的年度，例如 {last} 年 12 月開課的是「{last + 1}冬季班」。
        </p>
      </div>
      {stop ? (
        <div className="note red">
          <Icon n="excl" c="#b83a2e" />
          <div>{stop}</div>
        </div>
      ) : (
        <div className="yrt" role="table" aria-label="要新增的季別">
          <div className="yrh" role="row">
            {['新增', '季別', '開課日', '結束日', '週數'].map((h) => (
              <span key={h} role="columnheader">
                {h}
              </span>
            ))}
          </div>
          {rows.map((r, i) => {
            const bad = err?.[0] === r.id ? ' bad' : ''
            return (
              <div key={r.id} role="row" className={r.on ? undefined : 'off'}>
                <label className="yrn">
                  <input type="checkbox" checked={r.on} onChange={(e) => edit(i, { on: e.target.checked })} />
                  <b>{r.id}</b>
                </label>
                <label data-l="開課日">
                  <input
                    className={'in' + bad}
                    type="date"
                    aria-label={r.id + ' 開課日'}
                    disabled={!r.on}
                    value={r.start}
                    onChange={(e) => edit(i, { start: e.target.value })}
                  />
                </label>
                <label data-l="結束日">
                  <input
                    className={'in' + bad}
                    type="date"
                    aria-label={r.id + ' 結束日'}
                    disabled={!r.on}
                    value={r.end}
                    onChange={(e) => edit(i, { end: e.target.value })}
                  />
                </label>
                <label data-l="週數">
                  <input
                    className="in"
                    type="number"
                    min={1}
                    max={20}
                    aria-label={r.id + ' 週數'}
                    disabled={!r.on}
                    value={r.weeks || ''}
                    onChange={(e) => edit(i, { weeks: Number(e.target.value) })}
                  />
                </label>
              </div>
            )
          })}
        </div>
      )}
      <FieldError msg={err?.[1] ?? ''} />
      <div className="note blue" style={{ marginTop: 16 }}>
        <Icon n="info" c="#4a5b66" />
        <div>
          日期先照前一年同一季往後推 52
          週帶入，請依公告修改。遊學團時間不固定，請用「新增遊學團」另外新增。日期固定的國定假日會一起加入停課日。
        </div>
      </div>
    </FormBody>
  )
}
export const openYearAdd = (onDone: (year: number) => void = () => {}) =>
  openModal({ title: '新增年度', cls: 'mid', raw: true, body: <YearForm onDone={onDone} /> })

/** 遊學團：梯次名稱、日期與團別；已經有學生的團別可以改名，不能移除 */
function TourForm({ t, used, onDone }: { t?: Term; used: Record<string, number>; onDone: (id: string) => void }) {
  const d = useData()
  const send = useTermApi()
  const [v, setV] = useState(() => {
    // 新的一梯先帶四週後的週一，上四週
    const next = addDays(d.today, 28)
    const start = addDays(next, -((new Date(next + 'T00:00:00Z').getUTCDay() + 6) % 7))
    return t
      ? { name: t.id, en: t.en, start: t.start, end: t.end, weeks: t.weeks }
      : { name: '', en: '', start, end: addDays(start, 25), weeks: 4 }
  })
  const [groups, setGroups] = useState<{ name: string; en: string; old?: string }[]>(
    t ? t.groups.map((g) => ({ ...g, old: g.name })) : [{ name: '', en: '' }],
  )
  const [err, setErr] = useState('')
  const [at, setAt] = useState('')
  const set = (p: Partial<typeof v>) => {
    setV({ ...v, ...p })
    setErr('')
  }
  const edit = (i: number, p: Partial<(typeof groups)[number]>) => {
    setGroups(groups.map((g, j) => (j === i ? { ...g, ...p } : g)))
    setErr('')
  }
  const count = (g: { old?: string }) => (g.old ? (used[g.old] ?? 0) : 0)
  const save = async () => {
    const name = v.name.trim()
    const list = groups.map((g) => ({ ...g, name: g.name.trim(), en: g.en.trim() })).filter((g) => g.name || count(g))
    const fail = (where: string, msg: string) => {
      setAt(where)
      setErr(msg)
      return false
    }
    if (!name) return fail('name', '請輸入梯次名稱')
    if (d.terms.some((x) => x.id === name && x.id !== t?.id)) return fail('name', `「${name}」已經有了，請換一個名稱`)
    const e = datesError(v)
    if (e) return fail('date', e)
    if (!list.length) return fail('group', '請至少輸入一個團別')
    if (list.some((g) => !g.name)) return fail('group', '已經有學生的團別不能空白')
    if (new Set(list.map((g) => g.name)).size < list.length) return fail('group', '團別名稱重複，請修改')
    const body = { ...v, name, en: v.en.trim(), groups: list }
    const ok = t
      ? await send(
          api.put('/terms/tour/' + encodeURIComponent(t.id), body),
          `已更新${name}`,
          // 團別可能改名，學生名單要重新拿
          { view: d.term === t.id ? name : d.term },
        )
      : await send(api.post('/terms/tour', body), `已新增遊學團 ${name}`)
    if (ok) onDone(name)
    return ok
  }
  return (
    <FormBody onSave={save} saveText={t ? '儲存' : '新增遊學團'}>
      <div className="trf">
        <div>
          <label htmlFor="toN">梯次名稱</label>
          <input
            className={'in' + (err && at === 'name' ? ' bad' : '')}
            id="toN"
            maxLength={24}
            placeholder="例如：2027春季遊學團"
            value={v.name}
            onChange={(e) => set({ name: e.target.value })}
          />
        </div>
        <div>
          <label htmlFor="toE">英文名稱</label>
          <input
            className="in"
            id="toE"
            maxLength={60}
            placeholder="選填，例如：Spring 2027 Study Tour"
            value={v.en}
            onChange={(e) => set({ en: e.target.value })}
          />
        </div>
        <DateFields v={v} set={set} bad={!!err && at === 'date'} />
      </div>
      <h3 style={{ margin: '20px 0 6px' }}>團別</h3>
      <p className="muted" style={{ margin: '0 0 10px' }}>
        遊學團不分級，學生以團為單位編班。
      </p>
      <div className="tog">
        {groups.map((g, i) => {
          const n = count(g)
          return (
            <div key={i} className="tor">
              <input
                className={'in' + (err && at === 'group' ? ' bad' : '')}
                maxLength={16}
                placeholder="例如：京都研習團"
                aria-label={`團別 ${i + 1}`}
                value={g.name}
                onChange={(e) => edit(i, { name: e.target.value })}
              />
              <input
                className="in"
                maxLength={60}
                placeholder="英文名稱（選填）"
                aria-label={`團別 ${i + 1} 英文名稱`}
                value={g.en}
                onChange={(e) => edit(i, { en: e.target.value })}
              />
              <span className="tox">
                {n ? (
                  <span className="muted nw">{n} 位學生</span>
                ) : (
                  groups.length > 1 && (
                    <button
                      type="button"
                      className="btn xs dl"
                      aria-label={`移除團別 ${i + 1}`}
                      onClick={() => setGroups(groups.filter((_, j) => j !== i))}
                    >
                      <Icon n="trash" /> 移除
                    </button>
                  )
                )}
              </span>
            </div>
          )
        })}
      </div>
      <button
        type="button"
        className="btn sm ol2"
        disabled={groups.length >= 20}
        onClick={() => setGroups([...groups, { name: '', en: '' }])}
      >
        <Icon n="plus" /> 新增一團
      </button>
      <FieldError msg={err} />
    </FormBody>
  )
}
/** used：每一團目前有幾位學生 */
export const openTour = (t?: Term, used: Record<string, number> = {}, onDone: (id: string) => void = () => {}) =>
  openModal({
    title: t ? `編輯遊學團 - ${t.id}` : '新增遊學團',
    cls: 'mid',
    raw: true,
    body: <TourForm t={t} used={used} onDone={onDone} />,
  })

/** 示範用：直接跳到某一天，看換季的效果 */
function ClockForm() {
  const d = useData()
  const send = useTermApi()
  const [date, setDate] = useState(d.today)
  const days = d.termsOf('reg').filter((t) => t.start >= '2026-12-01')
  const go = (v: string | null) =>
    send(api.post('/terms/clock', { date: v }), v ? `目前日期改為 ${slash(v)}` : '已回到實際日期')
  return (
    <FormBody onSave={() => go(date)} saveText="套用" saveIcon="check" disabled={!date}>
      <div className="fld">
        <label htmlFor="smD">今天日期：</label>
        <input className="in" type="date" id="smD" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      <p className="muted" style={{ margin: '16px 0 8px' }}>
        或直接跳到某一季的開課日：
      </p>
      <div className="simq">
        {days.map((t) => (
          <button
            key={t.id}
            type="button"
            className={'btn sm ' + (t.start === date ? 'pri' : 'ol2')}
            aria-pressed={t.start === date}
            onClick={() => setDate(t.start)}
          >
            {t.id}
          </button>
        ))}
      </div>
      {d.dayShift !== 0 && (
        <button
          type="button"
          className="btn sm ol"
          style={{ marginTop: 16 }}
          onClick={async () => {
            if (await go(null)) closeModal()
          }}
        >
          <Icon n="refresh" /> 回到實際日期
        </button>
      )}
    </FormBody>
  )
}

export function TermsTab() {
  const d = useData()
  const send = useTermApi()
  const years = [...new Set(d.terms.map((t) => t.year))].sort((a, b) => b - a)
  const [year, setYear] = useState(String(d.base.year))
  const rows = d.terms.filter((t) => year === 'all' || t.year === Number(year))
  const courses = (id: string) => d.courses.filter((c) => c.term === id).length
  const del = async (t: Term) => {
    const ok = await confirmBox({
      title: '刪除季別',
      kind: 'danger',
      okText: '確認刪除',
      msg: `確定要刪除「${t.id}」？這一季還沒有課程和學生。`,
    })
    if (!ok) return
    await send(
      api.del('/terms/' + encodeURIComponent(t.id), {}),
      `已刪除季別 ${t.id}`,
      d.term === t.id ? { view: '' } : undefined,
    )
  }
  return (
    <>
      <div className="seatop">
        <div className="fld">
          <label htmlFor="seaY">年度：</label>
          <select className="in" id="seaY" value={year} onChange={(e) => setYear(e.target.value)}>
            <Options items={[...years.map((y) => [String(y), `${y} 年度`] as const), ['all', '全部年度'] as const]} />
          </select>
        </div>
        <div className="seabt">
          <button type="button" className="btn tb ok" onClick={() => openYearAdd((y) => setYear(String(y)))}>
            <Icon n="plus" /> 新增年度
          </button>
          <button type="button" className="btn tb ol2" onClick={() => openTour(undefined, {}, () => setYear('all'))}>
            <Icon n="plus" /> 新增遊學團
          </button>
        </div>
      </div>
      <p className="muted" style={{ margin: '0 0 14px' }}>
        開課日到了，系統會自動換成新的一季，前一季只能查看。日期有調整時按「編輯」修改，行事曆、重複課程與衝堂檢查都會跟著更新。
      </p>
      <div className="scroll">
        <table className="tbl z nw seatb">
          <thead>
            <tr>
              <th>季別</th>
              <th>類別</th>
              <th>開課日</th>
              <th>結束日</th>
              <th>週數</th>
              <th>狀態</th>
              <th>課程數</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => {
              const st = termStatus(d.terms, t, d.today)
              const n = courses(t.id)
              return (
                <tr key={t.id}>
                  <td>
                    <b>{t.id}</b>
                  </td>
                  <td>{PROGRAMS[t.program].label}</td>
                  <td>{slash(t.start)}</td>
                  <td>{slash(t.end)}</td>
                  <td>{t.weeks} 週</td>
                  <td>
                    <span className={'pill ' + PILL[st]} data-en={st === '下一季' ? 'Next' : undefined}>
                      {st}
                    </span>
                  </td>
                  <td>{n ? `${n} 門` : <span className="muted">尚未排課</span>}</td>
                  <td>
                    <div className="ops">
                      {st === '已結束' ? (
                        <span className="muted">—</span>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="btn xs vw"
                            aria-label={t.id + ' 編輯'}
                            onClick={() =>
                              t.program === 'tour'
                                ? openTour(t, d.groupsOf(t.id))
                                : openModal({
                                    title: `編輯日期 - ${t.id}`,
                                    cls: 'sm',
                                    raw: true,
                                    body: <DateForm t={t} />,
                                  })
                            }
                          >
                            <Icon n="pencil" /> 編輯
                          </button>
                          {!n && !d.headcount(t.id) && st !== '本季' && (
                            <button
                              type="button"
                              className="btn xs dl"
                              aria-label={t.id + ' 刪除'}
                              onClick={() => del(t)}
                            >
                              <Icon n="trash" /> 刪除
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <HolidayTable year={year} onYear={setYear} />
      <div className="seasim">
        <span>
          <Icon n="calendar" c="#4a5b66" /> 示範環境目前日期：<b>{slash(d.today)}</b>
        </span>
        <button
          type="button"
          className="btn sm ol"
          onClick={() => openModal({ title: '模擬日期（示範用）', cls: 'sm', raw: true, body: <ClockForm /> })}
        >
          模擬日期
        </button>
        <small className="muted">只影響你自己的示範環境，用來看換季的效果；正式系統依實際日期自動換季。</small>
      </div>
    </>
  )
}
