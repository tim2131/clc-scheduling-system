import { useState } from 'react'
import { DAYS, ELECTIVES, HOURS, hs, LEVELS, SUBJECTS, teacherSchema, type Teacher } from '@sched/shared'
import { api } from '../../lib/api'
import { run, useData, usePatch } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { closeModal, confirmBox, openModal, toast } from '../../ui/store'
import { FieldError, Options } from '../common'

const ALL_WISHES = [
  ...SUBJECTS.flatMap((s) => LEVELS.slice(0, 4).map((l) => s + ' ' + l + '級')),
  ...ELECTIVES.map((e) => e + ' (選修)'),
]
const TITLES = ['專任講師', '兼任講師', '排課老師／專任講師', '助理教授']

/** 開課志願（第一～三志願＋其他＋無回應），教師編輯與老師自己填寫共用 */
export function WishEditor({
  wishes,
  others,
  noResp,
  onChange,
}: {
  wishes: string[]
  others: string[]
  noResp: boolean
  onChange: (v: { wishes: string[]; others: string[]; noResp: boolean }) => void
}) {
  return (
    <div id="wishBox">
      {[0, 1, 2].map((i) => (
        <div key={i} className="row" style={{ marginBottom: 8, flexWrap: 'nowrap' }}>
          <span style={{ width: 76, flex: 'none' }}>第{'一二三'[i]}志願</span>
          <select
            className="in"
            aria-label={`第${'一二三'[i]}志願`}
            value={wishes[i] ?? ''}
            disabled={noResp}
            onChange={(e) => {
              const w = [...wishes]
              w[i] = e.target.value
              onChange({ wishes: w, others, noResp })
            }}
          >
            <Options placeholder="（未填）" items={ALL_WISHES} />
          </select>
        </div>
      ))}
      <div id="othBox">
        {others.map((o, i) => (
          <div key={i} className="row oth" style={{ marginBottom: 8, flexWrap: 'nowrap' }}>
            <span style={{ width: 76, flex: 'none' }}>其他</span>
            <input
              className="in"
              value={o}
              maxLength={24}
              placeholder="自填課程，例如：商用華語"
              aria-label="其他志願"
              onChange={(e) =>
                onChange({ wishes, others: others.map((x, j) => (j === i ? e.target.value : x)), noResp })
              }
            />
            <button
              className="tbtn"
              style={{ color: '#999' }}
              aria-label="刪除"
              onClick={() => onChange({ wishes, others: others.filter((_, j) => j !== i), noResp })}
            >
              <Icon n="trash" />
            </button>
          </div>
        ))}
      </div>
      <div className="cbrow" style={{ marginTop: 4 }}>
        <button
          className="btn xs"
          style={{ background: 'var(--teal)', color: '#fff' }}
          id="addOth"
          disabled={others.length >= 10}
          onClick={() => onChange({ wishes, others: [...others, ''], noResp })}
        >
          <Icon n="plus" /> 新增「其他」志願
        </button>
        <label className="cb">
          <input
            type="checkbox"
            id="noResp"
            checked={noResp}
            onChange={(e) => onChange({ wishes, others, noResp: e.target.checked })}
          />{' '}
          標記為「無回應」
        </label>
      </div>
    </div>
  )
}

/** 偏好時段矩陣（點格子切換） */
export function AvailGrid({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const set = new Set(value)
  return (
    <div className="scroll">
      <table className="tbl c avm" style={{ fontSize: 12.5 }}>
        <thead>
          <tr>
            <th>時段</th>
            {DAYS.slice(0, 6).map((d) => (
              <th key={d}>{d.slice(1)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {HOURS.slice(0, -1).map((h) => (
            <tr key={h}>
              <td>{hs(h)}</td>
              {[1, 2, 3, 4, 5, 6].map((d) => {
                const k = `${d}-${h}`
                const on = set.has(k)
                return (
                  <td
                    key={d}
                    role="checkbox"
                    aria-checked={on}
                    aria-label={`${DAYS[d - 1]} ${hs(h)}`}
                    tabIndex={0}
                    style={{ cursor: 'pointer', padding: 4, background: on ? '#e3efee' : '#fff' }}
                    onClick={() => onChange(on ? value.filter((x) => x !== k) : [...value, k])}
                    onKeyDown={(e) =>
                      (e.key === ' ' || e.key === 'Enter') &&
                      (e.preventDefault(), onChange(on ? value.filter((x) => x !== k) : [...value, k]))
                    }
                  >
                    {on ? '✓' : ''}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export const cleanWishes = (v: { wishes: string[]; others: string[]; noResp: boolean }) => {
  const wishes = v.noResp ? null : v.wishes.filter(Boolean)
  return {
    wishes: wishes && wishes.length ? wishes : null,
    others: v.others
      .map((o) => o.trim())
      .filter(Boolean)
      .map((o) => (o.startsWith('其他：') ? o : '其他：' + o)),
  }
}

function TeacherForm({ id }: { id: string | null }) {
  const d = useData()
  const patch = usePatch()
  const orig = id ? d.tById(id) : undefined
  const isNew = !orig
  const nextId = 'T' + String(d.teachers.length + 1).padStart(3, '0')
  const [x, setX] = useState<Omit<Teacher, 'id' | 'hist' | 'extra'>>(
    orig ?? {
      name: '',
      title: '兼任講師',
      type: '兼任',
      base: 12,
      lv: [],
      wishes: null,
      others: [],
      avail: [],
      active: true,
    },
  )
  const [w, setW] = useState({
    wishes: x.wishes ?? [],
    others: x.others.map((o) => o.replace('其他：', '')),
    noResp: !x.wishes,
  })
  const [err, setErr] = useState<Record<string, string>>({})
  const h = id ? d.tHours(id) : 0
  const st = orig ? d.tState(orig) : null

  const save = async () => {
    const body = { ...x, ...cleanWishes(w) }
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
                <div className="fld" style={{ gridColumn: '1/-1' }}>
                  <label>可授課程等級 :</label>
                  <div className="cbrow">
                    {LEVELS.map((l) => (
                      <label className="cb" key={l}>
                        <input
                          type="checkbox"
                          checked={x.lv.includes(l)}
                          onChange={(e) =>
                            setX({ ...x, lv: e.target.checked ? [...x.lv, l].sort() : x.lv.filter((y) => y !== l) })
                          }
                        />
                        {l}級
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <h3>開課志願序</h3>
            <div className="box">
              <WishEditor {...w} onChange={setW} />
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
                  </div>
                </div>
                <div className="fld">
                  <label>總時數上限 :</label>
                  <input className="in" value={x.base * 2 + ' 小時'} readOnly />
                </div>
                <div className="fld">
                  <label>特殊標記 :</label>
                  <div className="cbs" style={{ paddingTop: 4 }}>
                    <span className="chip gy">{x.type}教師</span>
                  </div>
                </div>
              </div>
              <label className="lab" style={{ marginTop: 24 }}>
                選擇偏好時段（可複選，點選時間矩陣）：
              </label>
              <AvailGrid value={x.avail} onChange={(avail) => setX({ ...x, avail })} />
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
