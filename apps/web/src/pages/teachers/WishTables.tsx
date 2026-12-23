// 管理者看志願：依課程整理、志願序批次編輯
import { useState } from 'react'
import { ELECTIVES, MAX_WISHES, SUBJECTS, WISH_NAMES, wishError, type Teacher } from '@sched/shared'
import { api } from '../../lib/api'
import { run, useData, usePatch } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { alertBox, closeModal, openModal, toast } from '../../ui/store'
import { WishSelect } from './WishEditor'

const COURSES: readonly string[] = [...SUBJECTS, ...ELECTIVES]
const RANKS = Array.from({ length: MAX_WISHES }, (_, i) => i)

/** 每門課由第一志願到第五志願列出老師；同一志願裡，剩餘時數多的排前面 */
function SummaryBody() {
  const d = useData()
  const act = d.teachers.filter((x) => x.active)
  const free = (x: Teacher) => x.base - d.tHours(x.id)
  const extra = [...new Set(act.flatMap((x) => x.others))].filter((o) => !COURSES.includes(o))
  const none = act.filter((x) => !x.wishes)
  const cell = (l: Teacher[]) =>
    l.length ? (
      [...l]
        .sort((a, b) => free(b) - free(a))
        .map((x) => (
          <div key={x.id} className="wsn">
            <b>{x.name}</b>
            <small>
              {x.lv.length ? x.lv.join('、') + '級' : '未勾級數'}・
              {free(x) >= 0 ? `剩 ${free(x)} 小時` : `超過 ${-free(x)} 小時`}
            </small>
          </div>
        ))
    ) : (
      <span className="muted">—</span>
    )
  return (
    <>
      <div className="mb">
        <p className="muted">依課程列出想教的老師，由第一志願排到第五志願；同一志願內，剩餘時數多的排前面。</p>
        <div className="scroll">
          <table className="tbl z bwtbl wstb">
            <thead>
              <tr>
                <th>課程</th>
                {WISH_NAMES.map((n) => (
                  <th key={n}>{n}</th>
                ))}
                <th>其他</th>
              </tr>
            </thead>
            <tbody>
              {[...COURSES, ...extra].map((c) => (
                <tr key={c}>
                  <td>
                    <b>{c}</b>
                  </td>
                  {RANKS.map((i) => (
                    <td key={i}>{cell(act.filter((x) => x.wishes?.[i] === c))}</td>
                  ))}
                  <td>{cell(act.filter((x) => x.others.includes(c)))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {none.length > 0 && (
          <div className="note" style={{ marginTop: 16 }}>
            <Icon n="excl" c="#28737d" />
            <div>
              <b>{none.length} 位老師無回應，尚未列入：</b>
              {none.map((x) => x.name).join('、')}
            </div>
          </div>
        )}
      </div>
      <div className="mf">
        <button type="button" className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回
        </button>
      </div>
    </>
  )
}
export const openWishSummary = () => openModal({ title: '志願序整理結果', cls: 'lg', raw: true, body: <SummaryBody /> })

function BatchBody() {
  const d = useData()
  const patch = usePatch()
  const init = () => d.teachers.map((x) => ({ id: x.id, wishes: x.wishes ?? [], others: x.others.join('、') }))
  const [first] = useState(init)
  const [rows, setRows] = useState(first)
  const [bad, setBad] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (id: string, p: Partial<(typeof rows)[number]>) => {
    setBad('')
    setRows(rows.map((r) => (r.id === id ? { ...r, ...p } : r)))
  }
  const save = async () => {
    const changed = rows
      .filter((r, i) => JSON.stringify(r) !== JSON.stringify(first[i]))
      .map((r) => ({
        id: r.id,
        wishes: r.wishes,
        others: r.others
          .split(/[、,，]/)
          .map((v) => v.trim())
          .filter(Boolean),
      }))
    if (!changed.length) {
      closeModal()
      return toast('志願序沒有變更')
    }
    for (const r of changed) {
      const e = wishError(r.wishes, r.others)
      if (!e) continue
      setBad(r.id)
      document.getElementById('bw-' + r.id)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      return toast(`${d.tName(r.id)}：${e}`)
    }
    setBusy(true)
    const res = await run(
      api.put<{ teachers: Teacher[] }>('/teachers/wishes', {
        rows: changed.map((r) => (r.wishes.length || r.others.length ? r : { ...r, wishes: null })),
      }),
    )
    setBusy(false)
    if (!res) return
    patch.teachers(res.teachers)
    closeModal()
    const noLevel = res.teachers.filter(
      (t) => t.active && t.wishes?.some((w) => (SUBJECTS as readonly string[]).includes(w)) && !t.lv.length,
    )
    if (noLevel.length)
      alertBox(
        '志願序已更新',
        `${noLevel.map((t) => t.name).join('、')} 還沒勾選可授課級數，請到「編輯教師資料」補上。`,
      )
    else toast('志願序已更新')
  }
  return (
    <>
      <div className="mb">
        <p className="muted">
          直接在表格中調整各老師想開的課程，完成後按「儲存」。志願要從第一志願依序填；五個志願和「其他」都沒填的老師，會標示為「無回應」。
        </p>
        <div className="scroll">
          <table className="tbl z bwtbl">
            <thead>
              <tr>
                <th>教師</th>
                <th>專兼任</th>
                {WISH_NAMES.map((n) => (
                  <th key={n}>{n}</th>
                ))}
                <th>其他（以、分隔）</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} id={'bw-' + r.id} className={bad === r.id ? 'bad' : ''}>
                  <td>
                    <b>{d.tName(r.id)}</b>
                  </td>
                  <td>{d.tById(r.id)?.type}</td>
                  {RANKS.map((i) => (
                    <td key={i}>
                      <WishSelect
                        short
                        wishes={r.wishes}
                        i={i}
                        label={`${d.tName(r.id)} ${WISH_NAMES[i]}`}
                        onChange={(wishes) => set(r.id, { wishes })}
                      />
                    </td>
                  ))}
                  <td>
                    <input
                      className="in"
                      value={r.others}
                      placeholder="—"
                      aria-label={d.tName(r.id) + ' 其他志願'}
                      onChange={(e) => set(r.id, { others: e.target.value })}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="mf">
        <button type="button" className="btn big ok" disabled={busy} onClick={save}>
          <Icon n="save" /> 儲存
        </button>
        <button type="button" className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回取消
        </button>
      </div>
    </>
  )
}
export const openWishBatch = () => openModal({ title: '志願序批次編輯', cls: 'lg', raw: true, body: <BatchBody /> })
