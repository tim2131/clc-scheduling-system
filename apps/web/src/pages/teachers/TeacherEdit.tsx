import { useState } from 'react'
import { teacherSchema, type Teacher } from '@sched/shared'
import { api } from '../../lib/api'
import { run, useData, usePatch } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { closeModal, confirmBox, openModal, toast } from '../../ui/store'
import { Check, FieldError, Options } from '../common'
import { fromWishState, LevelPicker, toWishState, WishEditor } from './WishEditor'

const TITLES = ['專任講師', '兼任講師', '排課老師／專任講師', '助理教授']

function TeacherForm({ id }: { id: string | null }) {
  const d = useData()
  const patch = usePatch()
  const orig = id ? d.tById(id) : undefined
  const isNew = !orig
  const nextId = 'T' + String(d.teachers.length + 1).padStart(3, '0')
  const [x, setX] = useState<Omit<Teacher, 'id' | 'hist' | 'extra' | 'wishAt' | 'last'>>(
    orig ?? {
      name: '',
      title: '兼任講師',
      type: '兼任',
      base: 12,
      max: 24,
      online: false,
      lv: [],
      wishes: null,
      others: [],
      active: true,
    },
  )
  const [w, setW] = useState(() => toWishState(orig))
  const [err, setErr] = useState<Record<string, string>>({})
  const h = id ? d.tHours(id) : 0
  const st = orig ? d.tState(orig) : null

  const save = async () => {
    const body = { ...x, ...fromWishState(w) }
    const v = teacherSchema.safeParse(body)
    if (!v.success) {
      const e: Record<string, string> = {}
      for (const i of v.error.issues) e[String(i.path[0])] ??= i.message
      setErr(e)
      return toast(Object.values(e)[0] ?? '資料不完整')
    }
    if (isNew) {
      const r = await run(api.post<{ teachers: Teacher[] }>('/teachers', v.data))
      if (!r) return
      patch.teachers(r.teachers)
    } else {
      const r = await run(api.patch<{ teacher: Teacher }>('/teachers/' + id, v.data))
      if (!r) return
      patch.teacher(r.teacher)
    }
    closeModal()
    toast(isNew ? `已新增 ${x.name} 老師` : `已更新 ${x.name} 老師資料`)
  }

  const toggleActive = async () => {
    if (!orig) return
    if (orig.active) {
      const ok = await confirmBox({
        title: '停用教師',
        okText: '確認停用',
        msg: `停用 ${orig.name} 老師後，排課時將不再顯示於可授課教師清單（既有課程不受影響）。`,
      })
      if (!ok) return
    }
    const r = await run(api.patch<{ teacher: Teacher }>('/teachers/' + orig.id, { active: !orig.active }))
    if (!r) return
    patch.teacher(r.teacher)
    closeModal()
    toast(orig.name + (orig.active ? ' 老師已停用' : ' 老師已啟用'))
  }

  return (
    <>
      <div className="mb">
        <div className="mside">
          <div className="pc">
            <Icon n="avatar" c="#2f3e46" />
            <p>教師姓名：{x.name}</p>
            <p>職稱：{x.title}</p>
            <p>編號：{orig?.id ?? nextId}</p>
          </div>
          <div>
            <h3>基本資料</h3>
            <div className="box">
              <div className="grid2">
                <div className="fld">
                  <label htmlFor="teN">姓名 :</label>
                  <input
                    className={'in' + (err.name ? ' bad' : '')}
                    id="teN"
                    value={x.name}
                    maxLength={16}
                    placeholder="請輸入姓名"
                    onChange={(e) => setX({ ...x, name: e.target.value })}
                  />
                  <FieldError msg={err.name} />
                </div>
                <div className="fld">
                  <label htmlFor="teTi">職稱 :</label>
                  <select
                    className="in"
                    id="teTi"
                    value={x.title}
                    onChange={(e) => setX({ ...x, title: e.target.value })}
                  >
                    <Options items={TITLES.includes(x.title) ? TITLES : [x.title, ...TITLES]} />
                  </select>
                </div>
                <div className="fld">
                  <label>教師編號 :</label>
                  <input className="in" value={orig?.id ?? nextId + '（儲存後產生）'} readOnly />
                </div>
                <div className="fld">
                  <label htmlFor="teTy">專兼任狀態 :</label>
                  <select
                    className="in"
                    id="teTy"
                    value={x.type}
                    onChange={(e) => setX({ ...x, type: e.target.value as Teacher['type'] })}
                  >
                    <Options items={['專任', '兼任']} />
                  </select>
                </div>
              </div>
            </div>
            <h3>開課志願序</h3>
            <div className="box">
              <WishEditor value={w} onChange={setW} />
              <FieldError msg={err.others} />
            </div>
            <h3>可授課級數</h3>
            <div className="box">
              <LevelPicker value={x.lv} onChange={(lv) => setX({ ...x, lv })} />
            </div>
            <h3>排課設定</h3>
            <div className="box">
              <div className="grid2">
                <div className="fld">
                  <label htmlFor="teB">基本授課時數（每週） :</label>
                  <div className="unit">
                    <input
                      className="in"
                      id="teB"
                      type="number"
                      min={1}
                      max={40}
                      value={x.base}
                      onChange={(e) => setX({ ...x, base: Math.max(1, Math.min(40, Number(e.target.value) || 1)) })}
                    />
                    <span>小時</span>
                  </div>
                </div>
                <div className="fld">
                  <label>目前已排課時數（當週） :</label>
                  <div className="val">
                    {h} 小時{' '}
                    {st && (
                      <span className="chip" style={{ background: st.bg }}>
                        {st.label}
                      </span>
                    )}
                    {id && (
                      <small className="muted" style={{ display: 'block' }}>
                        {d.tSplit(id)}
                      </small>
                    )}
                  </div>
                </div>
                <div className="fld">
                  <label htmlFor="teM">總時數上限 :</label>
                  <div className="unit">
                    <input
                      className={'in' + (err.max ? ' bad' : '')}
                      id="teM"
                      type="number"
                      min={1}
                      max={60}
                      value={x.max}
                      onChange={(e) => setX({ ...x, max: Math.max(1, Math.min(60, Number(e.target.value) || 1)) })}
                    />
                    <span>小時</span>
                  </div>
                  <FieldError msg={err.max} />
                </div>
                <div className="fld">
                  <label>特殊標記 :</label>
                  <div className="cbs" style={{ paddingTop: 4 }}>
                    <span className="chip gy">{x.type}教師</span>
                    <Check checked={x.online} onChange={(online) => setX({ ...x, online })}>
                      可配合線上授課
                    </Check>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="mf">
        <button className="btn big pri" id="teSave" onClick={save}>
          <Icon n="save" /> 儲存修改
        </button>
        <button className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回取消
        </button>
        {!isNew && (
          <button className="btn big rd" id="teDis" onClick={toggleActive}>
            {orig!.active ? '停用教師' : '啟用教師'}
          </button>
        )}
      </div>
    </>
  )
}

export function openTeacherEdit(id: string | null, name?: string) {
  openModal({
    title: id ? `編輯教師資料${name ? ' - ' + name + ' 老師' : ''}` : '新增教師',
    raw: true,
    body: <TeacherForm id={id} />,
  })
}
