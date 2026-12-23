// 提醒視窗：衝堂提醒、學生排課提醒，以及「請忽略」與「恢復提醒」
import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  conflictKey,
  conflictLabel,
  daysName,
  hs,
  sharedDays,
  type Conflict,
  type IgnoredIssue,
  type IgnoreItem,
  type StudentIssue,
} from '@sched/shared'
import { api } from '../lib/api'
import { run, useData, usePatch, type Data } from '../state/data'
import { Icon } from '../ui/Icon'
import { closeModal, openModal, toast } from '../ui/store'
import { Check, Codes } from './common'

/** 記住「請忽略」，之後不再跳出（存進資料庫，換瀏覽器也有效） */
export function useIgnore() {
  const patch = usePatch()
  return async (items: IgnoreItem[]) => {
    if (!items.length) return
    const r = await run(
      api.post<{ ignored: IgnoredIssue[] }>('/ignored', {
        items: items.map((x) => ({ key: x.key.slice(0, 191), label: x.label.slice(0, 200) })),
      }),
    )
    if (r) patch.ignored(r.ignored)
  }
}

export function IssueTable({ rows }: { rows: StudentIssue[] }) {
  return (
    <div className="scroll isswrap">
      <table className="tbl isst">
        <thead>
          <tr>
            <th>學生姓名</th>
            <th>提醒</th>
            <th>說明</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td>
                <b>{r.name}</b>
              </td>
              <td>
                <span className={'chip ' + (r.hard ? 'red' : 'amb')}>{r.kind}</span>
              </td>
              <td>
                <Codes>{r.detail}</Codes>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export interface HardIssue {
  /** 識別碼：同一則提醒按過忽略就不再跳出 */
  key: string
  /** 粗體標題（可省略）＋說明 */
  title?: string
  text: string
}
interface IssueOptions {
  title: string
  intro?: ReactNode
  hard?: HardIssue[]
  rows?: StudentIssue[]
  ok?: string
  onOk: () => void
  /** 批次排入時：略過有提醒的學生 */
  onSkip?: (ids: Set<string>) => void
  onCancel?: () => void
}
function IssueBody({ o, hard, rows }: { o: IssueOptions; hard: HardIssue[]; rows: StudentIssue[] }) {
  const [ig, setIg] = useState(false)
  const ignore = useIgnore()
  const n = new Set(rows.map((r) => r.id)).size
  const finish = (fn?: () => void) => {
    closeModal()
    fn?.()
  }
  return (
    <>
      <div className="mb">
        {o.intro && <p className="issin">{o.intro}</p>}
        {hard.length > 0 && (
          <div className="note red" style={{ marginBottom: 14 }}>
            <Icon n="warn" c="#b83a2e" />
            <div>
              {hard.map((h) => (
                <div key={h.key}>
                  {h.title && <b>{h.title}：</b>}
                  <Codes>{h.text}</Codes>
                </div>
              ))}
            </div>
          </div>
        )}
        {rows.length > 0 && (
          <>
            <p className="issn">
              <b>受影響的學生 {n} 位</b>
            </p>
            <IssueTable rows={rows} />
          </>
        )}
        <div className="issig">
          <Check checked={ig} onChange={setIg}>
            請忽略：以上提醒之後不再跳出
          </Check>
        </div>
      </div>
      <div className="mf">
        <button
          type="button"
          className="btn big pri"
          onClick={() => {
            if (ig)
              ignore([
                ...hard.map((h) => ({ key: h.key, label: `${o.title}：${h.title ? h.title + '：' : ''}${h.text}` })),
                ...rows.map((r) => ({ key: r.key, label: `${r.name} ${r.kind}：${r.detail}` })),
              ])
            finish(o.onOk)
          }}
        >
          {o.ok ?? '仍要排入'}
        </button>
        {o.onSkip && (
          <button
            type="button"
            className="btn big ol2"
            onClick={() => finish(() => o.onSkip!(new Set(rows.map((r) => r.id))))}
          >
            略過這 {n} 位，排入其他
          </button>
        )}
        <button type="button" className="btn big grey" onClick={() => finish(o.onCancel)}>
          <Icon n="undo" /> 返回取消
        </button>
      </div>
    </>
  )
}
/** 有提醒就跳出視窗，全部都忽略過（或沒有提醒）就直接執行 */
export function openIssues(d: Pick<Data, 'isIgnored'>, o: IssueOptions) {
  const hard = (o.hard ?? []).filter((h) => !d.isIgnored(h.key))
  const rows = (o.rows ?? []).filter((r) => !d.isIgnored(r.key))
  if (!hard.length && !rows.length) return o.onOk()
  openModal({
    title: o.title,
    cls: rows.length ? 'mid' : 'sm',
    raw: true,
    body: <IssueBody o={o} hard={hard} rows={rows} />,
  })
}

/* ---------- 衝堂提醒 ---------- */

const who = (d: Data, x: Conflict) =>
  x.kind === '教室重複'
    ? d.rName(x.a.room)
    : x.kind === '教師重複'
      ? d.tName(x.a.teacher) + ' 老師'
      : (x.who ?? []).map((id) => d.sById(id)?.zh ?? id).join('、')

function ConflictBody({ intro, only }: { intro: string; only?: string[] }) {
  const d = useData()
  const nav = useNavigate()
  const ignore = useIgnore()
  const list = d.openConflicts.filter((x) => !only || only.includes(x.a.id) || only.includes(x.b.id))
  if (!list.length)
    return (
      <>
        <div className="mb">
          <div className="note blue">
            <Icon n="check" c="#28737d" />
            <div>目前沒有需要處理的衝堂。</div>
          </div>
        </div>
        <div className="mf">
          <button type="button" className="btn big grey" onClick={closeModal}>
            <Icon n="undo" /> 返回
          </button>
        </div>
      </>
    )
  return (
    <>
      <div className="mb">
        <p className="issin">{intro}</p>
        <div className="scroll isswrap">
          <table className="tbl isst cft">
            <thead>
              <tr>
                <th>時間</th>
                <th>衝突</th>
                <th>班級</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {list.map((x) => (
                <tr key={conflictKey(x)}>
                  <td>
                    {daysName(sharedDays(x.a, x.b))} {hs(Math.max(x.a.start, x.b.start))}
                  </td>
                  <td>
                    <span className="chip red">{x.kind}</span>
                    <small>{who(d, x)}</small>
                  </td>
                  <td>
                    <b>
                      <span className="nw">{x.a.code}</span>、<span className="nw">{x.b.code}</span>
                    </b>
                    {x.cross && <small>{(x.a.term === d.term ? x.b : x.a).term}</small>}
                  </td>
                  <td>
                    <div className="ops">
                      <button
                        type="button"
                        className="btn xs ed"
                        onClick={() => {
                          closeModal()
                          nav('/edit/' + (x.a.term === d.term ? x.a : x.b).id)
                        }}
                      >
                        前往調整
                      </button>
                      <button
                        type="button"
                        className="btn xs vw"
                        onClick={async () => {
                          await ignore([{ key: conflictKey(x), label: conflictLabel(x) }])
                          toast('已忽略這筆提醒')
                          if (list.length === 1) closeModal()
                        }}
                      >
                        請忽略
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small" style={{ margin: '12px 0 0' }}>
          忽略後不再跳出提醒，行事曆上的紅色標記會保留。可從系統通知的「已忽略的提醒」恢復。
        </p>
      </div>
      <div className="mf">
        <button type="button" className="btn big grey" onClick={closeModal}>
          稍後處理
        </button>
      </div>
    </>
  )
}
export const openConflicts = (title: string, intro: string, only?: string[]) =>
  openModal({ title, cls: 'mid', raw: true, body: <ConflictBody intro={intro} only={only} /> })

/* ---------- 已忽略的提醒 ---------- */

function IgnoredBody() {
  const d = useData()
  const patch = usePatch()
  const restore = async (keys?: string[]) => {
    const r = await run(api.del<{ ignored: IgnoredIssue[] }>('/ignored', keys ? { keys } : {}))
    if (!r) return
    patch.ignored(r.ignored)
    toast(keys ? '已恢復提醒' : '已恢復全部提醒')
  }
  return (
    <>
      <div className="mb">
        {d.ignored.length ? (
          <div className="scroll isswrap">
            <table className="tbl isst">
              <thead>
                <tr>
                  <th>提醒內容</th>
                  <th>忽略時間</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {d.ignored.map((x) => (
                  <tr key={x.key}>
                    <td>
                      <Codes>{x.label}</Codes>
                    </td>
                    <td>
                      {x.at}
                      <small>{x.by}</small>
                    </td>
                    <td>
                      <button type="button" className="btn xs ed" onClick={() => restore([x.key])}>
                        <Icon n="undo" /> 恢復提醒
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted" style={{ textAlign: 'center', margin: '20px 0' }}>
            目前沒有忽略的提醒。
          </p>
        )}
      </div>
      <div className="mf">
        {d.ignored.length > 0 && (
          <button type="button" className="btn big ol2" onClick={() => restore()}>
            全部恢復
          </button>
        )}
        <button type="button" className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回
        </button>
      </div>
    </>
  )
}
export const openIgnored = () => openModal({ title: '已忽略的提醒', cls: 'mid', raw: true, body: <IgnoredBody /> })
