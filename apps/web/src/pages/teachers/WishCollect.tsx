// 志願序收集：收集期間、提醒未填寫的老師、看目前填寫狀況
import { useState } from 'react'
import { addDays, type Settings, type Teacher, type WishStatus } from '@sched/shared'
import { api } from '../../lib/api'
import { slash } from '../../lib/date'
import { run, useData, usePatch } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { FormBody } from '../../ui/FormBody'
import { confirmBox, openModal, toast } from '../../ui/store'
import { FieldError } from '../common'
import { openTeacherEdit } from './TeacherEdit'
import { openWishBatch, openWishSummary } from './WishTables'

export function useRemind() {
  const d = useData()
  return async (ids: string[]) => {
    const ok = await confirmBox({
      title: '提醒填寫志願',
      okText: '送出提醒',
      msg: `會發系統通知給 ${ids.length} 位老師：${ids.map(d.tName).join('、')}。老師登入後會在右上角的通知鈴鐺看到，不會寄 Email。`,
    })
    if (!ok) return
    const r = await run(api.post<{ count: number }>('/teachers/remind', { ids }))
    if (r) toast(`已發送系統通知給 ${ids.map(d.tName).join('、')}`)
  }
}

/** 收集期間；換季後第一次設定，會說明志願要重新確認 */
function PeriodForm({ onSave }: { onSave: (v: { start: string; end: string }) => Promise<boolean> }) {
  const d = useData()
  const isNew = d.wishState === '尚未設定'
  const [v, setV] = useState(() =>
    isNew ? { start: d.today, end: addDays(d.today, 42) } : { start: d.settings.wishStart, end: d.settings.wishEnd },
  )
  const [err, setErr] = useState('')
  const set = (p: Partial<typeof v>) => {
    setV({ ...v, ...p })
    setErr('')
  }
  const save = () => {
    const e = !v.start
      ? '請填開始日期'
      : !v.end
        ? '請填截止日期'
        : v.end < v.start
          ? '截止日期不能早於開始日期'
          : v.end < d.today
            ? '截止日期要在今天之後'
            : ''
    setErr(e)
    return e ? false : onSave(v)
  }
  return (
    <FormBody onSave={save} saveText="儲存期間">
      <div className="trf">
        <div>
          <span>收集季別</span>
          <b>{d.wishFor.id}</b>
        </div>
        <div>
          <label htmlFor="wcStart">開始日期</label>
          <input
            className="in"
            type="date"
            id="wcStart"
            value={v.start}
            onChange={(e) => set({ start: e.target.value })}
          />
        </div>
        <div>
          <label htmlFor="wcEnd">截止日期</label>
          <input
            className={'in' + (err ? ' bad' : '')}
            type="date"
            id="wcEnd"
            value={v.end}
            onChange={(e) => set({ end: e.target.value })}
          />
        </div>
      </div>
      <FieldError msg={err} />
      <div className="note blue" style={{ marginTop: 16 }}>
        <Icon n="info" c="#4a5b66" />
        <div>
          老師只能在這段期間填寫、修改志願。截止日當天仍可以填寫。
          {isNew && (
            <>
              <br />
              儲存後，所有老師都要重新確認志願；上次填的內容會先帶入，老師確認後再送出。
            </>
          )}
        </div>
      </div>
    </FormBody>
  )
}

const HINT: Record<WishStatus, string> = {
  收集中: '收集期間，老師可以在自己的帳號填寫、修改志願。截止後老師只能查看，管理者仍可代為編輯。',
  尚未開始: '開始日當天起，老師就可以填寫志願。',
  已截止: '目前老師只能查看自己的志願。重新開放後才能修改。',
  尚未設定: '',
}

export function WishCollect() {
  const d = useData()
  const patch = usePatch()
  const remind = useRemind()
  const act = d.teachers.filter((x) => x.active)
  const none = act.filter((x) => !x.wishes)
  const done = act.length - none.length
  const { wishStart: start, wishEnd: end } = d.settings
  const on = d.collecting
  const isNew = d.wishState === '尚未設定'
  const save = async (v: { start: string; end: string }, open: boolean, msg: string) => {
    const r = await run(
      api.patch<{ settings: Settings; teachers: Teacher[] }>('/teachers/wish-collect', { ...v, open }),
    )
    if (!r) return false
    patch.settings(r.settings)
    patch.teachers(r.teachers)
    toast(msg)
    return true
  }
  const toggle = async () => {
    if (!on) {
      if (end < d.today) return toast('請先把截止日期改到今天之後')
      return save({ start, end }, true, '志願收集已重新開放')
    }
    const ok = await confirmBox({
      title: '提前截止志願收集',
      okText: '確認截止',
      msg: (
        <>
          截止後老師只能查看，不能再修改志願。
          {none.length > 0 && (
            <>
              <br />
              還有 {none.length} 位老師未填寫。
            </>
          )}
        </>
      ),
    })
    if (ok) save({ start, end }, false, '志願收集已截止')
  }
  return (
    <>
      <div className="wcol">
        <div className="wcs">
          <b className="nw">{d.wishFor.id}志願</b>
          <span className={'pill ' + (on ? 'p-ok' : d.wishState === '已截止' ? 'p-draft' : 'p-amb')}>
            {d.wishState}
          </span>
          {!isNew && (
            <span className="wce">
              收集期間：
              <b className="nw">
                {slash(start)} – {slash(end)}
              </b>
            </span>
          )}
          <button
            type="button"
            className={'btn sm ' + (isNew ? 'pri' : 'ol2')}
            onClick={() =>
              openModal({
                title: '設定志願收集期間',
                cls: 'sm',
                raw: true,
                body: (
                  <PeriodForm onSave={(v) => save(v, true, `已更新收集期間：${slash(v.start)} – ${slash(v.end)}`)} />
                ),
              })
            }
          >
            <Icon n="calendar" /> 設定期間
          </button>
          {(on || d.wishState === '已截止') && (
            <button type="button" className={'btn sm ' + (on ? 'olo' : 'pri')} onClick={toggle}>
              {on ? '提前截止' : '重新開放'}
            </button>
          )}
        </div>
        <div className="wcp">
          <p>
            <b>
              已填寫 {done}／{act.length} 位
            </b>
          </p>
          <div className="bar" style={{ height: 12 }}>
            <i style={{ width: (done / (act.length || 1)) * 100 + '%', background: 'var(--teal)' }} />
          </div>
        </div>
      </div>
      <p className="muted lvhint" style={{ margin: '14px 0' }}>
        {isNew
          ? `已經換季，請按「設定期間」開始收集${d.wishFor.id}的志願。下面是上一次收集的結果。`
          : HINT[d.wishState]}
      </p>
      <div className="row" style={{ marginBottom: 16 }}>
        <button
          type="button"
          className="btn sm pri"
          disabled={!none.length || !on}
          onClick={() => remind(none.map((x) => x.id))}
        >
          <Icon n="bell" /> 提醒未填寫（{none.length} 位）
        </button>
        <button type="button" className="btn sm ol2" onClick={openWishSummary}>
          <Icon n="refresh" /> 依課程整理志願序
        </button>
        <button type="button" className="btn sm ol2" onClick={openWishBatch}>
          <Icon n="list" /> 批次編輯
        </button>
      </div>
      <div className="scroll">
        <table className="tbl z wctb">
          <thead>
            <tr>
              <th>老師</th>
              <th>專兼任</th>
              <th>狀態</th>
              <th>志願序</th>
              <th>可授課級數</th>
              <th>送出時間</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {[...none, ...act.filter((x) => x.wishes)].map((x) => (
              <tr key={x.id}>
                <td>
                  <b>{x.name}</b>
                </td>
                <td>{x.type}</td>
                <td>
                  {x.wishes ? <span className="pill p-ok">已填寫</span> : <span className="pill p-amb">無回應</span>}
                </td>
                <td>
                  {x.wishes ? (
                    <>
                      {x.wishes.map((w, i) => (
                        <span key={w} className="nb">
                          {i + 1}. {w}{' '}
                        </span>
                      ))}
                      {x.others.length > 0 && <span className="nb">其他：{x.others.join('、')}</span>}
                    </>
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
                <td className="nbt">{x.lv.join('、') || <span className="muted">未勾選</span>}</td>
                <td>{x.wishes ? (x.wishAt ?? '管理者代填') : '—'}</td>
                <td>
                  <div className="ops">
                    {!x.wishes && on && (
                      <button type="button" className="btn xs ed" onClick={() => remind([x.id])}>
                        <Icon n="bell" /> 提醒
                      </button>
                    )}
                    <button type="button" className="btn xs vw" onClick={() => openTeacherEdit(x.id, x.name)}>
                      <Icon n="pencil" /> 編輯
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
