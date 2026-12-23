// 志願序收集：截止日期、提醒未填寫的老師、看目前填寫狀況
import { useState } from 'react'
import { type Settings } from '@sched/shared'
import { api } from '../../lib/api'
import { slash, ymd } from '../../lib/date'
import { run, useData, usePatch } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { FormBody } from '../../ui/FormBody'
import { confirmBox, openModal, toast } from '../../ui/store'
import { openTeacherEdit } from './TeacherEdit'
import { openWishBatch, openWishSummary } from './WishTables'

export function useRemind() {
  const d = useData()
  return async (ids: string[]) => {
    const ok = await confirmBox({
      title: '提醒填寫志願',
      okText: '送出提醒',
      msg: `會通知 ${ids.length} 位老師填寫志願：${ids.map(d.tName).join('、')}。`,
    })
    if (!ok) return
    const r = await run(api.post<{ count: number }>('/teachers/remind', { ids }))
    if (r) toast(`已提醒 ${ids.map(d.tName).join('、')} 填寫志願（老師端會收到通知）`)
  }
}

function EndForm({ end, onSave }: { end: string; onSave: (v: string) => Promise<boolean> }) {
  const [v, setV] = useState(end)
  return (
    <FormBody disabled={!v} onSave={() => onSave(v)}>
      <div className="fld">
        <label htmlFor="wcEnd">截止日期：</label>
        <input className="in" type="date" id="wcEnd" value={v} onChange={(e) => setV(e.target.value)} />
      </div>
      <p className="muted" style={{ marginBottom: 0 }}>
        {v && v < ymd(new Date()) ? '這天已經過了，儲存後會停止收集。' : '到這天為止，老師都可以填寫和修改志願。'}
      </p>
    </FormBody>
  )
}

export function WishCollect() {
  const d = useData()
  const patch = usePatch()
  const remind = useRemind()
  const act = d.teachers.filter((x) => x.active)
  const none = act.filter((x) => !x.wishes)
  const done = act.length - none.length
  const { wishEnd } = d.settings
  const on = d.collecting
  const save = async (end: string, open: boolean, msg: string) => {
    const r = await run(api.patch<{ settings: Settings }>('/teachers/wish-collect', { end, open }))
    if (!r) return false
    patch.settings(r.settings)
    toast(msg)
    return true
  }
  const toggle = async () => {
    if (!on) {
      if (wishEnd < ymd(new Date())) return toast('請先把截止日期改到今天之後')
      return save(wishEnd, true, '志願收集已重新開放')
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
    if (ok) save(wishEnd, false, '志願收集已截止')
  }
  return (
    <>
      <div className="wcol">
        <div className="wcs">
          <b className="nw">{d.next?.id ?? '下一季'}志願</b>
          <span className={'pill ' + (on ? 'p-ok' : 'p-draft')}>{on ? '收集中' : '已截止'}</span>
          <span className="wce">
            截止日期：<b className="nw">{slash(wishEnd)}</b>
          </span>
          <button
            type="button"
            className="btn sm ol2"
            onClick={() =>
              openModal({
                title: '調整截止日期',
                cls: 'sm',
                raw: true,
                body: (
                  <EndForm end={wishEnd} onSave={(v) => save(v, v >= ymd(new Date()), `已更新截止日期：${slash(v)}`)} />
                ),
              })
            }
          >
            <Icon n="pencil" /> 調整日期
          </button>
          <button type="button" className={'btn sm ' + (on ? 'olo' : 'pri')} onClick={toggle}>
            {on ? '提前截止' : '重新開放'}
          </button>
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
        {on
          ? '收集期間，老師可以在自己的帳號填寫、修改志願。截止後老師只能查看，管理者仍可代為編輯。'
          : '目前老師只能查看自己的志願。重新開放後才能修改。'}
      </p>
      <div className="row" style={{ marginBottom: 16 }}>
        <button
          type="button"
          className="btn sm pri"
          disabled={!none.length}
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
                    {!x.wishes && (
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
