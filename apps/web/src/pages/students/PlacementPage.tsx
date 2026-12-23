// 分班老師：學生級數（待判定／已判定／全部）
import { useState } from 'react'
import { scoreLevel } from '@sched/shared'
import { useData } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { toast } from '../../ui/store'
import { Check, hasLevel, LvChip, Options, Panel, SearchBox, sortStudents, TypeChip, usePager } from '../common'
import { LEVEL_OPTIONS, openBatchLevel, openGradeEdit, useChangeLevel } from './levels'

const TABS = [
  ['wait', '待判定'],
  ['done', '已判定'],
  ['all', '全部'],
] as const

export default function PlacementPage() {
  const d = useData()
  const change = useChangeLevel()
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('wait')
  const [f, setF] = useState({ sug: '', type: '', q: '' })
  const [sel, setSel] = useState<Set<string>>(new Set())
  const act = d.students.filter((s) => s.active)
  const wait = act.filter((s) => !hasLevel(s.level))
  const count = { wait: wait.length, done: act.length - wait.length, all: act.length }
  const base = tab === 'wait' ? wait : tab === 'done' ? act.filter((s) => hasLevel(s.level)) : act
  const q = f.q.trim().toLowerCase()
  const list = sortStudents(
    base.filter(
      (s) =>
        (!f.sug || s.sug === f.sug) &&
        (!f.type || s.type === f.type) &&
        (!q || (s.zh + s.en + s.id).toLowerCase().includes(q)),
    ),
    d.settings,
  )
  const p = usePager(list, 12, [tab, f.sug, f.type, f.q, d.term].join())
  const ids = p.items.map((s) => s.id)
  // 換季別、判定完之後，只算還在名單上的勾選
  const picked = [...sel].filter((id) => act.some((s) => s.id === id))
  const clear = () => setSel(new Set())
  const toggle = (list: string[], on: boolean) =>
    setSel((s) => {
      const n = new Set(s)
      list.forEach((id) => (on ? n.add(id) : n.delete(id)))
      return n
    })
  const filtered = !!(f.sug || f.type || q)
  return (
    <Panel
      title={
        <>
          [學生級數] <span className="sub">分班小組：{d.placers.join('、')}</span>
        </>
      }
    >
      <div className="tabs" role="tablist">
        {TABS.map(([k, l]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            className={tab === k ? 'on' : ''}
            onClick={() => {
              setTab(k)
              clear()
            }}
          >
            {l}（{count[k]}）
          </button>
        ))}
      </div>
      <div className="plbar">
        <div className="fld">
          <label htmlFor="pfSug">系統建議級數：</label>
          <select className="in" id="pfSug" value={f.sug} onChange={(e) => setF({ ...f, sug: e.target.value })}>
            <Options items={LEVEL_OPTIONS} placeholder="全部" />
          </select>
        </div>
        <div className="fld">
          <label htmlFor="pfType">學生類型：</label>
          <select className="in" id="pfType" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
            <Options
              placeholder="全部"
              items={[
                ['new', '新生'],
                ['cont', '延續生'],
                ['ret', '回流生'],
              ]}
            />
          </select>
        </div>
        <div className="fld plq">
          <label htmlFor="pfQ">搜尋：</label>
          <SearchBox id="pfQ" value={f.q} onChange={(q) => setF({ ...f, q })} placeholder="請輸入姓名/學號搜尋" />
        </div>
      </div>
      <div className="plact">
        <Check
          checked={ids.length > 0 && ids.every((i) => sel.has(i))}
          onChange={(v) => toggle(ids, v)}
          disabled={!ids.length}
        >
          本頁全選
        </Check>
        <span className="muted">已勾選 {picked.length} 位</span>
        <button
          type="button"
          className="btn sm ol2"
          onClick={() => (picked.length ? change(picked, 'sug', { done: clear }) : toast('請先勾選學生'))}
        >
          <Icon n="check" /> 套用系統建議
        </button>
        <button type="button" className="btn sm pri" onClick={() => openBatchLevel(picked, clear)}>
          <Icon n="pencil" /> 批次判定級數
        </button>
      </div>
      {list.length ? (
        <>
          <div className="scroll">
            <table className="tbl pltb">
              <thead>
                <tr>
                  <th></th>
                  <th>學生姓名</th>
                  <th>學號</th>
                  <th>國籍</th>
                  <th>類型</th>
                  <th>聽力</th>
                  <th>閱讀</th>
                  <th>綜合</th>
                  <th>系統建議</th>
                  <th>判定級數</th>
                  <th>判定紀錄</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {p.items.map((s) => (
                  <tr key={s.id} className={hasLevel(s.level) ? '' : 'wt'}>
                    <td>
                      <input
                        type="checkbox"
                        checked={sel.has(s.id)}
                        aria-label={'勾選 ' + s.zh}
                        onChange={(e) => toggle([s.id], e.target.checked)}
                      />
                    </td>
                    <td>
                      <b>{s.zh}</b>
                      <small>{s.en}</small>
                    </td>
                    <td>{s.id}</td>
                    <td>{s.nat}</td>
                    <td>
                      <TypeChip s={s} />
                    </td>
                    {(['listen', 'read', 'total'] as const).map((k) => (
                      <td key={k} title={s.tests[k] ? `對應 ${scoreLevel(s.tests[k])}級` : undefined}>
                        {s.tests[k] || '—'}
                      </td>
                    ))}
                    <td>
                      <LvChip l={s.sug} />
                    </td>
                    <td>
                      <select
                        className="in"
                        aria-label={s.zh + ' 判定級數'}
                        value={hasLevel(s.level) ? s.level : ''}
                        onChange={(e) => e.target.value && change([s.id], e.target.value)}
                      >
                        <Options items={LEVEL_OPTIONS} placeholder={hasLevel(s.level) ? undefined : '請選擇'} />
                      </select>
                    </td>
                    <td>
                      {hasLevel(s.level) ? (
                        <>
                          {s.judgeBy || '系統匯入'}
                          <small title={s.judgeWhy || undefined}>
                            {s.judgeAt ?? s.enroll.slice(0, 10)}
                            {s.judgeWhy ? '・已改判' : ''}
                          </small>
                        </>
                      ) : (
                        <span className="pill p-amb">待判定</span>
                      )}
                    </td>
                    <td>
                      <button type="button" className="btn xs vw" onClick={() => openGradeEdit(s.id)}>
                        <Icon n="eye" /> 詳細
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {p.bar}
        </>
      ) : (
        <p className="muted plnone">
          {tab === 'wait' && !filtered ? '所有學生都已判定完成。' : '沒有符合條件的學生。'}
        </p>
      )}
    </Panel>
  )
}
