// 手機排課：同一份資料、同一套檢查規則，把「拖曳」換成分四步點選；目前結果固定顯示在畫面下方
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  canTeach,
  slotTag,
  STUDENT_TYPES,
  wishRank,
  WISH_NAMES,
  type Course,
  type Room,
  type Student,
  type Teacher,
} from '@sched/shared'
import type { Data } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { typeLabel } from '../common'
import { levelOf, type B, type Cls } from './model'

export type Step = 'c' | 't' | 'r' | 's'
export interface PhoneProps {
  d: Data
  b: B
  isEdit: boolean
  title: ReactNode
  /** 第一步的內容：新增時是課程資料，編輯時只有上課時間 */
  first: ReactNode
  /** 切換目前要排的班（同時段開好幾班時） */
  setActive: (i: number) => void
  code: (i: number) => string
  busy: Course[]
  seats: Map<string, { code: string; id: string; hit: boolean }[]>
  teachers: Teacher[]
  rooms: Room[]
  students: Student[]
  pageOfStudents: Student[]
  pager: ReactNode
  filters: { t: ReactNode; r: ReactNode; s: ReactNode; search: ReactNode }
  /** 已套用幾個篩選 */
  filtered: { t: number; r: number; s: number }
  chosen: ReactNode
  addClass: ReactNode
  place: (k: 't' | 'r', id: string) => void
  clear: (k: 't' | 'r') => void
  pick: (id: string, on: boolean) => void
  addPicked: () => void
  save: () => void
  saveDraft: () => void
  saveText: string
  saving: boolean
  onCancel: () => void
  start: Step
}

function Filters({ n, children }: { n: number; children: ReactNode }) {
  return (
    <details className="pkf">
      <summary>
        <Icon n="filter" /> 篩選{n > 0 && <span className="pill p-blue">已套用 {n} 項</span>}
      </summary>
      <div className="pkf-b">{children}</div>
    </details>
  )
}

/** 一張選項卡：左邊說明、右邊一顆大按鈕 */
function Pick({
  title,
  sub,
  tags,
  on,
  warn,
  onAdd,
  onRemove,
  label,
}: {
  title: string
  sub: string
  tags: ReactNode
  on: boolean
  /** 有衝堂或不適合：按鈕改成次要樣式，按下去會先說明原因 */
  warn: boolean
  onAdd: () => void
  onRemove: () => void
  label: string
}) {
  return (
    <article className={'pk' + (on ? ' on' : '')}>
      <div className="pk-b">
        <b>{title}</b>
        <small>{sub}</small>
        <div className="tags">{tags}</div>
      </div>
      {on ? (
        <button type="button" className="btn ol pk-go" aria-label={`移除 ${label}`} onClick={onRemove}>
          <Icon n="check" /> 已排入
        </button>
      ) : (
        <button
          type="button"
          className={'btn pk-go ' + (warn ? 'ol' : 'pri')}
          aria-label={`排入 ${label}`}
          onClick={onAdd}
        >
          排入
        </button>
      )}
    </article>
  )
}

export function PhoneBuilder(p: PhoneProps) {
  const { d, b, busy } = p
  const [step, setStep] = useState<Step>(p.start)
  const [tab, setTab] = useState<'pick' | 'done'>('pick')
  const box = useRef<HTMLDivElement>(null)
  const cur = b.classes[b.active] ?? b.classes[0]!
  const elective = b.type === '選修'
  const level = levelOf(b)
  const every = (f: (c: Cls) => boolean) => b.classes.every(f)
  const STEPS: [Step, string, boolean][] = [
    ['c', p.isEdit ? '時間' : '課程', true],
    ['t', '教師', every((c) => !!c.teacher)],
    ['r', '教室', every((c) => !!c.room)],
    ['s', '學生', elective || every((c) => c.students.length > 0)],
  ]
  const at = STEPS.findIndex((x) => x[0] === step)
  const next = STEPS[at + 1]
  const go = (s: Step) => {
    setStep(s)
    setTab('pick')
  }
  // 換步驟：回到這一步的開頭
  const first = useRef(true)
  useEffect(() => {
    if (first.current) first.current = false
    else window.scrollTo(0, 0)
  }, [step])

  const room = cur.room ? d.rById(cur.room) : undefined
  const limit = Math.min(b.cap, room?.cap ?? Infinity)
  const hitT = cur.teacher ? busy.find((c) => c.teacher === cur.teacher) : undefined
  const hitR = cur.room ? busy.find((c) => c.room === cur.room) : undefined
  const issue = hitT
    ? `教師衝堂：同時段已排 ${hitT.code}`
    : hitR
      ? `教室衝堂：同時段已排 ${hitR.code}`
      : cur.students.length > limit
        ? `人數超過上限 ${limit} 人`
        : ''

  const teacherRow = (t: Teacher) => {
    const hit = busy.find((c) => c.teacher === t.id)
    const also = b.classes.findIndex((c, i) => i !== b.active && c.teacher === t.id)
    const w = wishRank(t, b.subject)
    const ok = canTeach(t, level)
    return (
      <Pick
        key={t.id}
        title={t.name + ' 老師'}
        sub={`${t.type}・每週 ${d.tHours(t.id)}／${t.base} 小時`}
        label={t.name + ' 老師'}
        on={cur.teacher === t.id}
        warn={!!hit || also >= 0 || !ok || !t.wishes}
        onAdd={() => p.place('t', t.id)}
        onRemove={() => p.clear('t')}
        tags={
          <>
            {hit && <span className="chip red">此時段已排 {hit.code}</span>}
            {also >= 0 && <span className="chip red">已排 {p.code(also)}</span>}
            <span className={'chip ' + (w === undefined ? 'amb' : 'gy')}>
              {w === undefined ? '志願無回應' : w === null ? '非志願科目' : (WISH_NAMES[w] ?? '其他志願')}
            </span>
            {b.level !== 'T' && !elective && (
              <span className={'chip ' + (ok ? 'mt' : 'amb')}>
                {t.lv.length ? `可授 ${t.lv.join('、')} 級` : '未勾選級數'}
              </span>
            )}
          </>
        }
      />
    )
  }
  const roomRow = (r: Room) => {
    const used = busy.find((c) => c.room === r.id)
    const also = b.classes.findIndex((c, i) => i !== b.active && c.room === r.id)
    return (
      <Pick
        key={r.id}
        title={r.name}
        sub={`容納 ${r.cap} 人・${r.bld}`}
        label={r.name}
        on={cur.room === r.id}
        warn={!!used || also >= 0 || r.st !== '正常'}
        onAdd={() => p.place('r', r.id)}
        onRemove={() => p.clear('r')}
        tags={
          <>
            {used && <span className="chip red">此時段已被 {used.code} 使用</span>}
            {also >= 0 && <span className="chip red">{p.code(also)} 已使用</span>}
            {r.st !== '正常' && <span className="chip amb">{r.st}</span>}
            {r.cap < cur.students.length && <span className="chip amb">坐不下 {cur.students.length} 人</span>}
            {r.eq.map((e) => (
              <span key={e} className="chip gy">
                {e}
              </span>
            ))}
          </>
        }
      />
    )
  }
  const studentRow = (s: Student) => {
    const on = b.picks.includes(s.id)
    return (
      <label key={s.id} className={'pk pkst' + (on ? ' on' : '')}>
        <input type="checkbox" checked={on} onChange={(e) => p.pick(s.id, e.target.checked)} />
        <span className="pk-b">
          <b>
            {s.zh} <span className="en">{s.en}</span>
          </b>
          <small>
            {slotTag(s.code)}・{s.nat}・{s.special}
          </small>
          <span className="tags">
            <span className="pill" style={{ background: STUDENT_TYPES[s.type].color, color: '#fff' }}>
              {typeLabel(s)}
            </span>
            {(p.seats.get(s.id) ?? []).map((c) => (
              <span key={c.id} className={'chip ' + (c.hit ? 'red' : 'gy')}>
                {c.hit ? '同時段已在' : '已排'} {c.code}
              </span>
            ))}
            {s.forced && <span className="chip red">必排</span>}
            {s.notes.length > 0 && <span className="chip amb">備註 {s.notes.length}</span>}
          </span>
        </span>
      </label>
    )
  }
  // 沒衝堂的教室排前面
  const rooms = [...p.rooms].sort(
    (x, y) =>
      Number(busy.some((c) => c.room === x.id) || x.st !== '正常') -
      Number(busy.some((c) => c.room === y.id) || y.st !== '正常'),
  )

  return (
    <div className="pbuild" ref={box}>
      {/* 步驟條只在這一塊裡固定：捲到底時不會疊到下方固定列 */}
      <div>
        <h2 className="pb-t">{p.title}</h2>
        <ol className="pb-steps" aria-label="排課步驟">
          {STEPS.map(([k, label, done], i) => (
            <li key={k}>
              <button
                type="button"
                className={k === step ? 'on' : done ? 'done' : ''}
                aria-current={k === step ? 'step' : undefined}
                onClick={() => go(k)}
              >
                <i>{done && k !== step ? <Icon n="check" /> : i + 1}</i>
                {label}
              </button>
            </li>
          ))}
        </ol>
        {step === 'c' ? (
          <section className="pb-s">{p.first}</section>
        ) : (
          <section className="pb-s">
            {b.classes.length > 1 && (
              <div className="pb-cls" role="tablist" aria-label={`同時段 ${b.classes.length} 個班級`}>
                {b.classes.map((c, i) => {
                  const full = !!c.teacher && !!c.room && (elective || c.students.length > 0)
                  return (
                    <button
                      key={i}
                      type="button"
                      role="tab"
                      aria-selected={i === b.active}
                      className={i === b.active ? 'on' : ''}
                      onClick={() => p.setActive(i)}
                    >
                      {p.code(i)}
                      <small>{full ? '已排好' : '未完成'}</small>
                    </button>
                  )
                })}
              </div>
            )}
            {step === 't' && (
              <>
                <h3>選擇教師</h3>
                <p className="muted small">適合這個級數、志願序較前面的排在上面。</p>
                <Filters n={p.filtered.t}>{p.filters.t}</Filters>
                {p.teachers.length ? p.teachers.map(teacherRow) : <p className="muted">沒有符合條件的教師</p>}
              </>
            )}
            {step === 'r' && (
              <>
                <h3>選擇教室</h3>
                <p className="muted small">這個時段有空的排在上面。</p>
                <Filters n={p.filtered.r}>{p.filters.r}</Filters>
                {rooms.length ? rooms.map(roomRow) : <p className="muted">沒有符合條件的教室</p>}
              </>
            )}
            {step === 's' &&
              (elective ? (
                <div className="note blue">
                  <Icon n="info" c="#4a5b66" />
                  <div>選修課不用先排學生。課程公開後由學生自行登記，人數上限 {b.cap} 人。</div>
                </div>
              ) : (
                <>
                  <div className="pb-seg" role="tablist">
                    {(
                      [
                        ['pick', `可選學生（${p.students.length}）`],
                        ['done', `已排入（${cur.students.length}）`],
                      ] as const
                    ).map(([k, l]) => (
                      <button
                        key={k}
                        type="button"
                        role="tab"
                        aria-selected={tab === k}
                        className={tab === k ? 'on' : ''}
                        onClick={() => setTab(k)}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                  {tab === 'pick' ? (
                    <>
                      {p.filters.search}
                      <Filters n={p.filtered.s}>{p.filters.s}</Filters>
                      {p.pageOfStudents.length ? (
                        p.pageOfStudents.map(studentRow)
                      ) : (
                        <p className="muted">沒有符合條件的學生</p>
                      )}
                      {p.pager}
                    </>
                  ) : cur.students.length ? (
                    p.chosen
                  ) : (
                    <p className="muted">還沒有排入學生，請到「可選學生」勾選。</p>
                  )}
                </>
              ))}
            {p.addClass}
          </section>
        )}
        {(step === 's' || p.isEdit) && (
          <button type="button" className="btn ol2 pb-draft" disabled={p.saving} onClick={p.saveDraft}>
            <Icon n="draft" /> 還沒排完，存成草稿
          </button>
        )}
      </div>
      <div className="pb-bar">
        {b.picks.length > 0 && step === 's' ? (
          <div className="pb-sum">
            <b>已勾選 {b.picks.length} 位</b>
            <button type="button" className="btn pri" onClick={p.addPicked}>
              <Icon n="plus" /> 排入 {p.code(b.active)}
            </button>
          </div>
        ) : (
          <div className="pb-sum" aria-live="polite">
            <span className="lv">{p.code(b.active)}</span>
            <span className="pb-now">
              {cur.teacher ? d.tName(cur.teacher) : <em>未選教師</em>}・{room ? room.id : <em>未選教室</em>}
              {!elective && (
                <>
                  ・{cur.students.length}／{limit} 人
                </>
              )}
            </span>
            {issue && (
              <span className="pb-warn">
                <Icon n="warn" /> {issue}
              </span>
            )}
          </div>
        )}
        <div className="pb-btns">
          <button type="button" className="btn grey" onClick={at ? () => go(STEPS[at - 1]![0]) : p.onCancel}>
            {at ? '上一步' : '取消'}
          </button>
          {next && !(p.isEdit && step !== 'c') ? (
            <button type="button" className="btn pri" onClick={() => go(next[0])}>
              下一步：{next[0] === 's' && elective ? '確認' : '選' + next[1]}
            </button>
          ) : (
            <button type="button" className="btn ok" disabled={p.saving} onClick={p.save}>
              <Icon n="save" /> {p.saving ? '儲存中…' : p.saveText}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
