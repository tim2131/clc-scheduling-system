// 老師：開課志願與可授課級數（收集期間可以修改，截止後只能看）
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { wishError, type Teacher } from '@sched/shared'
import { api } from '../../lib/api'
import { slash } from '../../lib/date'
import { run, useData, usePatch } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { toast } from '../../ui/store'
import { Panel } from '../common'
import { fromWishState, LevelPicker, toWishState, WishEditor } from '../teachers/WishEditor'

export default function MyWishPage() {
  const d = useData()
  const patch = usePatch()
  const nav = useNavigate()
  const me = d.tById(d.me.teacherId ?? '')
  const [w, setW] = useState(() => toWishState(me?.wishes ? me : (me?.last ?? me)))
  const [lv, setLv] = useState<string[]>(me?.lv ?? [])
  const [busy, setBusy] = useState(false)
  if (!me)
    return (
      <Panel title="[開課志願與可授課級數]">
        <p>這個帳號沒有連結教師資料，請聯絡管理者。</p>
      </Panel>
    )
  const on = d.collecting
  /** 換季後重新收集，表單裡是上一次填的 */
  const carried = !me.wishes && !!me.last
  const end = slash(d.settings.wishEnd)
  const v = fromWishState(w)
  const base = carried ? me.last! : me
  const dirty = JSON.stringify([v.wishes, v.others, lv]) !== JSON.stringify([base.wishes, base.others, me.lv])
  const send = async () => {
    const wishes = v.wishes ?? []
    const e = wishError(wishes, v.others, lv, true)
    if (e) return toast(e)
    setBusy(true)
    const r = await run(api.put<{ teacher: Teacher }>('/me/wishes', { wishes, others: v.others, lv }))
    setBusy(false)
    if (!r) return
    patch.teacher(r.teacher)
    setW(toWishState(r.teacher))
    setLv(r.teacher.lv)
    window.scrollTo(0, 0)
    toast('已送出開課志願與可授課級數')
  }
  return (
    <Panel
      title={
        <>
          [開課志願與可授課級數]{' '}
          <span className="sub">
            {me.name} 老師・{`${d.wishFor.id}（${slash(d.wishFor.start)} 開課）`}
          </span>
        </>
      }
    >
      {!on ? (
        <div className="note red" style={{ marginBottom: 22 }}>
          <Icon n="lock" c="#b83a2e" />
          <div>
            {d.wishState === '已截止' ? (
              <>
                <b>志願收集已截止</b>，目前只能查看。如需修改請聯絡排課老師。
              </>
            ) : (
              <>
                <b>{d.wishFor.id}的志願收集還沒開始</b>
                {d.wishState === '尚未開始'
                  ? `，${slash(d.settings.wishStart)} 起可以填寫。`
                  : '，開始後會通知你填寫。'}
              </>
            )}
          </div>
        </div>
      ) : carried ? (
        <div className="note" style={{ marginBottom: 22 }} role="status">
          <Icon n="excl" c="#28737d" />
          <div>
            <b>已帶入上次填的志願</b>，確認或修改後請按最下方「送出志願」，{end} 截止。
          </div>
        </div>
      ) : dirty ? (
        <div className="note" style={{ marginBottom: 22 }} role="status">
          <Icon n="excl" c="#28737d" />
          <div>
            <b>有修改尚未送出</b>，請按最下方「送出志願」，排課老師才看得到。
          </div>
        </div>
      ) : me.wishes ? (
        <div className="note blue" style={{ marginBottom: 22 }}>
          <Icon n="check" c="#28737d" />
          <div>
            已送出{me.wishAt && `（${slash(me.wishAt)}）`}。{end} 截止前都可以修改，改完再按一次「送出志願」。
          </div>
        </div>
      ) : (
        <div className="note" style={{ marginBottom: 22 }}>
          <Icon n="excl" c="#28737d" />
          <div>尚未送出，{end} 截止。填好後請按最下方「送出志願」，排課老師才看得到。</div>
        </div>
      )}
      <h3>開課志願序</h3>
      <div className="box">
        <WishEditor value={w} onChange={setW} self disabled={!on} />
      </div>
      <h3>可授課級數</h3>
      <div className="box">
        <LevelPicker value={lv} onChange={setLv} disabled={!on} />
      </div>
      {on && (
        <div className="row" style={{ justifyContent: 'center', gap: 18 }}>
          <button type="button" className="btn big pri" disabled={busy} onClick={send}>
            <Icon n="save" /> 送出志願
          </button>
          <button
            type="button"
            className="btn big grey"
            onClick={() => {
              if (!dirty) return nav('/mine')
              setW(toWishState(me.wishes ? me : (me.last ?? me)))
              setLv(me.lv)
              window.scrollTo(0, 0)
              toast('已還原為上次送出的內容')
            }}
          >
            <Icon n="undo" /> {dirty ? '還原修改' : '返回課表'}
          </button>
        </div>
      )}
    </Panel>
  )
}
