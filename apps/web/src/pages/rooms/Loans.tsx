// 教室借用：對照表一次看一週（課程、借用、停課放在一起），下方是借用紀錄。有課的時間不能借
import { useState } from 'react'
import {
  dayOff,
  daysBetween,
  DAYS,
  dowOf,
  HOURS,
  hs,
  loanBlocks,
  loanClashes,
  loanRooms,
  loanSchema,
  loanState,
  loanTime,
  roomDay,
  type Loan,
  type Room,
} from '@sched/shared'
import { api } from '../../lib/api'
import { now, parseYmd, slash, ymd } from '../../lib/date'
import { ICONS } from '../../lib/icons'
import { run, useData, usePatch } from '../../state/data'
import { FormBody } from '../../ui/FormBody'
import { Icon } from '../../ui/Icon'
import { confirmBox, openModal, toast } from '../../ui/store'
import { dAdd, md, monOf } from '../calendar/calendarUtil'
import { FieldError, Options } from '../common'

type Res = { loans: Loan[]; id: number }
const PILL = { 借用中: 'p-ok', 未開始: 'p-amb', 已結束: 'p-draft' } as const
/** 2027/01/20–01/21 */
const range = (o: Pick<Loan, 'start' | 'end'>) =>
  slash(o.start) +
  (o.start === o.end ? '' : '–' + slash(o.start.slice(0, 4) === o.end.slice(0, 4) ? o.end.slice(5) : o.end))

/* ---------- 登記、編輯 ---------- */

function LoanForm({ o, onDone }: { o?: Loan; onDone: (l: Loan) => void }) {
  const d = useData()
  const patch = usePatch()
  const rooms = d.rooms.filter((r) => r.st === '正常' || r.id === o?.room)
  const [v, setV] = useState<Omit<Loan, 'id'>>(
    o ?? { room: rooms[0]?.id ?? '', start: '', end: '', from: 13, to: 15, who: '', why: '' },
  )
  const [err, setErr] = useState<Record<string, string>>({})
  const set = (p: Partial<typeof v>) => {
    setV({ ...v, ...p })
    setErr({})
  }
  // 結束日期先跟著開始日期走，借好幾天時再改；結束時間也不會早於開始時間
  const setStart = (start: string) => set({ start, end: !v.end || v.end === v.start || v.end < start ? start : v.end })
  const setFrom = (from: number) => set({ from, to: v.to > from ? v.to : Math.min(18, from + 2) })
  const ready = !!v.start && v.end >= v.start && daysBetween(v.start, v.end) < 60 && v.to > v.from
  const why = ready ? loanBlocks(d, v, o?.id) : []
  const free = why.length ? loanRooms(d, v, o?.id) : []
  const save = async () => {
    const p = loanSchema.safeParse(v)
    const e: Record<string, string> = {}
    if (!p.success) for (const i of p.error.issues) e[String(i.path[0])] ??= i.message
    else if (o ? v.end < d.today : v.start < d.today) e.start = '借用日期不能早於今天'
    else if (why.length) e.room = '這段時間不能借用，請換教室或時間'
    setErr(e)
    if (!p.success || Object.keys(e).length) return false
    const r = await run(o ? api.put<Res>('/loans/' + o.id, p.data) : api.post<Res>('/loans', p.data), (m) =>
      setErr({ room: m }),
    )
    if (!r) return false
    patch.loans(r.loans)
    toast(o ? `已更新${p.data.who}的借用` : `已登記${p.data.who}借用 ${d.rName(p.data.room)}`)
    onDone(r.loans.find((l) => l.id === r.id)!)
    return true
  }
  const bad = (k: string) => 'in' + (err[k] ? ' bad' : '')
  const date = (k: 'start' | 'end', label: string, on: (x: string) => void) => (
    <div>
      <label htmlFor={'ln-' + k}>{label}</label>
      <input className={bad(k)} type="date" id={'ln-' + k} value={v[k]} onChange={(e) => on(e.target.value)} />
    </div>
  )
  const text = (k: 'who' | 'why', label: string, max: number, ph: string) => (
    <div>
      <label htmlFor={'ln-' + k}>{label}</label>
      <input
        className={bad(k)}
        id={'ln-' + k}
        maxLength={max}
        placeholder={ph}
        value={v[k]}
        onChange={(e) => set({ [k]: e.target.value })}
      />
    </div>
  )
  const hour = (k: 'from' | 'to', label: string, list: readonly number[], on: (h: number) => void) => (
    <select className={bad(k)} aria-label={label} value={v[k]} onChange={(e) => on(Number(e.target.value))}>
      <Options items={list.map((h) => [String(h), hs(h)] as const)} />
    </select>
  )
  return (
    <FormBody onSave={save} saveText={o ? '儲存' : '確認登記'}>
      <div className="trf">
        <div>
          <label htmlFor="ln-room">教室</label>
          <select className={bad('room')} id="ln-room" value={v.room} onChange={(e) => set({ room: e.target.value })}>
            <Options items={rooms.map((r) => [r.id, `${r.name}（容納 ${r.cap} 人）`] as const)} />
          </select>
        </div>
        {date('start', '開始日期', setStart)}
        {date('end', '結束日期', (end) => set({ end }))}
        <div>
          <span>時間</span>
          <div className="lntm">
            {hour('from', '開始時間', HOURS.slice(0, -1), setFrom)}
            <i>至</i>
            {hour('to', '結束時間', HOURS.slice(1), (to) => set({ to }))}
          </div>
        </div>
        {text('who', '借用單位', 20, '例如：國際事務處')}
        {text('why', '事由', 30, '例如：外賓座談')}
      </div>
      <FieldError msg={err.start || err.end || err.to || err.who || err.why || err.room} />
      {!ready ? (
        <div className="note blue lnmsg">
          <Icon n="info" c="#4a5b66" />
          <div>選好日期和時間後，系統會檢查教室能不能借。</div>
        </div>
      ) : !why.length ? (
        <div className="note blue lnmsg">
          <Icon n="check" c="#28737d" />
          <div>這段時間可以借用。</div>
        </div>
      ) : (
        <div className="note red lnmsg">
          <Icon n="warn" c="#b83a2e" />
          <div>
            <b>這段時間不能借用</b>
            {why.slice(0, 4).map((x) => (
              <div key={x}>{x}</div>
            ))}
            {why.length > 4 && <div>還有 {why.length - 4} 筆</div>}
            {free.length ? (
              <div className="lnalt">
                <span>可以改借：</span>
                {free.map((r) => (
                  <button key={r.id} type="button" className="lnk" onClick={() => set({ room: r.id })}>
                    {r.name}
                  </button>
                ))}
              </div>
            ) : (
              <div>這段時間沒有其他可以借的教室。</div>
            )}
          </div>
        </div>
      )}
    </FormBody>
  )
}

/* ---------- 對照表、借用紀錄 ---------- */

/** 一格：這間教室這一天的課和借用，依時間排 */
function Cell({ room, date }: { room: Room; date: string }) {
  const d = useData()
  const off = dayOff(d.holidays, date)
  const items = [
    ...roomDay(d, room.id, date).map((c) => ({ from: c.start, to: c.start + c.dur, c, l: undefined })),
    ...d.loans
      .filter((l) => l.room === room.id && l.start <= date && date <= l.end)
      .map((l) => ({ from: l.from, to: l.to, c: undefined, l })),
  ].sort((a, b) => a.from - b.from)
  const bad = items.some((a, i) => items.some((b, j) => i < j && a.from < b.to && b.from < a.to))
  const cls = bad ? 'lnx' : items.some((x) => x.l) ? 'lnl' : items.length ? 'lnc' : off ? 'lns' : ''
  return (
    <td className={cls}>
      <div className="lnd">
        {items.map((x) =>
          x.l ? (
            <div key={'l' + x.l.id} className="lni">
              <span className="nw">{loanTime(x.l)}</span>
              <small>借用・{x.l.who}</small>
            </div>
          ) : (
            <div key={x.c.id} className="small">
              {hs(x.from)} {x.c.type === '選修' ? x.c.name : x.c.code}
            </div>
          ),
        )}
        {!items.length && <span className="muted small">{off ? '停課' : '空'}</span>}
      </div>
    </td>
  )
}

export function LoanPanel() {
  const d = useData()
  const patch = usePatch()
  const first = () => monOf(d.today >= d.cur.start && d.today <= d.cur.end ? now() : parseYmd(d.cur.start))
  const [mon, setMon] = useState(first)
  const sun = dAdd(mon, 6)
  const week = Array.from({ length: 7 }, (_, i) => dAdd(mon, i))
  const thisWeek = ymd(mon) === ymd(monOf(now()))
  const list = [...d.loans].sort(
    (a, b) => Number(a.end < d.today) - Number(b.end < d.today) || a.start.localeCompare(b.start) || a.from - b.from,
  )
  const open = (o?: Loan) =>
    openModal({
      title: o ? '編輯借用' : '登記借用',
      cls: 'mid',
      raw: true,
      body: <LoanForm o={o} onDone={(l) => setMon(monOf(parseYmd(l.start)))} />,
    })
  const cancel = async (o: Loan) => {
    const ok = await confirmBox({
      title: '取消借用',
      okText: '確認取消借用',
      kind: 'danger',
      msg: (
        <>
          確定要取消「{o.who}」的借用？
          <br />
          {`${d.rName(o.room)}・${range(o)} ${loanTime(o)}`}
        </>
      ),
    })
    if (!ok) return
    const r = await run(api.del<{ loans: Loan[] }>('/loans/' + o.id, {}))
    if (!r) return
    patch.loans(r.loans)
    toast(`已取消${o.who}的借用`)
  }
  return (
    <div className="panel" id="loans">
      <div className="lnhd">
        <h2>教室借用／排課狀態對照表</h2>
        <button type="button" className="btn sm pri" id="lnNew" onClick={() => open()}>
          <Icon n="plus" /> 登記借用
        </button>
      </div>
      <div className="gnav lnnav">
        <button type="button" className="btn sm ol" disabled={thisWeek} onClick={() => setMon(monOf(now()))}>
          本週
        </button>
        <button
          type="button"
          className="gar"
          aria-label="上一週"
          onClick={() => setMon(dAdd(mon, -7))}
          dangerouslySetInnerHTML={{ __html: ICONS.chev }}
        />
        <button
          type="button"
          className="gar nx"
          aria-label="下一週"
          onClick={() => setMon(dAdd(mon, 7))}
          dangerouslySetInnerHTML={{ __html: ICONS.chev }}
        />
        <h3 className="grange">
          {`${mon.getFullYear()} 年 ${mon.getMonth() + 1} 月 ${mon.getDate()} 日 – ${sun.getMonth() === mon.getMonth() ? '' : sun.getMonth() + 1 + ' 月 '}${sun.getDate()} 日`}
        </h3>
      </div>
      <div className="scroll">
        <table className="tbl c lntb">
          <thead>
            <tr>
              <th>教室</th>
              {week.map((x, i) => (
                <th key={i} className={ymd(x) === d.today ? 'now' : undefined}>
                  <span>{DAYS[i]}</span> <small>{md(x)}</small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {d.rooms.map((r) => (
              <tr key={r.id}>
                <td>
                  <b>{r.name}</b>
                  {r.st !== '正常' && <small className="lnst">{r.st}</small>}
                </td>
                {week.map((x) => (
                  <Cell key={ymd(x)} room={r} date={ymd(x)} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="lnlg">
        {(
          [
            ['lnc', '已排課'],
            ['lnl', '借用'],
            ['lnx', '時間衝突'],
            ['lns', '停課日'],
          ] as const
        ).map(([c, t]) => (
          <span key={c}>
            <i className={c} />
            {t}
          </span>
        ))}
      </div>
      <h3 className="lnh3">借用紀錄</h3>
      {list.length ? (
        <div className="scroll">
          <table className="tbl z lnrec">
            <thead>
              <tr>
                <th>日期</th>
                <th>時間</th>
                <th>教室</th>
                <th>借用單位</th>
                <th>事由</th>
                <th>狀態</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {list.map((o) => {
                const st = loanState(o, d.today)
                const hit = st === '已結束' ? undefined : loanClashes(d, o, d.today)[0]
                return (
                  <tr key={o.id} className={st === '已結束' ? 'off' : undefined}>
                    <td>
                      <b className="nw">{range(o)}</b>{' '}
                      <span className="muted nw">
                        {o.start === o.end ? DAYS[dowOf(o.start) - 1] : `共 ${daysBetween(o.start, o.end) + 1} 天`}
                      </span>
                    </td>
                    <td className="nw">{loanTime(o)}</td>
                    <td>{d.rName(o.room)}</td>
                    <td>{o.who}</td>
                    <td>{o.why}</td>
                    <td>
                      <span className={'pill ' + PILL[st]}>{st}</span>{' '}
                      {hit && <span className="chip red nw">{`和 ${hit.c.code} 衝突`}</span>}
                    </td>
                    <td>
                      {st === '已結束' ? (
                        <span className="muted">—</span>
                      ) : (
                        <div className="ops">
                          <button type="button" className="btn xs ed" onClick={() => open(o)}>
                            <Icon n="pencil" /> 編輯
                          </button>
                          <button type="button" className="btn xs dl" onClick={() => cancel(o)}>
                            <Icon n="trash" /> 取消借用
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">目前沒有借用紀錄。</p>
      )}
    </div>
  )
}
