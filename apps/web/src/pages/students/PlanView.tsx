// 時段意願與開班：匯入時段意願 → 決定開班 → 帶入新增課程 → 通知學生
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  levelName,
  LEVELS,
  planKey,
  planLevel,
  planRow,
  SLOT_CODES,
  slotShort,
  slotTag,
  type PlanRow,
  type Settings,
  type Student,
} from '@sched/shared'
import { api } from '../../lib/api'
import { run, useData, usePatch } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { FormBody, Picks } from '../../ui/FormBody'
import { closeModal, confirmBox, openModal, toast } from '../../ui/store'
import { planSubject, subjectsOf } from '../builder/model'
import { hasLevel, Options, sortStudents, TypeChip } from '../common'
import { isPlaced, openPlaced } from './Placed'

const CODES = Object.keys(SLOT_CODES)
const SIZES = [6, 8, 10, 13]
const STEPS = [
  ['匯入時段意願', '從 Excel 匯入，看各時段的人數'],
  ['決定開班', '選課程和班數，這時還不會產生課程'],
  ['前往開班', '排好老師、教室和學生，課程才會出現在行事曆'],
  ['通知學生', '匯出分班結果；學生也能登入查看'],
] as const
/** 平行班合併顯示：A1-1～A1-3 */
/** 決定是「共開 N 班」，不是不開班或併入 */
const isCount = (v: string) => /^\d$/.test(v)
const codes = (l: PlanRow['open']) => {
  const a = l.map((c) => c.code).sort()
  return a.length > 2 ? `${a[0]}～${a[a.length - 1]}` : a.join('、')
}
const subjects = (l: PlanRow['open']) => [...new Set(l.map((c) => c.name))].join('、')
// 記住正在看哪一級，去開班再回來時不用重選
let lastLevel = 'A'

function PlanList({ level, code }: { level: string; code: string }) {
  const d = useData()
  const list = sortStudents(
    d.students.filter((s) => s.active && planLevel(s) === level && s.code === code),
    d.settings,
  )
  const table = (l: Student[]) =>
    l.length ? (
      <div className="scroll">
        <table className="tbl z bwtbl">
          <thead>
            <tr>
              <th>姓名</th>
              <th>國籍</th>
              <th>類型</th>
              <th>級數</th>
              <th>目前班別</th>
              <th>報名時間</th>
            </tr>
          </thead>
          <tbody>
            {l.map((s) => (
              <tr key={s.id}>
                <td>
                  <b>{s.zh}</b> {s.en}
                </td>
                <td>{s.nat}</td>
                <td>
                  <TypeChip s={s} />
                </td>
                <td>{hasLevel(s.level) ? levelName(s.level) : `建議 ${s.sug}級（待判定）`}</td>
                <td>
                  {d
                    .studentCourses(s.id)
                    .map((c) => c.code)
                    .join('、') || <span className="muted">未編班</span>}
                </td>
                <td className="small">{s.enroll}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ) : (
      <p className="muted">沒有學生</p>
    )
  const fresh = list.filter((s) => s.type === 'new')
  const old = list.filter((s) => s.type !== 'new')
  return (
    <>
      <h3>新生 {fresh.length} 位</h3>
      {table(fresh)}
      <h3>舊生 {old.length} 位</h3>
      {table(old)}
    </>
  )
}

/** 決定這個時段開哪一門課、開幾班：人數和建議放在一起看，選好按儲存 */
function DecideForm({
  r,
  items,
  names,
  first,
  onSave,
}: {
  r: PlanRow
  items: (readonly [string, string])[]
  /** 可以選的課程名稱，和一開始帶入的那一個 */
  names: string[]
  first: string
  onSave: (v: string, name: string) => Promise<boolean>
}) {
  const [v, setV] = useState(r.decision)
  const [name, setName] = useState(first)
  const fresh = r.own.filter((s) => s.type === 'new').length
  return (
    <FormBody
      onSave={() => (v === r.decision && (name === first || !isCount(v)) ? toast('開班決定沒有變更') : onSave(v, name))}
    >
      <div className="trf">
        <div>
          <span>想上的學生</span>
          <b>
            {r.own.length} 人（新生 {fresh}・舊生 {r.own.length - fresh}）
          </b>
        </div>
        {r.merged.length > 0 && (
          <div>
            <span>其他時段併入</span>
            <b>{r.merged.length} 人</b>
          </div>
        )}
        <div>
          <span>系統建議</span>
          <b>{r.suggest > 0 ? `開 ${r.suggest} 班` : r.suggest < 0 ? '人數偏少，建議合併' : '無人選'}</b>
        </div>
        <div>
          <span>本季已開</span>
          <b>{r.open.length ? `${r.open.length} 班（${codes(r.open)}・${subjects(r.open)}）` : '尚未開班'}</b>
        </div>
      </div>
      <h3>老師決定</h3>
      <Picks
        wide
        label="開班決定"
        value={v}
        onChange={setV}
        items={items.map(([k, l]) => [k, l, k && k === String(r.suggest) ? '系統建議' : undefined] as const)}
      />
      {isCount(v) && (
        <div className="fld dcn">
          <label htmlFor="dcName">課程名稱</label>
          <select className="in" id="dcName" value={name} onChange={(e) => setName(e.target.value)}>
            <Options items={names} />
          </select>
        </div>
      )}
    </FormBody>
  )
}

export function PlanView() {
  const d = useData()
  const patch = usePatch()
  const nav = useNavigate()
  const [picked, setPicked] = useState(lastLevel)
  const act = d.students.filter((s) => s.active)
  const levels = LEVELS.filter((l) => act.some((s) => planLevel(s) === l)) as string[]
  const level = levels.includes(picked) ? picked : (levels[0] ?? 'A')
  const rowOf = (l: string, k: string) =>
    planRow(l, k, {
      students: act,
      courses: d.courses,
      term: d.term,
      decisions: d.settings.openDecisions,
      size: d.settings.planSize,
    })
  const waiting = (l: string) => CODES.filter((k) => rowOf(l, k).need > 0).length
  const rows = CODES.map((k) => rowOf(level, k))
  const most = Math.max(1, ...rows.map((r) => r.own.length))
  const done = rows.filter((r) => r.decision).length

  const save = async (body: Partial<Pick<Settings, 'openDecisions' | 'openSubjects' | 'planSize'>>) => {
    const r = await run(api.patch<{ settings: Settings }>('/settings', body))
    if (r) patch.settings(r.settings)
    return r
  }
  const decide = async (k: string, v: string, name: string) => {
    const key = planKey(d.term, level, k)
    const s = await save({ openDecisions: { [key]: v }, ...(isCount(v) && { openSubjects: { [key]: name } }) })
    if (!s) return false
    const r = planRow(level, k, {
      students: act,
      courses: d.courses,
      term: d.term,
      decisions: s.settings.openDecisions,
      size: s.settings.planSize,
    })
    const at = `${level}級 ${slotShort(k)}`
    toast(
      !v
        ? `${at} 已改回尚未決定`
        : v === 'x'
          ? `已儲存：${at} 不開班`
          : v[0] === 'm'
            ? `已儲存：${at} 併入 ${slotShort(v[1]!)}`
            : r.need
              ? `已儲存。還要再開 ${r.need} 班，請按「前往開班」`
              : r.open.length > Number(v)
                ? `已儲存。目前已開 ${r.open.length} 班，比決定多 ${r.open.length - Number(v)} 班`
                : `已儲存。${at} 的班級已開足`,
    )
    return true
  }
  const clear = async () => {
    const ok = await confirmBox({
      title: `清除${level}級決定`,
      okText: '確認清除',
      msg: (
        <>
          {level}級所有時段會改回「尚未決定」。
          <br />
          已經建立的課程不受影響。
        </>
      ),
    })
    if (!ok) return
    const all = Object.fromEntries(CODES.map((k) => [planKey(d.term, level, k), '']))
    if (await save({ openDecisions: all })) toast(`已清除${level}級的開班決定`)
  }

  const next = (r: PlanRow) => {
    const n = r.open.length
    if (!r.decision) return <span className="muted">等老師決定</span>
    const left = n > 0 && <small className="pwarn">已開的 {n} 班不會自動取消</small>
    if (r.decision === 'x')
      return (
        <>
          <span className="pill p-draft">不開班</span>
          {r.own.length > 0 && <small>{r.own.length} 位學生需改選其他時段</small>}
          {left}
        </>
      )
    if (r.decision[0] === 'm')
      return (
        <>
          <span className="pill p-blue">已併入</span>
          {left || <small>開班時學生會一起帶入</small>}
        </>
      )
    if (r.need)
      return (
        <button type="button" className="btn sm pri" onClick={() => nav(`/builder?level=${level}&code=${r.code}`)}>
          <Icon n="plus" /> 前往開班（{r.need} 班）
        </button>
      )
    return n > Number(r.decision) ? (
      <>
        <span className="pill p-amb">多開 {n - Number(r.decision)} 班</span>
        <small>已開 {n} 班，請到課程管理調整</small>
      </>
    ) : (
      <>
        <span className="pill p-ok">已開足</span>
        <small>{n} 班都已建立</small>
      </>
    )
  }
  const options = (r: PlanRow): (readonly [string, string])[] => [
    ['', '尚未決定'],
    ...[1, 2, 3, 4].map((n) => [String(n), `共開 ${n} 班`] as const),
    // 已經有別的時段併進來，就不能再把自己併走或不開
    ...(r.from.length
      ? []
      : [
          ...CODES.filter(
            (x) => x !== r.code && !/^[mx]/.test(d.settings.openDecisions[planKey(d.term, level, x)] ?? ''),
          ).map((x) => ['m' + x, `併入 ${slotShort(x)}`] as const),
          ['x', '不開班'] as const,
        ]),
  ]

  const openDecide = (r: PlanRow) =>
    openModal({
      title: `開班決定・${level}級 ${SLOT_CODES[r.code]}`,
      cls: 'sm',
      raw: true,
      body: (
        <DecideForm
          r={r}
          items={options(r)}
          names={subjectsOf(d, '小班')}
          first={planSubject(d, level, r.code)}
          onSave={(v, name) => decide(r.code, v, name)}
        />
      ),
    })

  const at = d.settings.slotsAt[d.term]
  const steps = (
    <div className="plansteps">
      {STEPS.map(([t, p], i) => (
        <div key={t}>
          <b>{i + 1}</b>
          <p>
            <strong>{t}</strong>
            {p}
          </p>
        </div>
      ))}
    </div>
  )
  const source = (
    <div className="plansrc">
      <Icon n="excel" c="#28737d" />
      <p>
        <b>{act.length ? `${act.length} 位學生的時段意願` : '還沒有學生的時段意願'}</b>
        <small>
          {!act.length
            ? '請先匯入學生名單，再匯入時段意願'
            : at
              ? `最近匯入：${at.replace(/-/g, '/')}`
              : '依學生名單上的編號時段'}
        </small>
      </p>
      <div className="row">
        <button type="button" className="btn sm pri" onClick={() => nav('/reports/import?type=slots')}>
          <Icon n="importFile" /> 匯入時段意願
        </button>
        <button type="button" className="btn sm ol2" disabled={!d.list.some(isPlaced)} onClick={openPlaced}>
          <Icon n="export" /> 匯出分班結果
        </button>
      </div>
    </div>
  )

  if (!levels.length)
    return (
      <>
        {steps}
        {source}
        <p className="muted plnone">{d.term}目前沒有報名的學生。</p>
      </>
    )
  return (
    <>
      {steps}
      {source}
      <div className="planbar">
        <div className="planlv" role="group" aria-label="級數">
          {levels.map((l) => {
            const w = waiting(l)
            return (
              <button
                key={l}
                type="button"
                className={l === level ? 'on' : ''}
                aria-pressed={l === level}
                onClick={() => {
                  lastLevel = l
                  setPicked(l)
                }}
              >
                {l}級<small>{act.filter((s) => planLevel(s) === l).length} 人</small>
                {w > 0 && <i title={`還有 ${w} 個時段待開班`}>{w}</i>}
              </button>
            )
          })}
        </div>
        <label className="plansz">
          建議班數以每班{' '}
          <select
            className="in"
            aria-label="每班人數"
            value={d.settings.planSize}
            onChange={(e) => save({ planSize: Number(e.target.value) })}
          >
            <Options items={SIZES.map(String)} />
          </select>{' '}
          人估算
        </label>
      </div>
      <div className="scroll">
        <table className="tbl plantb">
          <thead>
            <tr>
              <th>上課時段</th>
              <th>想上的學生</th>
              <th>建議開班</th>
              <th>本季已開</th>
              <th>老師決定</th>
              <th>下一步</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const fresh = r.own.filter((s) => s.type === 'new').length
              const old = r.own.length - fresh
              const pct = (n: number) => (r.own.length ? (n / r.own.length) * 100 : 0) + '%'
              return (
                <tr key={r.code} className={/^[mx]/.test(r.decision) ? 'offrow' : ''}>
                  <td>
                    <b className="pt">{SLOT_CODES[r.code]}</b>
                    <small>
                      {slotTag(r.code)}
                      <span className="wkd">・週一至週五</span>
                    </small>
                  </td>
                  <td>
                    <div className="pw">
                      <b>{r.own.length} 人</b>
                      <span>
                        新生 {fresh}・舊生 {old}
                      </span>
                      {r.own.length > 0 && (
                        <button
                          type="button"
                          className="lnk"
                          onClick={() =>
                            openModal({
                              title: `${level}級・${SLOT_CODES[r.code]}學生名單`,
                              cls: 'wide',
                              body: <PlanList level={level} code={r.code} />,
                              foot: (
                                <button type="button" className="btn big grey" onClick={closeModal}>
                                  <Icon n="undo" /> 返回
                                </button>
                              ),
                            })
                          }
                        >
                          查看名單
                        </button>
                      )}
                    </div>
                    <div className="mix" style={{ width: (r.own.length / most) * 100 + '%' }}>
                      <i style={{ width: pct(fresh), background: 'var(--new)' }} />
                      <i style={{ width: pct(old), background: 'var(--cont)' }} />
                    </div>
                    {r.merged.length > 0 && (
                      <small className="padd">
                        ＋{r.merged.length} 人由{r.from.map((k) => slotShort(k)).join('、')} 併入，共{' '}
                        {r.own.length + r.merged.length} 人
                      </small>
                    )}
                  </td>
                  <td>
                    {r.suggest > 0 ? (
                      <b>{r.suggest} 班</b>
                    ) : r.suggest < 0 ? (
                      <>
                        <b>人數偏少</b>
                        <small>建議合併</small>
                      </>
                    ) : (
                      <span className="muted">無人選</span>
                    )}
                  </td>
                  <td>
                    {r.open.length ? (
                      <>
                        <b>{r.open.length} 班</b>
                        <small className="nw">{codes(r.open)}</small>
                        <small>{subjects(r.open)}</small>
                      </>
                    ) : (
                      <span className="muted">尚未開班</span>
                    )}
                  </td>
                  <td>
                    {r.decision ? (
                      <div className="pdc">
                        <b>{options(r).find(([v]) => v === r.decision)?.[1]}</b>
                        {isCount(r.decision) && <small>{planSubject(d, level, r.code)}</small>}
                        <button type="button" className="lnk" onClick={() => openDecide(r)}>
                          修改決定
                        </button>
                      </div>
                    ) : (
                      <button type="button" className="btn sm ol2" onClick={() => openDecide(r)}>
                        <Icon n="pencil" /> 決定開班
                      </button>
                    )}
                  </td>
                  <td className="pnx">{next(r)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="row planft">
        <span className="legend">
          <span>
            <i className="sw" style={{ background: 'var(--new)' }} />
            新生
          </span>
          <span>
            <i className="sw" style={{ background: 'var(--cont)' }} />
            舊生（延續生＋回流生）
          </span>
        </span>
        <span className="muted">
          {level}級已決定 {done}／{rows.length} 個時段
        </span>
        <button type="button" className="btn sm ol right" disabled={!done} onClick={clear}>
          <Icon n="undo" /> 清除{level}級決定
        </button>
      </div>
      <ul className="planhelp">
        <li>
          <b>共開 N 班</b>：這個時段總共要有幾班，已開的也算在內。例如選 3 班、已開 1 班，就會帶你再開 2 班。
        </li>
        <li>
          <b>併入其他時段</b>：這個時段不單獨開班，人數加到你選的時段。學生原本填的時段不會被改掉。
        </li>
        <li>
          <b>新生級數</b>：還沒判定的新生，先用系統建議級數計算；要先完成判定，才能排進班級。
        </li>
      </ul>
    </>
  )
}
