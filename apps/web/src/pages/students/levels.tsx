// 級數判定：分班老師和管理者共用。和系統建議不同要填原因；已編班而級數不同會提醒；判定後可以復原
import { useState } from 'react'
import { LEVELS, scoreLevel, type JudgeUndoRow, type Student } from '@sched/shared'
import { api } from '../../lib/api'
import { run, useData, usePatch, withTerm } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { closeModal, openModal, snack, toast } from '../../ui/store'
import { FieldError, hasLevel, LvChip, typeLabel } from '../common'

/** "sug" = 各自套用系統建議 */
export type LevelPick = string | 'sug'
export const LEVEL_OPTIONS = LEVELS.map((l) => [l, l + '級'] as const)

/** 送出判定；成功後底部出現「復原」 */
function useJudge() {
  const d = useData()
  const patch = usePatch()
  return async (ids: string[], level: LevelPick, why = '') => {
    const r = await run(
      api.post<{ students: Student[]; undo: JudgeUndoRow[] }>(withTerm('/students/level', d.term), { ids, level, why }),
    )
    if (!r) return false
    patch.students(r.students)
    const one = ids.length === 1 ? r.students.find((s) => s.id === ids[0]) : null
    const msg = one
      ? `${one.zh} 已判定為 ${one.level}級`
      : level === 'sug'
        ? `已將 ${ids.length} 位學生套用系統建議級數`
        : `已將 ${ids.length} 位學生判定為 ${level}級`
    snack(msg, async () => {
      const u = await run(api.post<{ students: Student[] }>(withTerm('/students/level/undo', d.term), { rows: r.undo }))
      if (!u) return
      patch.students(u.students)
      toast('已復原')
    })
    return true
  }
}

function ConfirmBody({
  ids,
  level,
  done,
  cancel,
}: {
  ids: string[]
  level: LevelPick
  done: () => void
  cancel?: () => void
}) {
  const d = useData()
  const judge = useJudge()
  const [why, setWhy] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const { diff, mis } = levelIssues(d, ids, level)
  const names = (list: string[]) => list.slice(0, 12).join('、') + (list.length > 12 ? ` 等 ${list.length} 位` : '')
  const save = async () => {
    if (diff.length && !why.trim()) return setErr('請填寫改判原因')
    setBusy(true)
    const ok = await judge(ids, level, why.trim())
    setBusy(false)
    if (!ok) return
    closeModal()
    done()
  }
  return (
    <>
      <div className="mb">
        {diff.length > 0 && (
          <>
            <p className="issin">
              {diff.length === 1 ? (
                <b>
                  {diff[0]!.zh}（{diff[0]!.en}）系統建議 {diff[0]!.sug}級，要改判為 {level}級。
                </b>
              ) : (
                <>
                  <b>
                    有 {diff.length} 位學生的系統建議不是 {level}級：
                  </b>
                  <br />
                  {names(diff.map((s) => `${s.zh}（建議 ${s.sug}級）`))}
                </>
              )}
            </p>
            <div className="fld">
              <label htmlFor="clWhy">改判原因（必填）：</label>
              <textarea
                className={'in' + (err ? ' bad' : '')}
                id="clWhy"
                maxLength={100}
                autoFocus
                aria-invalid={!!err}
                placeholder="例如：口語表現流利、學習週數換算錯誤"
                value={why}
                onChange={(e) => {
                  setWhy(e.target.value)
                  setErr('')
                }}
              />
              <FieldError msg={err} />
            </div>
          </>
        )}
        {mis.length > 0 && (
          <div className="note" style={{ marginTop: diff.length ? 14 : 0 }}>
            <Icon n="excl" c="#28737d" />
            <div>
              <b>已編班，判定後級數會和班級不同，請排課老師調整：</b>
              <br />
              {names(mis.map((x) => `${x.s.zh}（目前在 ${x.codes.join('、')}）`))}
            </div>
          </div>
        )}
      </div>
      <div className="mf">
        <button type="button" className="btn big pri" onClick={save} disabled={busy}>
          <Icon n="save" /> 確認判定
        </button>
        <button
          type="button"
          className="btn big grey"
          onClick={() => {
            closeModal()
            cancel?.()
          }}
        >
          <Icon n="undo" /> 返回取消
        </button>
      </div>
    </>
  )
}

function levelIssues(d: ReturnType<typeof useData>, ids: string[], level: LevelPick) {
  const list = ids.map(d.sById).filter((s) => !!s)
  const to = (s: Student) => (level === 'sug' ? s.sug : level)
  return {
    diff: list.filter((s) => s.sug !== to(s)),
    mis: list
      .map((s) => ({
        s,
        codes: d.list
          .filter((c) => c.type !== '選修' && c.students.includes(s.id) && c.level !== to(s))
          .map((c) => c.code),
      }))
      .filter((x) => x.codes.length),
  }
}

/** 判定級數：需要填原因或提醒時先跳確認視窗，否則直接存 */
export function useChangeLevel() {
  const d = useData()
  const judge = useJudge()
  return async (ids: string[], level: LevelPick, o: { done?: () => void; cancel?: () => void } = {}) => {
    const { diff, mis } = levelIssues(d, ids, level)
    if (diff.length || mis.length) {
      openModal({
        title: '確認判定級數',
        cls: 'sm',
        raw: true,
        body: <ConfirmBody ids={ids} level={level} done={() => o.done?.()} cancel={o.cancel} />,
      })
      return
    }
    if (await judge(ids, level)) o.done?.()
    else o.cancel?.()
  }
}

function BatchBody({ ids, done }: { ids: string[]; done: () => void }) {
  const change = useChangeLevel()
  const [v, setV] = useState<LevelPick>('sug')
  return (
    <>
      <div className="mb">
        <div className="fld">
          <label htmlFor="blLevel">已勾選 {ids.length} 位學生，分班小組判定級數統一改為：</label>
          <select className="in" id="blLevel" value={v} onChange={(e) => setV(e.target.value)}>
            <option value="sug">依各自的系統建議級數</option>
            {LEVEL_OPTIONS.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="mf">
        <button
          type="button"
          className="btn big pri"
          onClick={() => {
            closeModal()
            change(ids, v, { done })
          }}
        >
          <Icon n="save" /> 下一步
        </button>
        <button type="button" className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回取消
        </button>
      </div>
    </>
  )
}
export function openBatchLevel(ids: string[], done: () => void) {
  if (!ids.length) return toast('請先勾選學生')
  openModal({ title: '批次判定級數', cls: 'sm', raw: true, body: <BatchBody ids={ids} done={done} /> })
}

export const TESTS = [
  ['聽力', 'listen'],
  ['閱讀', 'read'],
  ['綜合聽讀', 'total'],
] as const

/** 分班老師看學生的測驗、歷程並判定 */
function GradeBody({ id }: { id: string }) {
  const d = useData()
  const change = useChangeLevel()
  const s = d.sById(id)
  const [v, setV] = useState(s ? (hasLevel(s.level) ? s.level : s.sug) : 'A')
  if (!s)
    return (
      <div className="mb">
        <p>找不到這位學生。</p>
      </div>
    )
  const cls = d
    .studentCourses(id)
    .map((c) => c.code)
    .join('、')
  return (
    <>
      <div className="mb">
        <div className="trf">
          <div>
            <span>學生</span>
            <b>
              {s.zh}（{s.en}）
            </b>
          </div>
          <div>
            <span>學號／國籍</span>
            <b>
              {s.id}・{s.nat}
            </b>
          </div>
          <div>
            <span>類型／班別</span>
            <b>
              {typeLabel(s)}・{cls || '未編班'}
            </b>
          </div>
        </div>
        <h3>測驗成績</h3>
        <table className="tbl z c">
          <thead>
            <tr>
              <th>科目</th>
              <th>成績</th>
              <th>對應等級</th>
            </tr>
          </thead>
          <tbody>
            {TESTS.map(([n, k]) => (
              <tr key={k}>
                <td>{n}</td>
                <td>{s.tests[k] || '—'}</td>
                <td>{s.tests[k] ? scoreLevel(s.tests[k]) + '級' : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3>學習歷程</h3>
        {s.hist.length ? (
          <p>
            {s.hist.map((h, i) => (
              <span key={i} className="nb">
                {h[0]} {h[1]}級
              </span>
            ))}
          </p>
        ) : (
          <p className="muted">新生，尚無紀錄</p>
        )}
        {s.notes.length > 0 && (
          <>
            <h3>備註</h3>
            {s.notes.map((n, i) => (
              <p key={i}>
                <span className="chip amb">{n[0]}</span> {n[1]}
              </p>
            ))}
          </>
        )}
        <h3>判定</h3>
        <div className="trf">
          <div>
            <span>系統建議級數</span>
            <b>
              <LvChip l={s.sug} />
            </b>
          </div>
          <div>
            <span>分班小組判定級數</span>
            <select className="in" aria-label="分班小組判定級數" value={v} onChange={(e) => setV(e.target.value)}>
              {LEVEL_OPTIONS.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          {s.judgeWhy && (
            <div>
              <span>改判原因</span>
              <b>
                {s.judgeWhy}（{s.judgeBy}）
              </b>
            </div>
          )}
        </div>
      </div>
      <div className="mf">
        <button
          type="button"
          className="btn big pri"
          onClick={() => {
            closeModal()
            if (v === s.level) return toast('級數沒有變更')
            change([id], v)
          }}
        >
          <Icon n="save" /> 儲存判定
        </button>
        <button type="button" className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回取消
        </button>
      </div>
    </>
  )
}
export const openGradeEdit = (id: string) =>
  openModal({ title: '學生級數判定', cls: 'mid', raw: true, body: <GradeBody id={id} /> })
