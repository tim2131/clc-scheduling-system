import { useState } from 'react'
import {
  NATIONALITIES,
  slotCodesOf,
  slotLabel,
  SPECIAL_STATUSES,
  studentCreateSchema,
  type Student,
} from '@sched/shared'
import { api } from '../../lib/api'
import { run, useData, usePatch, withTerm } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { closeModal, openModal, toast } from '../../ui/store'
import { FieldError, Options } from '../common'

function AddBody() {
  const d = useData()
  const patch = usePatch()
  const tour = d.program === 'tour'
  const groups = tour ? [...new Set(d.students.map((s) => s.special))] : [...SPECIAL_STATUSES]
  const [v, setV] = useState({
    zh: '',
    en: '',
    nat: NATIONALITIES[0] as string,
    code: Object.keys(slotCodesOf(d.program))[0]!,
    special: groups[0] ?? '',
  })
  const [err, setErr] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const set = (p: Partial<typeof v>) => {
    setV({ ...v, ...p })
    setErr({})
  }
  const save = async () => {
    const p = studentCreateSchema.safeParse(v)
    if (!p.success) {
      const e: Record<string, string> = {}
      for (const i of p.error.issues) e[String(i.path[0])] ??= i.message
      setErr(e)
      return
    }
    setBusy(true)
    const r = await run(api.post<{ students: Student[] }>(withTerm('/students', d.term), p.data))
    setBusy(false)
    if (!r) return
    patch.students(r.students)
    closeModal()
    toast('已新增學生 ' + v.zh)
  }
  return (
    <>
      <div className="mb">
        <div className="grid2">
          <div className="fld">
            <label htmlFor="naZh">中文姓名：</label>
            <input
              className={'in' + (err.zh ? ' bad' : '')}
              id="naZh"
              value={v.zh}
              maxLength={16}
              autoFocus
              onChange={(e) => set({ zh: e.target.value })}
            />
            <FieldError msg={err.zh} />
          </div>
          <div className="fld">
            <label htmlFor="naEn">英文姓名：</label>
            <input
              className={'in' + (err.en ? ' bad' : '')}
              id="naEn"
              value={v.en}
              maxLength={32}
              onChange={(e) => set({ en: e.target.value })}
            />
            <FieldError msg={err.en} />
          </div>
          <div className="fld">
            <label htmlFor="naNat">國籍：</label>
            <select className="in" id="naNat" value={v.nat} onChange={(e) => set({ nat: e.target.value })}>
              <Options items={NATIONALITIES} />
            </select>
          </div>
          <div className="fld">
            <label htmlFor="naCode">編號時段：</label>
            <select className="in" id="naCode" value={v.code} onChange={(e) => set({ code: e.target.value })}>
              <Options items={Object.keys(slotCodesOf(d.program)).map((k) => [k, slotLabel(k, d.program)] as const)} />
            </select>
          </div>
          <div className="fld">
            <label htmlFor="naSp">{tour ? '團別' : '特殊身分'}：</label>
            <select className="in" id="naSp" value={v.special} onChange={(e) => set({ special: e.target.value })}>
              <Options items={groups} />
            </select>
          </div>
          <div className="fld">
            <label htmlFor="naTerm">報名季別：</label>
            <input className="in" id="naTerm" value={d.term} readOnly title="依目前選擇的季別" />
          </div>
        </div>
        <div className="note blue" style={{ marginTop: 14 }}>
          <Icon n="shield" c="#4a5b66" />
          <div>不需填寫護照／居留證號碼、電子郵件與電話。</div>
        </div>
      </div>
      <div className="mf">
        <button type="button" className="btn big pri" disabled={busy} onClick={save}>
          <Icon n="save" /> 新增
        </button>
        <button type="button" className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回取消
        </button>
      </div>
    </>
  )
}
export const openStudentAdd = () => openModal({ title: '新增學生', raw: true, body: <AddBody /> })
