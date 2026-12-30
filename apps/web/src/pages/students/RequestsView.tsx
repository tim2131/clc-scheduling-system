// 學生管理 · 調整申請：學生在學生端提出的調整時段申請，由管理者審核
import { useState } from 'react'
import {
  courseTime,
  findTransferCourse,
  slotLabel,
  type Course,
  type Student,
  type StudentRequest,
} from '@sched/shared'
import { api } from '../../lib/api'
import { run, useData, usePatch, withTerm } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { closeModal, openModal, toast } from '../../ui/store'

const slotText = (code: string) => slotLabel(code).replace('　', ' ')
const CHIP: Record<StudentRequest['status'], string> = { 待審核: 'amb', 已同意: '', 未同意: 'red' }

function DecideForm({ r, approve }: { r: StudentRequest; approve: boolean }) {
  const patch = usePatch()
  const d = useData()
  // 申請屬於別的季別時，名單不在手邊，實際轉班結果以伺服器回覆為準
  const st = r.term === d.term ? d.sById(r.student) : undefined
  const target = approve && st ? findTransferCourse(d.courses, st, r.want, r.term) : null
  const label = slotText(r.want)
  const where = (c: Course) => `${c.code}（${courseTime(c)}・${c.room} 教室・${d.tName(c.teacher)} 老師）`
  const auto = approve
    ? target
      ? `已同意，幫你轉到 ${where(target).replace(/・[^・]*老師）$/, '）')}，請依新的課表上課。`
      : `已同意調整到 ${label}，目前這個時段還沒有開班，下一次排課會優先安排你。`
    : '這個時段目前已額滿，暫時無法調整。'
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <>
      <div className="mb">
        <p style={{ marginTop: 0 }}>
          <b>
            {r.zh}（{r.en}）・{r.student}
          </b>
          <br />
          {slotText(r.from)} → <b>{slotText(r.want)}</b>
        </p>
        <p className="small muted">學生的原因：{r.reason}</p>
        {approve ? (
          target ? (
            <div className="note" style={{ margin: '10px 0' }} id="rdTarget">
              <Icon n="check" c="#28737d" />
              <div>
                同意後會<b>直接轉班</b>到 {where(target)}，目前 {target.students.length}/{target.cap}{' '}
                人；並把編號時段改成「{label}」、標記為必排。
              </div>
            </div>
          ) : (
            <div className="note amb" style={{ margin: '10px 0' }} id="rdTarget">
              <Icon n="info" c="#a8650f" />
              <div>
                這個時段目前<b>沒有同級數、還有名額的班</b>。同意後會先把編號時段改成「{label}
                」並標記為必排，下次排課時系統會提醒要排進這個時段。
              </div>
            </div>
          )
        ) : (
          <div className="note red" style={{ margin: '10px 0' }}>
            <Icon n="info" c="#b83a2e" />
            <div>不同意時學生資料不會變動，回覆會顯示在學生端。</div>
          </div>
        )}
        <div className="fld">
          <label htmlFor="rdReply">回覆學生（學生端看得到）</label>
          <textarea
            className="in"
            id="rdReply"
            rows={3}
            maxLength={200}
            placeholder={`留空會自動回覆：${auto}`}
            value={reply}
            onChange={(e) => setReply(e.target.value)}
          />
        </div>
      </div>
      <div className="mf">
        <button
          className={'btn big ' + (approve ? 'ok' : 'red')}
          id="rdGo"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            const res = await run(
              api.post<{ requests: StudentRequest[]; students: Student[]; courses: Course[] }>(
                withTerm(`/requests/${r.id}/decide`, d.term),
                {
                  approve,
                  reply: reply.trim(),
                },
              ),
            )
            setBusy(false)
            if (!res) return
            patch.requests(res.requests)
            patch.students(res.students)
            patch.courses(res.courses)
            closeModal()
            toast(
              approve
                ? target
                  ? `已同意，${r.zh} 已轉到 ${target.code}`
                  : `已同意 ${r.zh} 的申請，並標記為必排時段`
                : `已回覆 ${r.zh}：未同意調整`,
            )
          }}
        >
          <Icon n={approve ? 'check' : 'x'} /> {approve ? (target ? '同意並轉班' : '同意並標記必排') : '不同意並回覆'}
        </button>
        <button className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回取消
        </button>
      </div>
    </>
  )
}

export const openDecide = (r: StudentRequest, approve: boolean) =>
  openModal({
    title: approve ? '同意調整時段' : '不同意調整時段',
    cls: 'sm',
    raw: true,
    body: <DecideForm r={r} approve={approve} />,
  })

export function RequestsView() {
  const d = useData()
  const list = d.requests
  const pending = list.filter((r) => r.status === '待審核')
  return (
    <>
      <div className="note blue" style={{ marginBottom: 18 }}>
        <Icon n="info" c="#4a5b66" />
        <div>
          學生在<b>學生端</b>看到分班結果後，若時段不方便可以提出申請。同意後會自動更新學生的編號時段並標記為
          <b>必排</b>；不論同意與否，回覆都會顯示在學生端。
        </div>
      </div>
      <p className="small" style={{ margin: '0 0 10px' }}>
        待審核 <b>{pending.length}</b> 筆・共 {list.length} 筆
      </p>
      <div className="scroll">
        <table className="tbl tight" id="reqTable">
          <thead>
            <tr>
              <th>申請時間</th>
              <th>學生</th>
              <th>季別</th>
              <th>目前時段</th>
              <th>申請調整到</th>
              <th>原因</th>
              <th>狀態</th>
              <th>處理</th>
            </tr>
          </thead>
          <tbody>
            {list.length === 0 && (
              <tr>
                <td colSpan={8} className="muted" style={{ textAlign: 'center', padding: 24 }}>
                  目前沒有學生的調整申請
                </td>
              </tr>
            )}
            {list.map((r) => (
              <tr key={r.id}>
                <td className="mono small">{r.createdAt}</td>
                <td>
                  <b>{r.zh}</b> {r.en}
                  <br />
                  <span className="mono small muted">{r.student}</span>
                </td>
                <td className="small nw">{r.term}</td>
                <td className="small">{slotText(r.from)}</td>
                <td className="small">
                  <b>{slotText(r.want)}</b>
                </td>
                <td className="small wrap" style={{ maxWidth: 260 }}>
                  {r.reason}
                </td>
                <td>
                  <span className={'chip ' + CHIP[r.status]}>{r.status}</span>
                  {r.status !== '待審核' && (
                    <div className="small muted" style={{ marginTop: 4 }}>
                      {r.decidedBy}・{r.decidedAt}
                    </div>
                  )}
                </td>
                <td>
                  {r.status === '待審核' ? (
                    <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                      <button className="btn sm ok" onClick={() => openDecide(r, true)}>
                        <Icon n="check" /> 同意
                      </button>
                      <button className="btn sm red" onClick={() => openDecide(r, false)}>
                        <Icon n="x" /> 不同意
                      </button>
                    </div>
                  ) : (
                    <span className="small" title={r.reply}>
                      {r.reply}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
