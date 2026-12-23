// 遊學團：學生以團為單位，不分級
import { useState } from 'react'
import { daysName, hs } from '@sched/shared'
import { useData } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { Options, Panel, SearchBox, usePager } from '../common'
import { openStudentAdd } from './StudentAdd'

export function TourStudents() {
  const d = useData()
  const [g, setG] = useState('')
  const [q, setQ] = useState('')
  const act = d.students.filter((s) => s.active)
  const groups = [...new Set(act.map((s) => s.special))]
  const k = q.trim().toLowerCase()
  const list = act.filter((s) => (!g || s.special === g) && (!k || (s.zh + s.en + s.id).toLowerCase().includes(k)))
  const p = usePager(list, 12, g + q)
  return (
    <Panel
      title={
        <>
          [遊學團學生] <span className="sub">不分級，以團為單位排課</span>
        </>
      }
    >
      <div className="plbar">
        <div className="fld">
          <label htmlFor="gfG">團別 :</label>
          <select className="in" id="gfG" value={g} onChange={(e) => setG(e.target.value)}>
            <Options
              placeholder="全部團別"
              items={groups.map((x) => [x, `${x}（${act.filter((s) => s.special === x).length} 人）`] as const)}
            />
          </select>
        </div>
        <div className="fld plq">
          <label htmlFor="gfQ">搜尋 :</label>
          <SearchBox id="gfQ" value={q} onChange={setQ} placeholder="請輸入姓名/學號搜尋" />
        </div>
        <button type="button" className="btn sm pri" onClick={openStudentAdd}>
          <Icon n="userPlus" /> 新增學生
        </button>
      </div>
      <div className="scroll">
        <table className="tbl z">
          <thead>
            <tr>
              <th>學生姓名</th>
              <th>學號</th>
              <th>國籍</th>
              <th>團別</th>
              <th>班別</th>
              <th>上課時段</th>
            </tr>
          </thead>
          <tbody>
            {p.items.map((s) => {
              const c = d.studentCourses(s.id)
              return (
                <tr key={s.id}>
                  <td>
                    <b>{s.zh}</b> {s.en}
                  </td>
                  <td>{s.id}</td>
                  <td>{s.nat}</td>
                  <td>{s.special}</td>
                  <td>{c.map((x) => x.code).join('、') || <span className="muted">未編班</span>}</td>
                  <td>{c.map((x) => `${daysName(x.days)} ${hs(x.start)}`).join('、') || '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {!list.length && <p className="muted plnone">沒有符合條件的學生。</p>}
      {p.bar}
    </Panel>
  )
}
