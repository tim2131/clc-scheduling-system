import { useState } from 'react'
import {
  DAYS,
  EQUIPMENT,
  hl2,
  HOURS,
  hs,
  overlap,
  roomSchema,
  weeklyHours,
  type Course,
  type Room,
} from '@sched/shared'
import { api } from '../../lib/api'
import { downloadXlsx } from '../../lib/export'
import { run, useData, usePatch, type Data } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { closeModal, confirmBox, openModal, toast } from '../../ui/store'
import { openExportPreview } from '../calendar/CourseView'
import { FieldError, Options } from '../common'
import { FilterPanel } from '../courses/CoursesPage'

const WEEK_HOURS = 50 // 每日開放 10 小時、週一至週五
/** 教室是各課程類別共用的：同一段期間其他類別的課也算進來 */
const inUse = (d: Data): Course[] => [...d.list, ...d.others]
const roomUse = (d: Data, r: Room) =>
  inUse(d)
    .filter((c) => c.room === r.id)
    .reduce((a, c) => a + weeklyHours(c), 0)
/** 表頭用的簡短設備名稱 */
const EQUIP_SHORT: Record<string, string> = {
  多媒體設備: '多媒體',
  投影機: '投影機',
  '電腦/筆電': '電腦',
  白板: '白板',
  錄音設備: '錄音',
}
const useColor = (pct: number) => (pct > 70 ? '#d35014' : pct > 40 ? '#28737d' : '#8fbfb8')

function RoomForm({ room }: { room?: Room }) {
  const patch = usePatch()
  const [r, setR] = useState<Room>(
    room ?? {
      id: '',
      name: '',
      cap: 20,
      bld: '本部校區 教學大樓 3F',
      eq: [],
      open: '週一至週五 08:00–18:00',
      st: '正常',
    },
  )
  const [err, setErr] = useState<Record<string, string>>({})
  const save = async () => {
    const v = roomSchema.safeParse({ ...r, name: r.name || r.id + ' 教室' })
    if (!v.success) {
      const e: Record<string, string> = {}
      for (const i of v.error.issues) e[String(i.path[0])] ??= i.message
      return setErr(e)
    }
    if (room) {
      const { id: _id, ...body } = v.data
      const res = await run(api.patch<{ room: Room }>('/rooms/' + room.id, body))
      if (!res) return
      patch.room(res.room)
    } else {
      const res = await run(api.post<{ rooms: Room[] }>('/rooms', v.data), (m) => setErr({ id: m }))
      if (!res) return
      patch.rooms(res.rooms)
    }
    closeModal()
    toast('教室資料已儲存')
  }
  const fld = (k: 'name' | 'id' | 'bld' | 'open', label: string, ro = false) => (
    <div className="fld">
      <label htmlFor={'re-' + k}>{label}：</label>
      <input
        className={'in' + (err[k] ? ' bad' : '')}
        id={'re-' + k}
        value={r[k]}
        readOnly={ro}
        maxLength={48}
        onChange={(e) => setR({ ...r, [k]: e.target.value })}
      />
      <FieldError msg={err[k]} />
    </div>
  )
  return (
    <>
      <div className="mb">
        <div className="grid2">
          {fld('name', '教室名稱')}
          {fld('id', '教室編號', !!room)}
          <div className="fld">
            <label htmlFor="reC">容納人數：</label>
            <input
              className="in"
              id="reC"
              type="number"
              min={1}
              max={200}
              value={r.cap}
              onChange={(e) => setR({ ...r, cap: Math.max(1, Math.min(200, Number(e.target.value) || 1)) })}
            />
          </div>
          {fld('bld', '地點／大樓')}
          {fld('open', '開放使用時段')}
          <div className="fld">
            <label htmlFor="reSt">維護狀態：</label>
            <select
              className="in"
              id="reSt"
              value={r.st}
              onChange={(e) => setR({ ...r, st: e.target.value as Room['st'] })}
            >
              <Options items={['正常', '維護中', '停用']} />
            </select>
          </div>
        </div>
        <label className="lab" style={{ marginTop: 16 }}>
          設備清單：
        </label>
        <div className="cbrow">
          {EQUIPMENT.map((e) => (
            <label className="cb" key={e}>
              <input
                type="checkbox"
                checked={r.eq.includes(e)}
                onChange={(ev) => setR({ ...r, eq: ev.target.checked ? [...r.eq, e] : r.eq.filter((x) => x !== e) })}
              />
              {e}
            </label>
          ))}
        </div>
      </div>
      <div className="mf">
        <button className="btn big ok" id="reS" onClick={save}>
          <Icon n="save" /> 儲存
        </button>
        <button className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回取消
        </button>
      </div>
    </>
  )
}

function UsageBody() {
  const d = useData()
  const all = inUse(d)
  const rows = d.rooms
    .map((r) => {
      const per = [1, 2, 3, 4, 5, 6, 7].map((day) =>
        all.filter((c) => c.room === r.id && c.days.includes(day)).reduce((a, c) => a + c.dur, 0),
      )
      const tot = per.reduce((a, b) => a + b, 0)
      return { r, per, tot, pct: Math.round((tot / WEEK_HOURS) * 100) }
    })
    .sort((a, b) => b.pct - a.pct)
  const col = (v: number) => (v === 0 ? '#fff' : v <= 1 ? '#e3efee' : v <= 3 ? '#8fbfb8' : '#28737d')
  const low = rows.filter((x) => x.r.st === '正常').slice(-1)[0]
  return (
    <>
      <div className="mb">
        <div className="row" style={{ marginBottom: 12 }}>
          <span className="chip gy">{d.term}</span>
          <span className="small muted">以每日開放 10 小時、週一至週五 50 小時為基準計算</span>
        </div>
        <h3>使用率排行</h3>
        {rows.map((x) => (
          <div
            key={x.r.id}
            className="tl2"
            style={{ gridTemplateColumns: '110px minmax(0,1fr) 120px', marginBottom: 8 }}
          >
            <b>{x.r.name}</b>
            <div className="bar" style={{ height: 14 }}>
              <i style={{ width: Math.min(100, x.pct) + '%', background: useColor(x.pct) }} />
            </div>
            <span className="small">
              {x.tot} 小時（{x.pct}%）
            </span>
          </div>
        ))}
        <h3 style={{ marginTop: 22 }}>每日排課時數</h3>
        <div className="scroll">
          <table className="tbl c nw">
            <thead>
              <tr>
                <th style={{ textAlign: 'left' }}>教室</th>
                {DAYS.map((x) => (
                  <th key={x}>{x}</th>
                ))}
                <th>合計</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.r.id}>
                  <td style={{ textAlign: 'left' }}>
                    <b>{x.r.name}</b>
                  </td>
                  {x.per.map((v, i) => (
                    <td key={i} style={{ background: col(v), color: v > 3 ? '#fff' : 'inherit' }}>
                      {v || '—'}
                    </td>
                  ))}
                  <td>
                    <b>{x.tot}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {low && (
          <div className="note blue" style={{ marginTop: 14 }}>
            <Icon n="info" c="#4a5b66" />
            <div>低使用率且狀態正常的教室（例如 {low.r.name}）可優先安排新開班；高使用率教室建議避免再加排。</div>
          </div>
        )}
      </div>
      <div className="mf">
        <button
          className="btn big blue"
          id="ruX"
          onClick={async () => {
            await downloadXlsx(
              '教室使用率分析',
              ['教室', ...DAYS, '合計（小時）', '使用率'],
              rows.map((x) => [x.r.name, ...x.per, x.tot, x.pct + '%']),
            )
            toast('教室使用率分析.xlsx 已下載')
          }}
        >
          <Icon n="excel" /> 匯出 Excel
        </button>
        <button className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回
        </button>
      </div>
    </>
  )
}

export default function RoomsPage() {
  const d = useData()
  const patch = usePatch()
  const empty = { cap: '0', eq: '全部', day: '', hr: '' }
  const [draft, setDraft] = useState(empty)
  const [f, setF] = useState(empty)
  const l = d.rooms.filter((r) => r.cap >= Number(f.cap) && (f.eq === '全部' || r.eq.includes(f.eq)))
  const cur = inUse(d)
  const free =
    f.day && f.hr
      ? d.rooms.filter(
          (r) =>
            r.st === '正常' &&
            !cur.some((c) => c.room === r.id && overlap(c, { days: [Number(f.day)], start: Number(f.hr), dur: 1 })),
        )
      : null

  const toggle = async (r: Room) => {
    const next = r.st === '停用' ? '啟用' : '停用'
    const used = cur.some((c) => c.room === r.id)
    const ok = await confirmBox({
      title: next + '教室',
      okText: next === '停用' ? '確認停用' : '確認啟用',
      msg:
        next === '停用'
          ? used
            ? `${r.name} 本季仍有排課，停用後排課時不會再出現，既有課程不受影響。`
            : `${r.name} 停用後，排課時不會再出現。`
          : `${r.name} 啟用後，排課時可以再選這間教室。`,
    })
    if (!ok) return
    const res = await run(api.patch<{ room: Room }>('/rooms/' + r.id, { st: next === '停用' ? '停用' : '正常' }))
    if (!res) return
    patch.room(res.room)
    toast(next === '停用' ? `${r.name} 已停用` : `${r.name} 已啟用`)
  }

  return (
    <>
      <FilterPanel
        title="教室篩選與空缺查詢"
        onApply={() => setF(draft)}
        onClear={() => {
          setDraft(empty)
          setF(empty)
        }}
        fields={[
          [
            '人數上限',
            <select
              className="in"
              id="rfCap"
              value={draft.cap}
              onChange={(e) => setDraft({ ...draft, cap: e.target.value })}
            >
              <Options
                items={[
                  ['0', '不限'],
                  ['15', '15 人以上'],
                  ['20', '20 人以上'],
                  ['25', '25 人'],
                ]}
              />
            </select>,
          ],
          [
            '教室設備需求',
            <select
              className="in"
              id="rfEq"
              value={draft.eq}
              onChange={(e) => setDraft({ ...draft, eq: e.target.value })}
            >
              <Options items={['全部', ...EQUIPMENT]} />
            </select>,
          ],
          [
            '空缺查詢：星期',
            <select
              className="in"
              id="rfD"
              value={draft.day}
              onChange={(e) => setDraft({ ...draft, day: e.target.value })}
            >
              <Options placeholder="請選擇" items={DAYS.map((x, i) => [String(i + 1), x] as const)} />
            </select>,
          ],
          [
            '空缺查詢：時段',
            <select
              className="in"
              id="rfH"
              value={draft.hr}
              onChange={(e) => setDraft({ ...draft, hr: e.target.value })}
            >
              <Options placeholder="請選擇" items={HOURS.slice(0, -1).map((h) => [String(h), hl2(h)] as const)} />
            </select>,
          ],
        ]}
      />
      {free && (
        <div className="panel">
          <h2>
            {DAYS[Number(f.day) - 1]} {hl2(Number(f.hr))} 可用教室（{free.length} 間）
          </h2>
          <div className="row">
            {free.length ? (
              free.map((r) => (
                <span key={r.id} className="chip mt" style={{ fontSize: 15 }}>
                  <Icon n="school" c="#28737d" /> {r.name}・{r.cap}人
                </span>
              ))
            ) : (
              <span className="muted">此時段無空教室</span>
            )}
          </div>
        </div>
      )}
      {(f.day && !f.hr) || (!f.day && f.hr) ? (
        <div className="note" style={{ marginBottom: 20 }}>
          <Icon n="info" c="#28737d" />
          <div>空缺查詢需要同時選擇星期與時段。</div>
        </div>
      ) : null}
      <div className="panel">
        <div className="row" style={{ marginBottom: 16 }}>
          <button
            className="btn sm lime"
            id="rAdd"
            onClick={() => openModal({ title: '新增教室', raw: true, body: <RoomForm /> })}
          >
            <Icon n="plus" /> 新增教室
          </button>
          <button
            className="btn sm blue"
            id="rExp"
            onClick={() => openExportPreview('教室分配表', 'Excel', d.list, 'room')}
          >
            <Icon n="export" /> 匯出教室分配表
          </button>
          <button
            className="btn sm ol"
            style={{ minWidth: 0 }}
            id="rUse"
            onClick={() => openModal({ title: '教室使用率分析', cls: 'lg', raw: true, body: <UsageBody /> })}
          >
            <Icon n="chart" /> 使用率分析
          </button>
        </div>
        <div className="scroll">
          <table className="tbl z rmtbl ctbl">
            <thead>
              <tr>
                <th rowSpan={2}>教室名稱</th>
                <th rowSpan={2}>編號</th>
                <th rowSpan={2} className="ctr">
                  容納人數
                </th>
                <th rowSpan={2}>地點／大樓</th>
                <th colSpan={EQUIPMENT.length} className="eqh">
                  設備清單
                </th>
                <th rowSpan={2}>開放使用時段</th>
                <th rowSpan={2}>維護狀態</th>
                <th rowSpan={2}>本週使用率</th>
                <th rowSpan={2}>操作</th>
              </tr>
              <tr className="eqr">
                {EQUIPMENT.map((e) => (
                  <th key={e} className="eqc">
                    {EQUIP_SHORT[e]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {l.map((r) => {
                const u = roomUse(d, r)
                const pct = Math.round((u / WEEK_HOURS) * 100)
                return (
                  <tr key={r.id}>
                    <td className="ttl">
                      <b>{r.name}</b>
                    </td>
                    <td className="c-id" data-l="編號">
                      {r.id}
                    </td>
                    <td className="ctr" data-l="容納人數">
                      {r.cap}
                    </td>
                    <td className="c-loc" data-l="地點">
                      {r.bld}
                    </td>
                    {EQUIPMENT.map((e, i) => (
                      <td key={e} className={'eqc' + (i ? '' : ' f')}>
                        {r.eq.includes(e) ? (
                          <span className="eqy" title={e} role="img" aria-label={'有' + e}>
                            <Icon n="check" />
                          </span>
                        ) : (
                          <span className="eqn" role="img" aria-label={'無' + e}>
                            –
                          </span>
                        )}
                      </td>
                    ))}
                    <td className="mo" data-l="設備">
                      {r.eq.join('、') || '—'}
                    </td>
                    <td className="c-open" data-l="開放時段">
                      {r.open}
                    </td>
                    <td data-l="維護狀態">
                      <span className={'pill ' + (r.st === '正常' ? 'p-ok' : r.st === '停用' ? 'p-draft' : 'p-amb')}>
                        {r.st}
                      </span>
                    </td>
                    <td data-l="本週使用率" className="use">
                      <div>
                        <div className="bar">
                          <i style={{ width: Math.min(100, pct) + '%', background: useColor(pct) }} />
                        </div>
                        <span className="small">
                          {u}／{WEEK_HOURS} 小時（{pct}%）
                        </span>
                      </div>
                    </td>
                    <td className="opc">
                      <div className="ops">
                        <button
                          className="btn xs"
                          style={{ background: 'var(--teal)', color: '#fff' }}
                          onClick={() =>
                            openModal({ title: `編輯教室 - ${r.name}`, raw: true, body: <RoomForm room={r} /> })
                          }
                        >
                          <Icon n="pencil" /> 編輯
                        </button>
                        <button
                          className="btn xs"
                          style={{ background: '#9e9e9e', color: '#fff' }}
                          onClick={() => toggle(r)}
                        >
                          {r.st === '停用' ? '啟用' : '停用'}
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
      <div className="panel">
        <h2>教室借用／排課狀態對照表</h2>
        <div className="scroll">
          <table className="tbl c">
            <thead>
              <tr>
                <th>教室</th>
                {DAYS.map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.rooms.map((r) => (
                <tr key={r.id}>
                  <td>
                    <b>{r.name}</b>
                  </td>
                  {[1, 2, 3, 4, 5, 6, 7].map((day) => {
                    const cs = cur
                      .filter((c) => c.room === r.id && c.days.includes(day))
                      .sort((a, b) => a.start - b.start)
                    const cf = cs.some(d.isConf)
                    return (
                      <td key={day} style={{ background: cf ? '#fbe6e3' : cs.length ? '#e3efee' : '#fff' }}>
                        {cs.length ? (
                          cs.map((c) => (
                            <div key={c.id} className="small">
                              {hs(c.start)} {c.code}
                            </div>
                          ))
                        ) : (
                          <span className="muted small">空</span>
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted">綠色：已排課；紅色：衝堂。含同期間其他課程類別的占用。</p>
      </div>
    </>
  )
}
