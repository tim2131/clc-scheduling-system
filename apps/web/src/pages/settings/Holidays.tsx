// 停課日：國定假日、颱風等，全中心共用。不補課，季別的結束日與週數不變
import { useState } from 'react'
import {
  datesIn,
  DAYS,
  holidaySchema,
  offClasses,
  offLocked,
  offTeachers,
  offTerms,
  offYear,
  type DayOff,
} from '@sched/shared'
import { api } from '../../lib/api'
import { parseYmd, slash } from '../../lib/date'
import { run, useData, usePatch } from '../../state/data'
import { FormBody } from '../../ui/FormBody'
import { Icon } from '../../ui/Icon'
import { confirmBox, openModal, toast } from '../../ui/store'
import { FieldError } from '../common'

type Res = { holidays: DayOff[]; told: number }

/** 2027/02/04–02/10 */
const range = (o: DayOff) =>
  slash(o.start) +
  (o.start === o.end ? '' : '–' + slash(o.start.slice(0, 4) === o.end.slice(0, 4) ? o.end.slice(5) : o.end))
const weekday = (day: string) => DAYS[(parseYmd(day).getDay() + 6) % 7]!

function HolidayForm({ o, onDone }: { o?: DayOff; onDone: (h: DayOff) => void }) {
  const d = useData()
  const patch = usePatch()
  const [v, setV] = useState({ start: o?.start ?? '', end: o?.end ?? '', name: o?.name ?? '', en: o?.en ?? '' })
  const [notify, setNotify] = useState(true)
  const [err, setErr] = useState<Record<string, string>>({})
  const set = (p: Partial<typeof v>) => {
    setV({ ...v, ...p })
    setErr({})
  }
  // 結束日期先跟著開始日期走，停好幾天時再改
  const setStart = (start: string) => set({ start, end: !v.end || v.end === v.start || v.end < start ? start : v.end })
  const ready = !!v.start && v.end >= v.start
  const n = ready ? offClasses(d.terms, d.courses, v).length : 0
  const t = ready ? offTeachers(d.terms, d.courses, v).length : 0
  const save = async () => {
    const r0 = holidaySchema.safeParse({ ...v, notify })
    if (!r0.success) {
      const e: Record<string, string> = {}
      for (const i of r0.error.issues) e[String(i.path[0])] ??= i.message
      setErr(e)
      return false
    }
    const hit = d.holidays.find((h) => h.id !== o?.id && h.start <= v.end && v.start <= h.end)
    if (hit) {
      setErr({ start: `日期和「${hit.name}」重疊，請調整` })
      return false
    }
    const r = await run(o ? api.put<Res>('/holidays/' + o.id, r0.data) : api.post<Res>('/holidays', r0.data), (m) =>
      setErr({ start: m }),
    )
    if (!r) return false
    patch.holidays(r.holidays)
    const { name } = r0.data
    toast(o ? `已更新停課日 ${name}` : r.told ? `已新增停課日，並通知 ${r.told} 位老師` : `已新增停課日 ${name}`)
    onDone(r.holidays.find((h) => h.start === v.start)!)
    return true
  }
  const text = (k: 'name' | 'en', label: string, max: number, ph: string) => (
    <div>
      <label htmlFor={'of-' + k}>{label}</label>
      <input
        className={'in' + (err[k] ? ' bad' : '')}
        id={'of-' + k}
        maxLength={max}
        placeholder={ph}
        value={v[k]}
        onChange={(e) => set({ [k]: e.target.value })}
      />
    </div>
  )
  return (
    <FormBody onSave={save} saveText={o ? '儲存' : '新增停課日'}>
      <div className="trf">
        <div>
          <label htmlFor="of-start">開始日期</label>
          <input
            className={'in' + (err.start ? ' bad' : '')}
            type="date"
            id="of-start"
            value={v.start}
            onChange={(e) => setStart(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="of-end">結束日期</label>
          <input
            className={'in' + (err.end ? ' bad' : '')}
            type="date"
            id="of-end"
            value={v.end}
            onChange={(e) => set({ end: e.target.value })}
          />
        </div>
        {text('name', '停課原因', 20, '例如：颱風')}
        {text('en', '英文名稱', 60, '選填，例如：Typhoon')}
      </div>
      <FieldError msg={err.start || err.end || err.name || err.en} />
      <div className="note blue" style={{ margin: '16px 0 14px' }}>
        <Icon n="info" c="#4a5b66" />
        <div>
          {!ready
            ? '只停一天時，結束日期和開始日期相同。'
            : n
              ? `共 ${n} 堂課停課，${t} 位老師有課。不補課，季別的結束日不變。`
              : '這段期間沒有課程，不影響課表。'}
        </div>
      </div>
      <label className="cb">
        <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> 通知當天有課的老師
      </label>
    </FormBody>
  )
}

export function HolidayTable({ year, onYear }: { year: string; onYear: (y: string) => void }) {
  const d = useData()
  const patch = usePatch()
  const list = d.holidays.filter((o) => year === 'all' || offYear(d.terms, o) === Number(year))
  const open = (o?: DayOff) =>
    openModal({
      title: o ? '編輯停課日' : '新增停課日',
      cls: 'mid',
      raw: true,
      // 存好後切到那個年度，看得到剛剛改的那一筆
      body: <HolidayForm o={o} onDone={(h) => year !== 'all' && onYear(String(offYear(d.terms, h)))} />,
    })
  const del = async (o: DayOff) => {
    const n = o.end >= d.today ? offTeachers(d.terms, d.courses, o).length : 0
    const ok = await confirmBox({
      title: '刪除停課日',
      kind: 'danger',
      okText: '確認刪除',
      msg: `確定要刪除「${o.name}」（${range(o)}）？刪除後，當天恢復上課${n ? `，並通知 ${n} 位老師` : ''}。`,
    })
    if (!ok) return
    const r = await run(api.del<Res>('/holidays/' + o.id, {}))
    if (!r) return
    patch.holidays(r.holidays)
    toast(`已刪除停課日 ${o.name}`)
  }
  return (
    <section className="offs">
      <div className="offhd">
        <div>
          <h3>停課日</h3>
          <p className="muted">停課當天行事曆不顯示課程；不補課，季別的結束日和週數不變。</p>
        </div>
        <button type="button" className="btn tb ok" id="offNew" onClick={() => open()}>
          <Icon n="plus" /> 新增停課日
        </button>
      </div>
      {list.length ? (
        <div className="scroll">
          <table className="tbl z offtb">
            <thead>
              <tr>
                <th>日期</th>
                <th>原因</th>
                <th>季別</th>
                <th>停課堂數</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {list.map((o) => {
                const terms = offTerms(d.terms, o)
                const n = offClasses(d.terms, d.courses, o).length
                return (
                  <tr key={o.id}>
                    <td>
                      <b className="nw">{range(o)}</b>{' '}
                      <span className="muted nw">
                        {o.start === o.end ? weekday(o.start) : `共 ${datesIn(o).length} 天`}
                      </span>
                    </td>
                    <td>{o.name}</td>
                    <td>
                      {terms.length ? (
                        terms.map((t) => (
                          <div key={t.id} className="nw">
                            {t.id}
                          </div>
                        ))
                      ) : (
                        <span className="muted">不在上課期間</span>
                      )}
                    </td>
                    <td>{n ? `${n} 堂` : <span className="muted">—</span>}</td>
                    <td>
                      <div className="ops">
                        {offLocked(d.terms, o, d.today) ? (
                          <span className="muted">—</span>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="btn xs vw"
                              aria-label={o.name + ' 編輯'}
                              onClick={() => open(o)}
                            >
                              <Icon n="pencil" /> 編輯
                            </button>
                            <button
                              type="button"
                              className="btn xs dl"
                              aria-label={o.name + ' 刪除'}
                              onClick={() => del(o)}
                            >
                              <Icon n="trash" /> 刪除
                            </button>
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
      ) : (
        <p className="muted">這個年度還沒有停課日。</p>
      )}
      <p className="muted offnt">
        新增年度時會自動帶入日期固定的國定假日。春節、兒童節與清明節、端午節、中秋節每年日期不同，請依政府公告新增。
      </p>
    </section>
  )
}
