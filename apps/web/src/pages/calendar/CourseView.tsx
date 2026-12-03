import { useNavigate } from 'react-router-dom'
import { DAYS, hs, timeLabel, type Course } from '@sched/shared'
import { downloadXlsx, printTable } from '../../lib/export'
import { useData } from '../../state/data'
import { termShort } from '../../state/view'
import { Icon } from '../../ui/Icon'
import { closeDrawer, closeModal, openModal, toast } from '../../ui/store'
import { TypeChip, usePager } from '../common'

function CourseViewBody({ id }: { id: string }) {
  const d = useData()
  const nav = useNavigate()
  const c = d.cById(id)
  const st = (c?.students ?? []).map(d.sById).filter((s) => !!s)
  const pp = usePager(st, 10, id)
  if (!c)
    return (
      <div className="mb">
        <p>這門課程已被刪除。</p>
      </div>
    )
  const tc = d.tById(c.teacher)
  const rm = d.rById(c.room)
  const pills: [string, string][] = [
    ['上課學期', termShort(c.term)],
    ['課程名稱', c.name + (c.type === '選修' ? '（選修）' : c.type === '小班' ? '（小班）' : '')],
    ['學生人數', c.type === '選修' ? '選課中' : st.length + '人'],
    ['上課時段', timeLabel(c)],
    ['級數', c.type === '選修' ? '不分級' : c.level + '級（' + c.code + '）'],
    ['上課教室', (rm?.name ?? c.room).replace(' 教室', '') + '教室'],
    ['授課教師', (tc?.name ?? c.teacher) + ' 老師'],
  ]
  return (
    <>
      <div className="mb">
        <div className="vbox">
          <h3>課程資訊</h3>
          <div className="vpill">
            <span className="vp">開課狀態</span>
            <span className={'pill ' + (c.status === '正常' ? 'p-ok' : 'p-draft')}>{c.status}</span>
          </div>
          <div className="vgrid">
            {pills.map(([a, b]) => (
              <div key={a}>
                <span className="vp">{a}</span>
                <p>{b}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="vbox">
          <h3>課程學生資訊</h3>
          {c.type === '選修' ? (
            <div className="note blue">
              <Icon n="info" c="#4a5b66" />
              <div>選修課程由學生於選課期間自行登記。</div>
            </div>
          ) : st.length ? (
            <>
              <div className="scroll">
                <table className="tbl z c vt">
                  <thead>
                    <tr>
                      <th>英文姓名</th>
                      <th>國籍</th>
                      <th>中文姓名</th>
                      <th>偏好時段</th>
                      <th>學生類型</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pp.items.map((s) => (
                      <tr key={s.id}>
                        <td>{s.en}</td>
                        <td>{s.nat}</td>
                        <td>{s.zh}</td>
                        <td>{s.code}</td>
                        <td>
                          <TypeChip s={s} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div id="cvPg">{pp.bar}</div>
            </>
          ) : (
            <p className="muted" style={{ textAlign: 'center' }}>
              {c.type === '小班' ? '小班課程未排入學生名單' : '尚未排入學生'}
            </p>
          )}
        </div>
      </div>
      <div className="mf">
        {d.me.role === 'admin' && (
          <button
            className="btn big pri"
            id="cvEdit"
            onClick={() => {
              closeModal()
              closeDrawer()
              nav('/edit/' + c.id)
            }}
          >
            <Icon n="pencil" /> 編輯課程
          </button>
        )}
        <button className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回取消
        </button>
      </div>
    </>
  )
}

export const openCourseView = (id: string) =>
  openModal({ title: '查看課程', raw: true, body: <CourseViewBody id={id} /> })

/* ---------- 匯出／列印預覽 ---------- */

function ExportBody({ name, list }: { name: string; list: Course[] }) {
  const d = useData()
  const l = [...list].sort((a, b) => a.day - b.day || a.start - b.start)
  const header = ['星期', '時段', '班別', '課程', '教師', '教室', '人數']
  const rows = l.map((c) => [
    DAYS[c.day - 1]!,
    `${hs(c.start)}–${hs(c.start + c.dur)}`,
    c.code,
    c.name,
    d.tName(c.teacher),
    c.room,
    c.type === '選修' ? '—' : c.students.length + '/' + c.cap,
  ])
  return (
    <>
      <div className="mb">
        <div className="row" style={{ marginBottom: 12 }}>
          <span className="chip gy">{l[0] ? termShort(l[0].term) : ''}</span>
          <span className="chip gy">共 {l.length} 筆</span>
        </div>
        <div className="scroll" style={{ maxHeight: 420 }}>
          <table className="tbl z">
            <thead>
              <tr>
                {header.map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  {r.map((v, j) => (
                    <td key={j}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="mf">
        <button
          className="btn big blue"
          id="ex1"
          onClick={async () => {
            await downloadXlsx(name, header, rows)
            toast(name + '.xlsx 已下載')
          }}
        >
          <Icon n="excel" /> 匯出 Excel
        </button>
        <button
          className="btn big red"
          id="ex2"
          onClick={() => {
            if (printTable(name, header, rows)) toast('已開啟列印視窗，請選擇「另存為 PDF」')
            else toast('瀏覽器擋住了彈出視窗，請允許後再試')
          }}
        >
          <Icon n="pdf" /> 匯出 PDF
        </button>
        <button
          className="btn big ol"
          id="ex3"
          onClick={() => {
            if (printTable(name, header, rows)) toast('已送出列印')
          }}
        >
          <Icon n="print" /> 列印
        </button>
      </div>
    </>
  )
}
export const openExportPreview = (name: string, kind: string, list: Course[]) =>
  openModal({
    title: `${name}・${kind === '列印' ? '列印預覽' : '匯出預覽'}`,
    cls: 'lg',
    raw: true,
    body: <ExportBody name={name} list={list} />,
  })
