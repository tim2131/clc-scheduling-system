// 遊學團：學生以團為單位，不分級
import { useState } from 'react'
import { daysName, hs } from '@sched/shared'
import { found } from '../../lib/search'
import { useData } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { Options, Panel, SearchBox, usePager } from '../common'
import { openTour } from '../settings/TermsTab'
import { openStudentAdd } from './StudentAdd'

export function TourStudents() {
  const d = useData()
  const [g, setG] = useState('')
  const [q, setQ] = useState('')
  const act = d.students.filter((s) => s.active)
  // 團別由「管理團別」維護；還沒有學生的團也列出來
  const groups = [...new Set([...d.cur.groups.map((x) => x.name), ...act.map((s) => s.special)])]
  const list = act.filter((s) => (!g || s.special === g) && found(q, s.zh, s.en, s.id))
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
        {!d.locked && d.can('admin') && (
          <>
            <button type="button" className="btn sm pri" onClick={openStudentAdd}>
              <Icon n="userPlus" /> 新增學生
            </button>
            <button type="button" className="btn sm ol2" onClick={() => openTour(d.cur, d.groupsOf(d.term))}>
              <Icon n="pencil" /> 管理團別
            </button>
          </>
        )}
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
      {!list.length && (
        <p className="muted plnone">{act.length ? '沒有符合條件的學生。' : '這一梯還沒有學生，按「新增學生」加入。'}</p>
      )}
      {p.bar}
    </Panel>
  )
}
