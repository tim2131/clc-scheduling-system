// 學生換班：選新的班級，先檢查時間、級數、人數，換完可以復原
import { useState } from 'react'
import { courseTime, studentIssues, type Course } from '@sched/shared'
import { api } from '../../lib/api'
import { run, useData, usePatch } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { openModal, snack, toast } from '../../ui/store'
import { Check, LvChip } from '../common'
import { IssueTable, useIgnore } from '../issues'
import { openCourseView } from './CourseView'

function TransferBody({ sid, cid }: { sid: string; cid: string }) {
  const d = useData()
  const patch = usePatch()
  const ignore = useIgnore()
  const [to, setTo] = useState('')
  const [ig, setIg] = useState(false)
  const [busy, setBusy] = useState(false)
  const s = d.sById(sid)
  const c = d.cById(cid)
  if (!s || !c)
    return (
      <div className="mb">
        <p>找不到學生或課程，請關閉後重試。</p>
      </div>
    )
  const opts = d.list
    .filter((x) => x.type !== '選修' && x.id !== cid && !x.students.includes(sid))
    .sort((a, b) => a.start - b.start || (a.code < b.code ? -1 : 1))
  const label = (x: Course) => `${x.code} ${x.name}・${courseTime(x)}（${x.students.length}/${x.cap} 人）`
  const group = (n: string, l: Course[]) =>
    l.length > 0 && (
      <optgroup label={n}>
        {l.map((x) => (
          <option key={x.id} value={x.id}>
            {label(x)}
          </option>
        ))}
      </optgroup>
    )
  const t = d.cById(to)
  const rows = t
    ? studentIssues([s], { days: t.days, start: t.start, dur: t.dur, exclude: [cid] }, d.list, {
        term: d.term,
        program: d.program,
        checkPref: true,
        level: t.level,
      }).filter((r) => !d.isIgnored(r.key))
    : []
  const room = t && d.rById(t.room)
  const n = t ? t.students.length + 1 : 0
  const hard = !t
    ? ''
    : room && n > room.cap
      ? `${t.code} 換入後共 ${n} 人，超過 ${room.name} 容納 ${room.cap} 人`
      : n > t.cap
        ? `${t.code} 換入後共 ${n} 人，超過人數上限 ${t.cap} 人`
        : ''
  const warn = !!hard || rows.length > 0
  const go = async () => {
    if (!t) return
    setBusy(true)
    const at = c.students.indexOf(sid)
    const r = await run(api.post<{ courses: Course[] }>('/courses/transfer', { student: sid, from: cid, to: t.id }))
    setBusy(false)
    if (!r) return
    if (ig) ignore(rows.map((x) => ({ key: x.key, label: `${x.name} ${x.kind}：${x.detail}` })))
    patch.courses(r.courses)
    openCourseView(t.id)
    snack(`${s.zh} 已從 ${c.code} 換到 ${t.code}（${courseTime(t)}）`, async () => {
      const u = await run(
        api.post<{ courses: Course[] }>('/courses/transfer', { student: sid, from: t.id, to: cid, at }),
      )
      if (!u) return
      patch.courses(u.courses)
      toast('已復原')
    })
  }
  return (
    <>
      <div className="mb">
        <div className="trf">
          <div>
            <span>學生</span>
            <b>
              {s.zh}（{s.en}） <LvChip l={s.level} />
            </b>
          </div>
          <div>
            <span>目前班級</span>
            <b>
              {c.code} {c.name}・{courseTime(c)}
            </b>
          </div>
          <div>
            <span>換到</span>
            <select
              className="in"
              aria-label="換到哪一班"
              value={to}
              onChange={(e) => {
                setTo(e.target.value)
                setIg(false)
              }}
            >
              <option value="">請選擇班級</option>
              {group(
                '同級數',
                opts.filter((x) => x.level === c.level),
              )}
              {group(
                '其他級數',
                opts.filter((x) => x.level !== c.level),
              )}
            </select>
          </div>
        </div>
        {hard && (
          <div className="note red" style={{ marginTop: 16 }}>
            <Icon n="warn" c="#b83a2e" />
            <div>{hard}</div>
          </div>
        )}
        {rows.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <IssueTable rows={rows} />
            <div className="issig">
              <Check checked={ig} onChange={setIg}>
                請忽略：以上提醒之後不再跳出
              </Check>
            </div>
          </div>
        )}
        {t && !warn && (
          <div className="note blue" style={{ marginTop: 16 }}>
            <Icon n="check" c="#28737d" />
            <div>時間、級數和人數都符合，可以換班。</div>
          </div>
        )}
      </div>
      <div className="mf">
        <button type="button" className="btn big pri" disabled={!t || busy} onClick={go}>
          <Icon n="swap" /> {warn ? '仍要換班' : '確認換班'}
        </button>
        <button type="button" className="btn big grey" onClick={() => openCourseView(cid)}>
          <Icon n="undo" /> 返回取消
        </button>
      </div>
    </>
  )
}
export const openTransfer = (sid: string, cid: string) =>
  openModal({ title: '學生換班', cls: 'mid', raw: true, body: <TransferBody sid={sid} cid={cid} /> })
