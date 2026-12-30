// 級數判定：分班老師和管理者共用。在視窗裡選級數、按儲存才生效；和系統建議不同要填原因，存完還能復原
import { useState } from 'react'
import { LEVELS, scoreLevel, type JudgeUndoRow, type Student } from '@sched/shared'
import { api } from '../../lib/api'
import { run, useData, usePatch, withTerm } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { FormBody, Picks } from '../../ui/FormBody'
import { closeModal, openModal, snack, toast } from '../../ui/store'
import { FieldError, hasLevel, Options, typeLabel, LvChip } from '../common'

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

const names = (list: string[]) => list.slice(0, 12).join('、') + (list.length > 12 ? ` 等 ${list.length} 位` : '')

/** 和系統建議不同要填原因；已編班而級數不同會提醒 */
function LevelNotes({
  ids,
  level,
  why,
  setWhy,
  err,
}: {
  ids: string[]
  level: LevelPick
  why: string
  setWhy: (v: string) => void
  err: string
}) {
  const d = useData()
  const { diff, mis } = levelIssues(d, ids, level)
  return (
    <>
      {diff.length > 0 && (
        <div className="fld lvwhy">
          <label htmlFor="clWhy">改判原因（必填）：</label>
          <p className="muted small">
            {ids.length === 1
              ? `系統建議 ${diff[0]!.sug}級，和你的判定不同。`
              : `${diff.length} 位學生的系統建議不同：${names(diff.map((s) => `${s.zh}（${s.sug}級）`))}`}
          </p>
          <textarea
            className={'in' + (err ? ' bad' : '')}
            id="clWhy"
            maxLength={100}
            aria-invalid={!!err}
            placeholder="例如：口語表現流利、學習週數換算錯誤"
            value={why}
            onChange={(e) => setWhy(e.target.value)}
          />
          <FieldError msg={err} />
        </div>
      )}
      {mis.length > 0 && (
        <div className="note" style={{ marginTop: 14 }}>
          <Icon n="excl" c="#28737d" />
          <div>
            <b>已編班，判定後級數會和班級不同，請排課老師調整：</b>
            <br />
            {names(mis.map((x) => `${x.s.zh}（目前在 ${x.codes.join('、')}）`))}
          </div>
        </div>
      )}
    </>
  )
}

/** 判定視窗共用：檢查改判原因、送出 */
function useLevelForm(ids: string[], level: LevelPick, first = '') {
  const d = useData()
  const judge = useJudge()
  const [why, setText] = useState(first)
  const [err, setErr] = useState('')
  const setWhy = (v: string) => {
    setText(v)
    setErr('')
  }
  const save = async () => {
    const need = levelIssues(d, ids, level).diff.length > 0
    if (need && !why.trim()) {
      setErr('請填寫改判原因')
      document.getElementById('clWhy')?.focus()
      return false
    }
    return judge(ids, level, need ? why.trim() : '')
  }
  return { save, notes: <LevelNotes ids={ids} level={level} why={why} setWhy={setWhy} err={err} /> }
}

function BatchBody({ ids, done }: { ids: string[]; done: () => void }) {
  const d = useData()
  const [v, setV] = useState<LevelPick>('sug')
  const f = useLevelForm(ids, v)
  const list = ids.map(d.sById).filter((s) => !!s)
  const sum = LEVELS.map((l) => [l, list.filter((s) => s.sug === l).length] as const).filter((x) => x[1])
  return (
    <FormBody
      saveText={`儲存 ${ids.length} 位的判定`}
      onSave={async () => {
        const ok = await f.save()
        if (ok) done()
        return ok
      }}
    >
      <div className="fld">
        <label htmlFor="blLevel">已勾選 {ids.length} 位學生，級數判定為：</label>
        <select className="in" id="blLevel" value={v} onChange={(e) => setV(e.target.value)}>
          <option value="sug">依各自的系統建議級數</option>
          <Options items={LEVEL_OPTIONS} />
        </select>
      </div>
      {v === 'sug' && (
        <p className="muted">
          系統建議：
          {sum.map(([l, n], i) => (
            <span key={l} className="nw">
              {l}級 {n} 位{i < sum.length - 1 && '、'}
            </span>
          ))}
        </p>
      )}
      {f.notes}
    </FormBody>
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
function GradeBody({ id, queue }: { id: string; queue: string[] }) {
  const d = useData()
  const s = d.sById(id)
  const [v, setV] = useState(s ? (hasLevel(s.level) ? s.level : s.sug) : 'A')
  const f = useLevelForm([id], v, s?.judgeWhy)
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
  // 還沒判定的下一位：從目前這位往後找，找不到再從頭找
  const at = queue.indexOf(id)
  const rest = [...queue.slice(at + 1), ...queue.slice(0, Math.max(at, 0))].filter((x) => !hasLevel(d.sById(x)?.level))
  const first = rest[0]
  /** 已結束的季別：只看成績和判定結果 */
  const locked = d.locked
  const info = (
    <>
      <div className="gst">
        <b>
          {s.zh}（{s.en}）
        </b>
        <span>
          {s.id}・{s.nat}・{typeLabel(s)}・{cls || '未編班'}
        </span>
      </div>
      <div className="gts" role="group" aria-label="測驗成績">
        {TESTS.map(([n, k]) => (
          <div key={k}>
            <span>{n}</span>
            <b>{s.tests[k] || '—'}</b>
            <small>{s.tests[k] ? `對應 ${scoreLevel(s.tests[k])}級` : '沒有成績'}</small>
          </div>
        ))}
      </div>
      <p className="ghs">
        <span>學習歷程：</span>
        {s.hist.length ? (
          s.hist.map((h, i) => (
            <span key={i} className="nb">
              {h[0]} {h[1]}級
            </span>
          ))
        ) : (
          <span>新生，尚無紀錄</span>
        )}
      </p>
      {s.notes.map((n, i) => (
        <p key={i} className="ghs">
          <span className="chip amb">{n[0]}</span> {n[1]}
        </p>
      ))}
    </>
  )
  const by = s.judgeBy && (
    <p className="muted small" style={{ margin: '12px 0 0' }}>
      {locked ? '判定紀錄' : '上次判定'}：{s.judgeBy}
      {s.judgeAt && `・${s.judgeAt}`}
    </p>
  )
  if (locked)
    return (
      <>
        <div className="mb">
          {info}
          <h3>分班小組判定級數</h3>
          <p style={{ margin: 0 }}>
            <LvChip l={s.level} />
          </p>
          {by}
        </div>
        <div className="mf">
          <button type="button" className="btn big grey" onClick={closeModal}>
            <Icon n="undo" /> 返回
          </button>
        </div>
      </>
    )
  return (
    <FormBody
      saveText="儲存判定"
      next={
        first
          ? { text: `儲存，判定下一位（還有 ${rest.length} 位）`, go: () => openGradeEdit(first, queue) }
          : undefined
      }
      onSave={() => {
        if (v === s.level) return toast('級數沒有變更')
        return f.save()
      }}
    >
      {info}
      <h3>分班小組判定級數</h3>
      <Picks
        label="分班小組判定級數"
        value={v}
        onChange={setV}
        items={LEVEL_OPTIONS.map(([k, l]) => [k, l, k === s.sug ? '系統建議' : undefined] as const)}
      />
      {f.notes}
      {by}
    </FormBody>
  )
}
/** queue：目前名單的順序，存完可以直接接著判定下一位 */
export const openGradeEdit = (id: string, queue: string[] = []) =>
  openModal({ title: '學生級數判定', cls: 'mid', raw: true, body: <GradeBody id={id} queue={queue} /> })
