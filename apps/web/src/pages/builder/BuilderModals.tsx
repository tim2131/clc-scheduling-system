import { useData } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { closeModal, openModal } from '../../ui/store'
import { openStudentEdit } from '../students/StudentEdit'

function HistBody({ tid }: { tid: string }) {
  const d = useData()
  const tc = d.tById(tid)
  return (
    <>
      <div className="mb">
        <div className="note blue" style={{ marginBottom: 14 }}>
          <Icon n="info" c="#4a5b66" />
          <div>
            系統比對近四季授課紀錄（科目＋級數），排課時在教師卡片顯示「曾授」標籤，協助判斷老師是否上過類似課程。
          </div>
        </div>
        <table className="tbl z">
          <thead>
            <tr>
              <th>季別</th>
              <th>科目</th>
              <th>級數</th>
            </tr>
          </thead>
          <tbody>
            {tc?.hist.length ? (
              tc.hist.map((h, i) => (
                <tr key={i}>
                  <td>{h[0]}</td>
                  <td>{h[1]}</td>
                  <td>{h[2]}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={3} className="muted">
                  尚無紀錄
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="mf">
        <button className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回
        </button>
      </div>
    </>
  )
}
export function openHistModal(tid: string, name: string) {
  openModal({ title: `授課紀錄 - ${name} 老師`, cls: 'sm', raw: true, body: <HistBody tid={tid} /> })
}

function NotesBody({ sid }: { sid: string }) {
  const d = useData()
  const s = d.sById(sid)
  if (!s) return null
  return (
    <>
      <div className="mb">
        {s.forced && (
          <div className="note red" style={{ marginBottom: 14 }}>
            <Icon n="flag" c="#b83a2e" />
            <div>
              <b>必排時段：{s.forced.slot}</b>
              <br />
              原因：{s.forced.why}
            </div>
          </div>
        )}
        <table className="tbl z">
          <thead>
            <tr>
              <th>類別</th>
              <th>內容</th>
            </tr>
          </thead>
          <tbody>
            {s.notes.map((n, i) => (
              <tr key={i}>
                <td>
                  <span className="chip amb">{n[0]}</span>
                </td>
                <td>{n[1]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mf">
        <button className="btn big pri" onClick={() => openStudentEdit(sid)}>
          <Icon n="pencil" /> 編輯學生資料
        </button>
        <button className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回
        </button>
      </div>
    </>
  )
}
export function openNotesModal(sid: string, name: string) {
  openModal({ title: `${name}・備註`, cls: 'sm', raw: true, body: <NotesBody sid={sid} /> })
}
