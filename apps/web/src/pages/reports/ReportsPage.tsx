import { useNavigate, useParams } from 'react-router-dom'
import { CALENDAR_MODES, type CalendarMode } from '@sched/shared'
import { downloadXlsx } from '../../lib/export'
import type { IconName } from '../../lib/icons'
import { useData } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { toast } from '../../ui/store'
import { Tabs } from '../../ui/Tabs'
import { openExportPreview } from '../calendar/CourseView'
import { Panel } from '../common'
import { openPlaced } from '../students/Placed'
import { ImportTab } from './ImportTab'

const MODE_ICON: Record<CalendarMode, IconName> = {
  course: 'calendar',
  class: 'table',
  teacher: 'teacherBoard',
  room: 'school',
}
const CARD = { padding: '20px 22px' }

function ExportTab() {
  const d = useData()
  const buttons = (label: string, mode?: CalendarMode) => (
    <div className="row">
      <button type="button" className="btn sm blue" onClick={() => openExportPreview(label, 'Excel', d.list, mode)}>
        <Icon n="excel" /> Excel
      </button>
      <button type="button" className="btn sm red" onClick={() => openExportPreview(label, 'PDF', d.list, mode)}>
        <Icon n="pdf" /> PDF
      </button>
      <button
        type="button"
        className="btn sm ol"
        style={{ minWidth: 0 }}
        onClick={() => openExportPreview(label, '列印', d.list, mode)}
      >
        <Icon n="print" /> 列印
      </button>
    </div>
  )
  return (
    <div className="grid2">
      {CALENDAR_MODES.map(([m, label]) => (
        <div key={m} className="card" style={CARD}>
          <h3>
            <Icon n={MODE_ICON[m]} c="#28737d" /> {label}
          </h3>
          <p className="muted small">{d.term}・可一鍵列印或匯出 Excel／PDF</p>
          {buttons(label, m)}
        </div>
      ))}
      <div className="card" style={CARD}>
        <h3>
          <Icon n="history" c="#28737d" /> 教師授課紀錄
        </h3>
        <p className="muted small">歷年各季教師授課科目、級數，提供人事與評鑑使用。</p>
        <div className="row">
          <button
            type="button"
            className="btn sm blue"
            onClick={async () => {
              await downloadXlsx(
                '教師授課紀錄',
                ['教師', '專兼任', '季別', '科目', '級數'],
                d.teachers.flatMap((t) =>
                  t.hist.length
                    ? t.hist.map((h) => [t.name, t.type, h[0], h[1], h[2]])
                    : [[t.name, t.type, '—', '—', '—']],
                ),
              )
              toast('教師授課紀錄.xlsx 已下載')
            }}
          >
            <Icon n="excel" /> Excel
          </button>
        </div>
      </div>
      <div className="card" style={CARD}>
        <h3>
          <Icon n="book" c="#28737d" /> 課程總表
        </h3>
        <p className="muted small">{d.term}全部課程（含選修、草稿）</p>
        {buttons('課程總表')}
      </div>
      <div className="card" style={CARD}>
        <h3>
          <Icon n="grad" c="#28737d" /> 學生分班結果
        </h3>
        <p className="muted small">每位學生的班別、課程、時間和教室，用來通知學生</p>
        <div className="row">
          <button type="button" className="btn sm ol" style={{ minWidth: 0 }} onClick={openPlaced}>
            <Icon n="eye" /> 預覽並匯出
          </button>
        </div>
      </div>
    </div>
  )
}

export default function ReportsPage() {
  const nav = useNavigate()
  const { tab } = useParams()
  const at = tab === 'import' ? 'import' : 'export'
  return (
    <Panel title="[報表匯出匯入]">
      <Tabs
        value={at}
        onPick={(k) => nav(k === 'import' ? '/reports/import' : '/reports')}
        items={[
          ['export', '匯出報表'],
          ['import', 'Excel 批次匯入'],
        ]}
      />
      {at === 'import' ? <ImportTab /> : <ExportTab />}
    </Panel>
  )
}
