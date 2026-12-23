// 管理者看志願：依課程整理、逐位編輯後一次儲存
import { useState } from 'react'
import { MAX_WISHES, WISH_NAMES, wishError, type Teacher } from '@sched/shared'
import { api } from '../../lib/api'
import { run, useData, usePatch } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { FormBody } from '../../ui/FormBody'
import { closeModal, openModal, toast } from '../../ui/store'
import { usePhone } from '../../lib/useMedia'
import { Options } from '../common'
import { fromWishState, toWishState, WishEditor } from './WishEditor'

const RANKS = Array.from({ length: MAX_WISHES }, (_, i) => i)

/** 每門課由第一志願到第五志願列出老師；同一志願裡，剩餘時數多的排前面 */
function SummaryBody() {
  const d = useData()
  const act = d.teachers.filter((x) => x.active)
  const free = (x: Teacher) => x.base - d.tHours(x.id)
  // 停用的課程只要還有老師填，就繼續列出來
  const COURSES = [
    ...new Set([...d.subjectNames('lang'), ...d.subjectNames('elective'), ...act.flatMap((x) => x.wishes ?? [])]),
  ]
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

/** 左邊選老師、右邊編輯志願；改過的會標記，最後一次儲存 */
function BatchBody() {
  const d = useData()
  const patch = usePatch()
  const phone = usePhone()
  const [first] = useState(() => Object.fromEntries(d.teachers.map((x) => [x.id, toWishState(x)])))
  const [v, setV] = useState(first)
  const [at, setAt] = useState(d.teachers.find((x) => !x.wishes)?.id ?? d.teachers[0]?.id ?? '')
  const same = (id: string) => JSON.stringify(fromWishState(v[id]!)) === JSON.stringify(fromWishState(first[id]!))
  const changed = d.teachers.filter((x) => !same(x.id))
  const ids = d.teachers.map((x) => x.id)
  const step = (n: number) => setAt(ids[(ids.indexOf(at) + n + ids.length) % ids.length]!)
  const mark = (x: Teacher) => (!same(x.id) ? '已修改' : x.wishes ? '已填寫' : '無回應')

  const save = async () => {
    if (!changed.length) return toast('志願序沒有變更')
    const rows = changed.map((x) => ({ id: x.id, ...fromWishState(v[x.id]!) }))
    for (const r of rows) {
      const e = wishError(r.wishes ?? [], r.others)
      if (!e) continue
      setAt(r.id)
      toast(`${d.tName(r.id)}：${e}`)
      return false
    }
    const res = await run(api.put<{ teachers: Teacher[] }>('/teachers/wishes', { rows }))
    if (!res) return false
    patch.teachers(res.teachers)
    const noLevel = res.teachers.filter(
      (t) => t.active && t.wishes?.some((w) => d.subjectNames('lang').includes(w)) && !t.lv.length,
    )
    toast(
      noLevel.length
        ? `志願序已更新。${noLevel.map((t) => t.name).join('、')} 還沒勾選可授課級數，請到「編輯」補上`
        : `已更新 ${rows.length} 位老師的志願序`,
    )
  }
  return (
    <FormBody
      onSave={save}
      saveText={changed.length ? <>儲存（已修改 {changed.length} 位）</> : '儲存'}
      disabled={!changed.length}
    >
      <div className="wbat">
        {phone ? (
          <select className="in" aria-label="選擇老師" value={at} onChange={(e) => setAt(e.target.value)}>
            <Options items={d.teachers.map((x) => [x.id, `${x.name}（${mark(x)}）`] as const)} />
          </select>
        ) : (
          <div className="wbl" role="group" aria-label="選擇老師">
            {d.teachers.map((x) => (
              <button
                key={x.id}
                type="button"
                className={x.id === at ? 'on' : ''}
                aria-pressed={x.id === at}
                onClick={() => setAt(x.id)}
              >
                <b>{x.name}</b>
                <small className={same(x.id) ? (x.wishes ? '' : 'no') : 'md'}>{mark(x)}</small>
              </button>
            ))}
          </div>
        )}
        <div className="wbf">
          <div className="row">
            <h3>{d.tName(at)} 老師的志願</h3>
            <span className="right row">
              <button type="button" className="btn sm ol2" onClick={() => step(-1)}>
                上一位
              </button>
              <button type="button" className="btn sm ol2" onClick={() => step(1)}>
                下一位
              </button>
            </span>
          </div>
          <WishEditor key={at} value={v[at]!} onChange={(x) => setV({ ...v, [at]: x })} />
        </div>
      </div>
    </FormBody>
  )
}
export const openWishBatch = () => openModal({ title: '志願序批次編輯', cls: 'mid', raw: true, body: <BatchBody /> })
