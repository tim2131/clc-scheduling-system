import { useNavigate } from 'react-router-dom'
import {
  daysName,
  levelName,
  NO_LEVEL,
  repeatText,
  slotTag,
  timeLabel,
  timeRange,
  type CalendarMode,
  type Course,
} from '@sched/shared'
import { downloadXlsx, printTable } from '../../lib/export'
import { useData } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { closeDrawer, closeModal, openModal, toast } from '../../ui/store'
import { TypeChip, usePager } from '../common'
import { openTransfer } from './Transfer'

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
  /** 已結束的季別只能查看 */
  const admin = d.can('admin') && !d.ended(d.termById(c.term)!)
  const tour = c.level === NO_LEVEL
  const pills: [string, string][] = [
    ['上課季別', c.term],
    ['課程名稱', c.name + (c.type === '選修' ? '（選修）' : '')],
    ['學生人數', c.type === '選修' ? '選課中' : `${c.students.length}／${c.cap} 人`],
    ['上課時段', timeLabel(c)],
    ['級數', c.type === '選修' ? '不分級' : `${levelName(c.level)}（${c.code}）`],
    ['上課教室', c.room ? d.rName(c.room).replace(' 教室', '') + '教室' : '未排教室'],
    ['授課教師', c.teacher ? d.tName(c.teacher) + ' 老師' : '未排教師'],
    ['重複', repeatText(c.repeat, d.termById(c.term))],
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
          <div className="vgrid vinfo">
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
                      <th>編號時段</th>
                      <th>{tour ? '團別' : '學生類型'}</th>
                      {admin && <th>操作</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {pp.items.map((s) => (
                      <tr key={s.id}>
                        <td>{s.en}</td>
                        <td>{s.nat}</td>
                        <td>
                          <b>{s.zh}</b>
                        </td>
                        <td>{slotTag(s.code)}</td>
                        <td>{tour ? s.special : <TypeChip s={s} />}</td>
                        {admin && (
                          <td>
                            <button type="button" className="btn xs ed" onClick={() => openTransfer(s.id, c.id)}>
                              <Icon n="swap" /> 換班
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div id="cvPg">{pp.bar}</div>
            </>
          ) : (
            <p className="muted" style={{ textAlign: 'center' }}>
              尚未排入學生
            </p>
          )}
        </div>
      </div>
      <div className="mf">
        {admin && (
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
          <Icon n="undo" /> 返回
        </button>
      </div>
    </>
  )
}

export const openCourseView = (id: string) =>
  openModal({ title: '查看課程', cls: 'lg', raw: true, body: <CourseViewBody id={id} /> })

/* ---------- 匯出／列印預覽 ---------- */

/** 四種檢視各自排序，主欄位放最前面 */
function exportTable(d: ReturnType<typeof useData>, list: Course[], mode?: CalendarMode) {
  const byTime = (a: Course, b: Course) => a.days[0]! - b.days[0]! || a.start - b.start || (a.code < b.code ? -1 : 1)
  const cols = {
    day: ['星期', (c: Course) => daysName(c.days)],
    time: ['時段', timeRange],
    class: ['班別', (c: Course) => c.code],
    course: ['課程', (c: Course) => c.name],
    teacher: ['教師', (c: Course) => d.tName(c.teacher)],
    room: ['教室', (c: Course) => c.room || '未排教室'],
    num: ['人數', (c: Course) => (c.type === '選修' ? '—' : `${c.students.length}/${c.cap}`)],
  } as const
  const order: (keyof typeof cols)[] = ['day', 'time', 'class', 'course', 'teacher', 'room', 'num']
  if (mode && mode !== 'course') {
    order.splice(order.indexOf(mode), 1)
    order.unshift(mode)
  }
  const first = cols[order[0]!][1]
  const l = [...list].sort((a, b) =>
    mode && mode !== 'course' ? first(a).localeCompare(first(b), 'zh-Hant') || byTime(a, b) : byTime(a, b),
  )
  return { header: order.map((k) => cols[k][0] as string), rows: l.map((c) => order.map((k) => cols[k][1](c))) }
}

function ExportBody({ name, list, mode }: { name: string; list: Course[]; mode?: CalendarMode }) {
  const d = useData()
  const { header, rows } = exportTable(d, list, mode)
  return (
    <>
      <div className="mb">
        <div className="row" style={{ marginBottom: 12 }}>
          <span className="chip gy">{list[0]?.term ?? d.term}</span>
          <span className="chip gy">共 {list.length} 筆</span>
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
                    // 第一欄和上一列相同就不重複列出
                    <td key={j}>{j ? v : rows[i - 1]?.[0] === v ? '' : <b>{v}</b>}</td>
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
export const openExportPreview = (name: string, kind: string, list: Course[], mode?: CalendarMode) =>
  openModal({
    title: `${name}・${kind === '列印' ? '列印預覽' : '匯出預覽'}`,
    cls: 'lg',
    raw: true,
    body: <ExportBody name={name} list={list} mode={mode} />,
  })
