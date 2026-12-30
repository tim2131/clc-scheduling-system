// 老師：課程管理（只能查看自己的課程與學生名單）
import { levelName, timeLabel, weeklyHours } from '@sched/shared'
import { shortTerm, useData } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { openCourseView, openExportPreview } from '../calendar/CourseView'
import { Panel } from '../common'

export default function MyCoursesPage() {
  const d = useData()
  const me = d.tById(d.me.teacherId ?? '')
  const list = d.list
    .filter((c) => c.teacher === me?.id && c.status === '正常')
    .sort((a, b) => a.start - b.start || a.days[0]! - b.days[0]!)
  const hours = list.reduce((a, c) => a + weeklyHours(c), 0)
  if (!me)
    return (
      <Panel title="[課程管理]">
        <p>這個帳號沒有連結教師資料，請聯絡管理者。</p>
      </Panel>
    )
  return (
    <Panel
      title={
        <>
          [課程管理]{' '}
          <span className="sub">
            {me.name} 老師・{d.term}
          </span>
        </>
      }
    >
      <div className="note blue" style={{ marginBottom: 20 }}>
        <Icon n="info" c="#4a5b66" />
        <div>這裡可以查看您的課程和學生名單。課程由排課老師安排，如需調整請聯絡排課老師。</div>
      </div>
      {list.length ? (
        <>
          <div className="row" style={{ margin: '0 0 14px' }}>
            <span>
              共 <b>{list.length}</b> 門課，每週 <b>{hours}</b> 小時
              <span className="muted">
                （只計算{shortTerm(d.cur)}；全部授課共 {d.tHours(me.id)} 小時）
              </span>
            </span>
            <button
              type="button"
              className="btn sm blue right"
              onClick={() => openExportPreview(`${me.name} 老師課程`, 'Excel', list)}
            >
              <Icon n="export" /> 匯出
            </button>
          </div>
          <div className="scroll">
            <table className="tbl z">
              <thead>
                <tr>
                  <th>課程名稱</th>
                  <th>班別</th>
                  <th>級數</th>
                  <th>上課時段</th>
                  <th>教室</th>
                  <th>學生人數</th>
                  <th>狀態</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <b>{c.name}</b>
                    </td>
                    <td>{c.code}</td>
                    <td>{c.type === '選修' ? '不分級' : levelName(c.level)}</td>
                    <td>{timeLabel(c)}</td>
                    <td>{d.rName(c.room)}</td>
                    <td>{c.type === '選修' ? '選課中' : `${c.students.length}/${c.cap} 人`}</td>
                    <td>
                      <span className={'pill ' + (c.status === '正常' ? 'p-ok' : 'p-draft')}>{c.status}</span>
                    </td>
                    <td>
                      <button type="button" className="btn xs vw" onClick={() => openCourseView(c.id)}>
                        <Icon n="eye" /> 查看名單
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p className="muted plnone">您在{d.term}目前沒有課程。</p>
      )}
    </Panel>
  )
}
