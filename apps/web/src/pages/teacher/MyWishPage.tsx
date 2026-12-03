import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { wishSchema, type Teacher } from '@sched/shared'
import { api } from '../../lib/api'
import { run, useData, usePatch } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { toast } from '../../ui/store'
import { AvailGrid, cleanWishes, WishEditor } from '../teachers/TeacherEdit'

/** 老師視角：填寫自己的開課志願與偏好時段 */
export default function MyWishPage() {
  const d = useData()
  const patch = usePatch()
  const nav = useNavigate()
  const me = d.me.teacherId ? d.tById(d.me.teacherId) : undefined
  const init = () => ({
    wishes: me?.wishes ?? [],
    others: (me?.others ?? []).map((o) => o.replace('其他：', '')),
    noResp: !me?.wishes,
  })
  const [w, setW] = useState(init)
  const [avail, setAvail] = useState<string[]>(me?.avail ?? [])
  const [busy, setBusy] = useState(false)
  if (!me)
    return (
      <div className="panel">
        <h2>[開課志願與偏好時段]</h2>
        <p>這個帳號沒有連結教師資料，請聯絡管理者。</p>
      </div>
    )
  const dirty = JSON.stringify([w, avail]) !== JSON.stringify([init(), me.avail])
  return (
    <div className="panel">
      <h2>
        [開課志願與偏好時段] <span className="sub">{me.name} 老師</span>
      </h2>
      <h3>開課志願序</h3>
      <div className="box">
        <WishEditor {...w} onChange={setW} />
      </div>
      <h3>可授課／偏好時段（點選切換）</h3>
      <div className="box">
        <AvailGrid value={avail} onChange={setAvail} />
      </div>
      <div className="row" style={{ justifyContent: 'center', gap: 18 }}>
        <button
          className="btn big pri"
          id="mwSave"
          disabled={busy}
          onClick={async () => {
            const v = wishSchema.safeParse({ ...cleanWishes(w), avail })
            if (!v.success) return toast(v.error.issues[0]?.message ?? '資料格式不正確')
            setBusy(true)
            const r = await run(api.put<{ teacher: Teacher }>('/me/wishes', v.data))
            setBusy(false)
            if (!r) return
            patch.teacher(r.teacher)
            toast('已送出開課志願與偏好時段')
          }}
        >
          <Icon n="save" /> 送出志願
        </button>
        <button
          className="btn big grey"
          id="mwUndo"
          onClick={() => {
            if (dirty) {
              setW(init())
              setAvail(me.avail)
              toast('已還原為上次送出的內容')
            } else nav('/mine')
          }}
        >
          <Icon n="undo" /> {dirty ? '還原修改' : '返回課表'}
        </button>
      </div>
    </div>
  )
}
