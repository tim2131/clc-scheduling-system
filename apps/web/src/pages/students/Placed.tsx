// 學生分班結果：每位學生要上的班別、課程、時間和教室，匯出後用來通知學生
import { daysName, timeRange, type Course } from '@sched/shared'
import { downloadXlsx, printTable } from '../../lib/export'
import { useData } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { closeModal, openModal, toast } from '../../ui/store'

const NAME = '學生分班結果'
const HEAD = ['學號', '中文姓名', '英文姓名', '班別', '課程名稱', '上課日', '上課時間', '教室', '授課教師']
/** 草稿還會調整，不算編班完成 */
export const isPlaced = (c: Course) => c.status !== '草稿' && c.students.length > 0

function Placed() {
  const d = useData()
  const list = d.list
    .filter(isPlaced)
    .sort((a, b) => Number(a.type === '選修') - Number(b.type === '選修') || a.code.localeCompare(b.code))
    .flatMap((c) => c.students.map((id) => ({ c, s: d.sById(id) })))
    .flatMap(({ c, s }) => (s?.active ? [{ c, s }] : []))
  const placed = new Set(list.map((x) => x.s.id))
  const wait = d.students.filter((s) => s.active && !placed.has(s.id)).length
  const rows = list.map(({ c, s }) => [
    s.id,
    s.zh,
    s.en,
    c.code,
    c.name,
    daysName(c.days),
    timeRange(c),
    c.room || '未排教室',
    d.tName(c.teacher),
  ])
  return (
    <>
      <div className="mb">
        <div className="row" style={{ marginBottom: 12 }}>
          <span className="chip gy">{d.term}</span>
          <span className="chip gy">已編班 {placed.size} 位</span>
          {wait > 0 && <span className="chip amb">{wait} 位未編班或課程還是草稿，不會匯出</span>}
        </div>
        <div className="scroll" style={{ maxHeight: 420 }}>
          <table className="tbl z plcd">
            <thead>
              <tr>
                <th>學號</th>
                <th>姓名</th>
                <th>班別</th>
                <th>課程名稱</th>
                <th>上課時間</th>
                <th>教室</th>
                <th>授課教師</th>
              </tr>
            </thead>
            <tbody>
              {list.map(({ c, s }) => (
                <tr key={c.id + s.id}>
                  <td className="mono">{s.id}</td>
                  <td>
                    <b>{s.zh}</b>
                    <span className="nm2">{s.en}</span>
                  </td>
                  <td>
                    <b className="nw">{c.code}</b>
                  </td>
                  <td>{c.name}</td>
                  <td>
                    <span className="nw">{daysName(c.days)}</span> <span className="nw">{timeRange(c)}</span>
                  </td>
                  <td>{c.room || <span className="muted">未排教室</span>}</td>
                  <td>{c.teacher ? d.tName(c.teacher) : <span className="muted">未排教師</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="mf">
        <button
          type="button"
          className="btn big blue"
          disabled={!rows.length}
          onClick={async () => {
            await downloadXlsx(NAME, HEAD, rows)
            toast(NAME + '.xlsx 已下載')
          }}
        >
          <Icon n="excel" /> 匯出 Excel
        </button>
        <button
          type="button"
          className="btn big red"
          disabled={!rows.length}
          onClick={() =>
            toast(
              printTable(`${d.term} ${NAME}`, HEAD, rows)
                ? '已開啟列印視窗，請選擇「另存為 PDF」'
                : '瀏覽器擋住了彈出視窗，請允許後再試',
            )
          }
        >
          <Icon n="pdf" /> 匯出 PDF
        </button>
        <button type="button" className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回
        </button>
      </div>
    </>
  )
}
export const openPlaced = () => openModal({ title: `${NAME}・匯出預覽`, cls: 'lg', raw: true, body: <Placed /> })
