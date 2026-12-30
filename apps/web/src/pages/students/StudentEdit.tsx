import { useState } from 'react'
import {
  courseTime,
  levelName,
  nextLevel,
  NOTE_CATEGORIES,
  placement,
  scoreLevel,
  slotLabel,
  SLOT_KEYS,
  SPECIAL_STATUSES,
  type Student,
  type SlotKey,
  type StudentNote,
} from '@sched/shared'
import { api } from '../../lib/api'
import { run, useData, usePatch, withTerm } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { closeModal, confirmBox, openModal, toast } from '../../ui/store'
import { FieldError, hasLevel, LvChip, Options, TypeChip } from '../common'
import { LEVEL_OPTIONS, TESTS } from './levels'

const FORCED_SLOTS = ['上午（週一至週五 08:00–12:00）', '上午 08:00–10:00', '下午 13:00–15:00', '下午 15:00–17:00']
const placeholder = (cat: string) =>
  cat === '教室需求' ? '例如：需安排低樓層或無障礙教室' : cat === '時段需求' ? '例如：每週三下午無法上課' : '請輸入內容'

/** 依序點選時段排出志願；再點一次取消，後面的往前遞補 */
function PrefPicks({ value, onChange }: { value: SlotKey[]; onChange: (v: SlotKey[]) => void }) {
  return (
    <>
      <div className="prefp" role="group" aria-label="下一季時段志願序">
        {SLOT_KEYS.map((k) => {
          const i = value.indexOf(k)
          return (
            <button
              key={k}
              type="button"
              aria-pressed={i >= 0}
              onClick={() => onChange(i >= 0 ? value.filter((x) => x !== k) : [...value, k])}
            >
              <b>{i >= 0 ? i + 1 : ''}</b>
              <span>{slotLabel(k)}</span>
            </button>
          )
        })}
      </div>
      <small className="muted">
        {value.length ? '數字是志願順序，再點一次取消。' : '依想要的順序點選；沒選就保留原時段。'}
      </small>
    </>
  )
}

function StudentForm({ id }: { id: string }) {
  const d = useData()
  const patch = usePatch()
  const s = d.sById(id)
  const [level, setLevel] = useState(s && hasLevel(s.level) ? s.level : (s?.sug ?? 'A'))
  const [code, setCode] = useState(s?.code ?? '1')
  const [special, setSpecial] = useState(s?.special ?? '')
  const [notes, setNotes] = useState<StudentNote[]>(s?.notes.map((n) => [...n] as StudentNote) ?? [])
  const [forcedOn, setForcedOn] = useState(!!s?.forced)
  const [forced, setForced] = useState(s?.forced ?? { slot: FORCED_SLOTS[0]!, why: '' })
  const [why, setWhy] = useState(s?.judgeWhy ?? '')
  const [renew, setRenew] = useState(s?.renew ?? '—')
  const [prefs, setPrefs] = useState<SlotKey[]>(s?.prefs ?? [])
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  if (!s) return <div className="mb">找不到這位學生</div>
  const changed = level !== s.sug
  const cur = d.studentCourses(s.id)
  const place = placement(s, d.list, d.term)
  const tot = 36
  const pres = Math.round((tot * s.att) / 100)
  const leave = Math.min(tot - pres, Math.round((tot - pres) * 0.6))
  const abs = tot - pres - leave

  const save = async (sync: boolean) => {
    if (changed && !why.trim()) {
      setErr('請填寫改判原因')
      document.getElementById('seWhy')?.focus()
      return
    }
    setBusy(true)
    try {
      let student: Student | undefined
      const r = await run(
        api.patch<{ student: Student }>(withTerm('/students/' + s.id, d.term), {
          code,
          special,
          ...(renew !== '—' ? { renew, prefs: renew === '不續讀' ? [] : prefs } : {}),
          notes: notes.filter((n) => n[1].trim()).map((n) => [n[0], n[1].trim()]),
          forced: forcedOn ? { slot: forced.slot, why: forced.why.trim() || '未填原因' } : null,
        }),
      )
      if (!r) return
      student = r.student
      const reason = changed ? why.trim() : ''
      if (level !== s.level || reason !== s.judgeWhy) {
        const j = await run(
          api.post<{ students: Student[] }>(withTerm('/students/level', d.term), { ids: [s.id], level, why: reason }),
        )
        if (!j) return
        student = j.students.find((x) => x.id === s.id)
      }
      if (sync && student?.judge !== '已同步') {
        const y = await run(api.post<{ students: Student[] }>(withTerm('/students/sync', d.term), { ids: [s.id] }))
        if (!y) return
        student = y.students.find((x) => x.id === s.id)
      }
      if (student) patch.student(student)
      closeModal()
      toast(`已儲存 ${s.zh} 的判定與備註`)
    } finally {
      setBusy(false)
    }
  }
  const toggle = async () => {
    if (s.active) {
      const ok = await confirmBox({
        title: '停用學生',
        okText: '確認停用',
        msg: `停用 ${s.zh}（${s.en}）後，排課時將不再顯示於學生列表。`,
      })
      if (!ok) return
    }
    const r = await run(api.patch<{ student: Student }>(withTerm('/students/' + s.id, d.term), { active: !s.active }))
    if (!r) return
    patch.student(r.student)
    closeModal()
    toast(s.zh + (s.active ? ' 已停用' : ' 已啟用'))
  }

  return (
    <>
      <div className="mb">
        <div className="mside">
          <div className="pc">
            <Icon n="avatar" c="#2f3e46" />
            <p>學生姓名 : {s.zh}</p>
            <p>英文姓名 : {s.en}</p>
            <p>學號 : {s.id}</p>
            <p>國籍 : {s.nat}</p>
            <p>
              <TypeChip s={s} />
            </p>
            <p className="pcs">
              入學季度 : {s.entry}
              <br />
              班別 : {cur.map((c) => c.code).join('、') || '—'}（{place}）
              <br />
              {cur.map((c) => (
                <span key={c.id} className="pcc">
                  <span>課程 : {c.name}</span>
                  <span>時間 : {courseTime(c)}</span>
                  <span>教室 : {c.room || '未排教室'}</span>
                </span>
              ))}
              報名時間 : <span className="nw">{s.enroll}</span>
            </p>
          </div>
          {/* 已結束的季別：欄位全部鎖住 */}
          <fieldset className="plain sed" disabled={d.locked}>
            <h3>測驗成績</h3>
            <table className="tbl z c">
              <thead>
                <tr>
                  <th>測驗科目</th>
                  <th>測驗成績</th>
                  <th>等級</th>
                </tr>
              </thead>
              <tbody>
                {TESTS.map(([n, k]) => (
                  <tr key={k}>
                    <td>{n}</td>
                    <td>{s.tests[k] || '—'}</td>
                    <td>{s.tests[k] ? scoreLevel(s.tests[k]) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <h3>學習歷程換算</h3>
            <div className="lhbox">
              <div>
                <p>研修時數 : {s.hist.length ? s.hist.length * 3 + ' 個月' : '新生'}</p>
                <p>上課時數 : {s.hours} 小時/週</p>
                <p>學習歷程換算(週) : {(s.hours / 2).toFixed(1)}週</p>
                <p className="lhnote">
                  {s.type === 'ret'
                    ? `回流生：已空 ${s.gap} 季，依最近一期（${s.hist[0] ? s.hist[0][0] + ' ' + s.hist[0][1] + '級' : '—'}）學習狀況判定${s.gap >= 2 ? '，建議重新分級測驗' : ''}`
                    : s.type === 'cont'
                      ? s.level === '—'
                        ? '延續生：這一季還沒判定級數'
                        : `延續生：${d.locked ? '這一季' : '本季'} ${levelName(s.level)}，續讀後下一季升為 ${levelName(nextLevel(s.level))}`
                      : '新生：依分級測驗成績判定'}
                </p>
              </div>
              <Icon n="robot" className="lhbot" />
            </div>
            <h3>學習等級判定</h3>
            <table className="tbl z c">
              <thead>
                <tr>
                  <th>聽力等級</th>
                  <th>閱讀等級</th>
                  <th>級數建議</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{s.tests.listen ? scoreLevel(s.tests.listen) : '—'}</td>
                  <td>{s.tests.read ? scoreLevel(s.tests.read) : '—'}</td>
                  <td>建議 {s.sug} 級</td>
                </tr>
              </tbody>
            </table>
            <div className="lvrow">
              <span className="lab">系統建議級數 :</span>
              <LvChip l={s.sug} />
            </div>
            <div className="lvrow">
              <span className="lab">分班小組判定級數 :</span>
              <select
                className="in"
                id="seLv"
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                aria-label="分班小組判定級數"
              >
                <Options items={LEVEL_OPTIONS} />
              </select>
            </div>
            {s.judgeBy && (
              <p className="small muted" style={{ margin: '0 0 10px' }}>
                判定紀錄：{s.judgeBy}
                {s.judgeAt && `・${s.judgeAt}`}
              </p>
            )}
            {changed && (
              <>
                <p className="ovwarn">
                  <Icon n="warn" c="#b7770f" /> 和系統建議不同，請填寫改判原因（必填）
                </p>
                <textarea
                  className={'in' + (err ? ' bad' : '')}
                  id="seWhy"
                  value={why}
                  maxLength={100}
                  aria-label="改判原因"
                  aria-invalid={!!err}
                  onChange={(e) => {
                    setWhy(e.target.value)
                    setErr('')
                  }}
                  placeholder="例如：口語表現流利、學習週數換算錯誤"
                />
                <FieldError msg={err} />
              </>
            )}
            <h3>備註</h3>
            <p className="small muted" style={{ margin: '-6px 0 12px' }}>
              特殊因素（如需安排低樓層、無障礙教室或特定時段）可分項記錄，作為人工微調排班依據；可新增多筆。
            </p>
            <div id="noteBox">
              {notes.length ? (
                notes.map((n, i) => (
                  <div className="nrow" key={i}>
                    <select
                      className="in"
                      aria-label="類別"
                      value={n[0]}
                      onChange={(e) => setNotes(notes.map((x, j) => (j === i ? [e.target.value, x[1]] : x)))}
                    >
                      <Options items={NOTE_CATEGORIES} />
                    </select>
                    <input
                      className="in"
                      value={n[1]}
                      maxLength={200}
                      aria-label="備註內容"
                      placeholder={placeholder(n[0])}
                      onChange={(e) => setNotes(notes.map((x, j) => (j === i ? [x[0], e.target.value] : x)))}
                    />
                    <button
                      className="tbtn"
                      aria-label="刪除"
                      onClick={() => setNotes(notes.filter((_, j) => j !== i))}
                    >
                      <Icon n="trash" />
                    </button>
                  </div>
                ))
              ) : (
                <p className="muted small" style={{ margin: '0 0 10px' }}>
                  尚無備註
                </p>
              )}
            </div>
            <button
              className="btn xs ed"
              id="addNote"
              disabled={notes.length >= 20}
              onClick={() => setNotes([...notes, ['教室需求', '']])}
            >
              <Icon n="plus" /> 新增一筆備註
            </button>
            <div className="frow">
              <label className="cb fcb">
                <input type="checkbox" id="seF" checked={forcedOn} onChange={(e) => setForcedOn(e.target.checked)} />{' '}
                特定時段為「必排」（排課時強制提醒）
              </label>
              <div className="pair" id="seFBox" style={{ opacity: forcedOn ? 1 : 0.4 }}>
                <select
                  className="in"
                  id="seFS"
                  aria-label="必排時段"
                  disabled={!forcedOn}
                  value={forced.slot}
                  onChange={(e) => setForced({ ...forced, slot: e.target.value })}
                >
                  <Options items={FORCED_SLOTS.includes(forced.slot) ? FORCED_SLOTS : [forced.slot, ...FORCED_SLOTS]} />
                </select>
                <input
                  className="in"
                  id="seFW"
                  disabled={!forcedOn}
                  value={forced.why}
                  maxLength={100}
                  aria-label="必排原因"
                  placeholder="例如：每週三下午復健"
                  onChange={(e) => setForced({ ...forced, why: e.target.value })}
                />
              </div>
            </div>
            <h3 className="sec2">偏好時段與身分</h3>
            <div className="grid2">
              <div className="fld">
                <label htmlFor="seCode">編號時段 :</label>
                <select className="in" id="seCode" value={code} onChange={(e) => setCode(e.target.value)}>
                  <Options items={SLOT_KEYS.map((k) => [k, slotLabel(k)] as const)} />
                </select>
              </div>
              <div className="fld">
                <label htmlFor="seSp">特殊身分 :</label>
                <select className="in" id="seSp" value={special} onChange={(e) => setSpecial(e.target.value)}>
                  <Options items={[...new Set([special, ...SPECIAL_STATUSES])].filter(Boolean)} />
                </select>
              </div>
            </div>
            {s.renew !== '—' && d.program === 'reg' && (
              <>
                <h3>續讀調查</h3>
                <div className="fld">
                  <label htmlFor="seRn">續讀意願 :</label>
                  <select className="in" id="seRn" value={renew} onChange={(e) => setRenew(e.target.value)}>
                    <Options items={['確定續讀', '未回覆', '不續讀']} />
                  </select>
                </div>
                {renew !== '不續讀' && (
                  <div className="fld" style={{ marginTop: 14 }}>
                    <label>下一季時段志願序 :</label>
                    <PrefPicks value={prefs} onChange={setPrefs} />
                  </div>
                )}
              </>
            )}
            <h3>出席紀錄摘要</h3>
            <table className="tbl z c">
              <thead>
                <tr>
                  <th>本季出席率</th>
                  <th>應出席</th>
                  <th>出席</th>
                  <th>請假</th>
                  <th>缺席</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <b style={{ color: s.att < 85 ? '#b83a2e' : 'inherit' }}>{s.att}%</b>
                  </td>
                  <td>{tot} 堂</td>
                  <td>{pres}</td>
                  <td>{leave}</td>
                  <td>{abs}</td>
                </tr>
              </tbody>
            </table>
            <h3>學生學習歷程歷年對照</h3>
            <table className="tbl z c">
              <thead>
                <tr>
                  <th>季別</th>
                  <th>級數</th>
                  <th>備註</th>
                </tr>
              </thead>
              <tbody>
                {s.hist.length ? (
                  s.hist.map((h, i) => (
                    <tr key={i}>
                      <td>{h[0]}</td>
                      <td>{h[1]}級</td>
                      <td>{i === 0 && s.type === 'ret' ? `之後空 ${s.gap} 季` : ''}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={3} className="muted">
                      新生，尚無紀錄
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            <h3>選課／配班歷史紀錄</h3>
            <table className="tbl z c">
              <thead>
                <tr>
                  <th>季別</th>
                  <th>班別</th>
                  <th>課程</th>
                  <th>授課教師</th>
                </tr>
              </thead>
              <tbody>
                {cur.map((c) => (
                  <tr key={c.id}>
                    <td>{c.term}</td>
                    <td>{c.code}</td>
                    <td>{c.name}</td>
                    <td>{d.tName(c.teacher)}</td>
                  </tr>
                ))}
                {s.hist
                  .filter((h) => !cur.length || h[0] !== d.term)
                  .map((h, i) => {
                    // 從教師的授課紀錄對回當季、同級數的課
                    const t = d.teachers.find((x) => x.hist.some((y) => y[0] === h[0] && y[2] === h[1]))
                    return (
                      <tr key={i}>
                        <td>{h[0]}</td>
                        <td>
                          {h[1]}
                          {s.code}
                        </td>
                        <td>{t?.hist.find((y) => y[0] === h[0] && y[2] === h[1])?.[1] ?? '綜合聽讀'}</td>
                        <td>{t?.name ?? '—'}</td>
                      </tr>
                    )
                  })}
                {!cur.length && !s.hist.length && (
                  <tr>
                    <td colSpan={4} className="muted">
                      新生，尚無紀錄
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            <p className="small muted">
              <Icon n="shield" c="#4a5b66" /> 依個資規範，後台不保存護照／居留證號碼。
            </p>
          </fieldset>
        </div>
      </div>
      <div className="mf">
        {!d.locked && (
          <>
            <button className="btn big pri" id="seSave" disabled={busy} onClick={() => save(false)}>
              <Icon n="save" /> 儲存判定
            </button>
            <button className="btn big ol2" id="seSync" disabled={busy} onClick={() => save(true)}>
              <Icon n="syncFile" /> 同步至系統
            </button>
          </>
        )}
        <button className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> {d.locked ? '返回' : '返回取消'}
        </button>
        {!d.locked && (
          <button className="btn big rd" id="seDis" onClick={toggle}>
            {s.active ? '停用學生' : '啟用學生'}
          </button>
        )}
      </div>
    </>
  )
}

function EditTitle() {
  return <>{useData().locked ? '查看學生分班結果' : '編輯與判定學生分班結果'}</>
}
export const openStudentEdit = (id: string) =>
  openModal({ title: <EditTitle />, raw: true, body: <StudentForm id={id} /> })
