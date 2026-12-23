// 系統設定 › 課程名稱：排課、開課志願、匯入開課總表共用的名稱清單
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { SUBJECT_KIND_KEYS, SUBJECT_KINDS, type Subject, type SubjectKind } from '@sched/shared'
import { api } from '../../lib/api'
import { run, useData, usePatch } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { FormBody } from '../../ui/FormBody'
import { confirmBox, openModal, toast } from '../../ui/store'
import { openSubjectForm, usageOf } from './SubjectForm'

const WHERE: Record<SubjectKind, string> = {
  lang: '四季班、暑期短期班的小班課程，也是老師填志願的選項',
  elective: '選修課，也是老師填志願的選項',
  tour: '遊學團的團體課程',
}

/** 用上移、下移調整；選單照這個順序排列 */
function OrderForm({ list }: { list: Subject[] }) {
  const patch = usePatch()
  const [l, setL] = useState(list)
  const move = (i: number, to: number) => {
    const n = [...l]
    n.splice(to, 0, ...n.splice(i, 1))
    setL(n)
  }
  const save = async () => {
    const r = await run(api.put<{ subjects: Subject[] }>('/subjects/order', { ids: l.map((s) => s.id) }))
    if (!r) return false
    patch.subjects(r.subjects)
    toast('順序已更新')
  }
  return (
    <FormBody onSave={save}>
      <p className="muted" style={{ marginTop: 0 }}>
        建立課程和填志願時，選單會照這個順序排列。
      </p>
      <ol className="ordl">
        {l.map((s, i) => (
          <li key={s.id}>
            <b>{i + 1}</b>
            <span>{s.name}</span>
            {!s.active && <span className="chip gy">停用</span>}
            <button
              type="button"
              className="btn xs vw"
              aria-label={`${s.name}上移`}
              disabled={!i}
              onClick={() => move(i, i - 1)}
            >
              <Icon n="up" />
            </button>
            <button
              type="button"
              className="btn xs vw dn"
              aria-label={`${s.name}下移`}
              disabled={i === l.length - 1}
              onClick={() => move(i, i + 1)}
            >
              <Icon n="up" />
            </button>
          </li>
        ))}
      </ol>
    </FormBody>
  )
}

export function SubjectsTab() {
  const d = useData()
  const patch = usePatch()
  const nav = useNavigate()
  const del = async (s: Subject) => {
    const ok = await confirmBox({
      title: '刪除課程名稱',
      kind: 'danger',
      okText: '刪除',
      msg: `確定刪除「${s.name}」？目前沒有課程或志願使用這個名稱。`,
    })
    if (!ok) return
    const r = await run(api.del<{ subjects: Subject[] }>('/subjects/' + s.id, {}))
    if (!r) return
    patch.subjects(r.subjects)
    toast(`已刪除課程名稱：${s.name}`)
  }
  return (
    <>
      <p className="muted" style={{ marginTop: 0 }}>
        建立課程、老師填志願、匯入開課總表都使用這份清單。
      </p>
      <div className="row">
        <button type="button" className="btn sm lime" id="sjAdd" onClick={() => openSubjectForm({})}>
          <Icon n="plus" /> 新增課程名稱
        </button>
        <button type="button" className="btn sm ol2" onClick={() => nav('/reports/import?type=courses')}>
          <Icon n="importFile" /> 匯入開課總表
        </button>
      </div>
      {SUBJECT_KIND_KEYS.map((k) => {
        const list = d.subjects.filter((s) => s.kind === k)
        return (
          <section key={k}>
            <div className="row hrow">
              <h3>
                {SUBJECT_KINDS[k]}（{list.length}）
              </h3>
              {list.length > 1 && (
                <button
                  type="button"
                  className="btn sm ol2 right"
                  onClick={() =>
                    openModal({
                      title: `調整${SUBJECT_KINDS[k]}的順序`,
                      cls: 'sm',
                      raw: true,
                      body: <OrderForm list={list} />,
                    })
                  }
                >
                  <Icon n="sort" /> 調整順序
                </button>
              )}
            </div>
            <p className="small muted" style={{ margin: '0 0 10px' }}>
              {WHERE[k]}
            </p>
            <div className="scroll">
              <table className="tbl z sjt">
                <thead>
                  <tr>
                    <th>課程名稱</th>
                    <th>英文名稱</th>
                    <th>開課數</th>
                    <th>老師志願</th>
                    <th>狀態</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {!list.length && (
                    <tr>
                      <td colSpan={6}>還沒有課程名稱，請按「新增課程名稱」。</td>
                    </tr>
                  )}
                  {list.map((s) => {
                    const u = usageOf(d, s)
                    return (
                      <tr key={s.id}>
                        <td>
                          <b>{s.name}</b>
                        </td>
                        <td>{s.en || <span className="muted">—</span>}</td>
                        <td>{u.courses ? `${u.courses} 門` : <span className="muted">—</span>}</td>
                        <td>{u.wishes ? `${u.wishes} 位` : <span className="muted">—</span>}</td>
                        <td>
                          <span
                            data-en={s.active ? 'Active' : 'Disabled'}
                            className={'pill ' + (s.active ? 'p-ok' : 'p-draft')}
                            style={{ fontSize: 12.5 }}
                          >
                            {s.active ? '啟用' : '停用'}
                          </span>
                        </td>
                        <td>
                          <div className="ops">
                            <button type="button" className="btn xs ed" onClick={() => openSubjectForm({ s })}>
                              <Icon n="pencil" /> 編輯
                            </button>
                            {!u.courses && !u.wishes && (
                              <button type="button" className="btn xs vw" onClick={() => del(s)}>
                                <Icon n="trash" /> 刪除
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )
      })}
    </>
  )
}
