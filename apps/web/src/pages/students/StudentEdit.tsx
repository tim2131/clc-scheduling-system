import { useState } from 'react'
import {
  LEVELS,
  NOTE_CATEGORIES,
  SLOT_CODES,
  SPECIAL_STATUSES,
  TERM,
  type Student,
  type StudentNote,
} from '@sched/shared'
import { api } from '../../lib/api'
import { run, useData, usePatch } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { closeModal, confirmBox, openModal, toast } from '../../ui/store'
import { hasLevel, LvChip, Options, TypeChip } from '../common'

const FORCED_SLOTS = ['上午（週一至週五 08:00–12:00）', '上午 08:00–10:00', '下午 13:00–15:00', '下午 15:00–17:00']
const lvOf = (v: number, step = 120) => 'FEDCBA'[Math.min(5, Math.floor(v / step))]
const placeholder = (cat: string) =>
  cat === '教室需求' ? '例如：需安排低樓層或無障礙教室' : cat === '時段需求' ? '例如：每週三下午無法上課' : '請輸入內容'

function StudentForm({ id }: { id: string }) {
  const d = useData()
  const patch = usePatch()
  const s = d.sById(id)
  const [level, setLevel] = useState(s && hasLevel(s.level) ? s.level : (s?.sug ?? 'A'))
  const [code, setCode] = useState(s?.code ?? '111')
  const [special, setSpecial] = useState(s?.special ?? '')
  const [notes, setNotes] = useState<StudentNote[]>(s?.notes.map((n) => [...n] as StudentNote) ?? [])
  const [forcedOn, setForcedOn] = useState(!!s?.forced)
  const [forced, setForced] = useState(s?.forced ?? { slot: FORCED_SLOTS[0]!, why: '' })
  const [override, setOverride] = useState(false)
  const [reason, setReason] = useState('')
  if (!s) return <div className="mb">找不到這位學生</div>
  const isAdmin = d.me.role === 'admin'
  const cur = d.studentCourses(s.id)
  const place = cur.length ? '已編班' : s.type === 'new' ? '待分級' : '未編班'
  const tot = 36
  const pres = Math.round((tot * s.att) / 100)
  const leave = Math.min(tot - pres, Math.round((tot - pres) * 0.6))
  const abs = tot - pres - leave

  const save = async (judge: '判定完成' | '已同步') => {
    if (override && level !== s.sug && !reason.trim()) return toast('請填寫覆寫判定原因')
    const ns = notes.filter((n) => n[1].trim()).map((n) => [n[0], n[1].trim()] as StudentNote)
    if (override && level !== s.sug && reason.trim())
      ns.push(['其他', `覆寫判定（建議 ${s.sug} 級 → ${level} 級）：${reason.trim()}`])
    const body = {
      level,
      code,
      special,
      notes: ns,
      forced: forcedOn ? { slot: forced.slot, why: forced.why.trim() || '未填原因' } : null,
      judge,
    }
    const r = await run(
      api.patch<{ student: Student }>('/students/' + s.id, isAdmin ? body : { ...body, special: undefined }),
    )
    if (!r) return
    patch.student(r.student)
    closeModal()
    toast(`已儲存 ${s.zh} 的判定與備註`)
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
    const r = await run(api.patch<{ student: Student }>('/students/' + s.id, { active: !s.active }))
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
              報名時間 : {s.enroll}
            </p>
          </div>
          <div className="sed">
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
                <tr>
                  <td>聽力</td>
                  <td>{s.tests.listen}</td>
                  <td>{lvOf(s.tests.listen)}</td>
                </tr>
                <tr>
                  <td>閱讀</td>
                  <td>{s.tests.read}</td>
                  <td>{lvOf(s.tests.read)}</td>
                </tr>
                <tr>
                  <td>綜合聽讀</td>
                  <td>{s.tests.total}</td>
                  <td>{lvOf(s.tests.total, 140)}</td>
                </tr>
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
                      ? `延續生：依最近一期（${s.hist[0] ? s.hist[0][0] + ' ' + s.hist[0][1] + '級' : '—'}）一季升一級`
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
                  <td>{lvOf(s.tests.listen)}</td>
                  <td>{lvOf(s.tests.read)}</td>
                  <td>建議 {s.sug} 級</td>
                </tr>
              </tbody>
            </table>
            <div className="lvrow">
              <span className="lab">系統建議級數 :</span>
              <LvChip l={s.sug} />
            </div>
            <div className="lvrow">
              <span className="lab">老師最終判定級數 :</span>
              <select
                className="in"
                id="seLv"
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                aria-label="老師最終判定級數"
              >
                <Options items={LEVELS.map((l) => [l, l + '級'] as const)} />
              </select>
            </div>
            <label className="cb">
              <input type="checkbox" id="seOv" checked={override} onChange={(e) => setOverride(e.target.checked)} />{' '}
              確認修改系統建議級數，並將填寫覆寫原因
            </label>
            {override && (
              <>
                <p className="ovwarn">
                  <Icon n="warn" c="#b7770f" /> 請填寫覆寫判定原因（會記錄在備註）
                </p>
                <textarea
                  className="in"
                  value={reason}
                  maxLength={150}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="請輸入具體原因，例如：口語表現流利、學習週數換算錯誤..."
                />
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
                  placeholder="原因，例如：醫療－每週三下午復健"
                  onChange={(e) => setForced({ ...forced, why: e.target.value })}
                />
              </div>
            </div>
            <h3 className="sec2">偏好時段與身分</h3>
            <div className="grid2">
              <div className="fld">
                <label htmlFor="seCode">編號時段 :</label>
                <select className="in" id="seCode" value={code} onChange={(e) => setCode(e.target.value)}>
                  <Options items={Object.entries(SLOT_CODES).map(([k, v]) => [k, k + '　' + v] as const)} />
                </select>
              </div>
              <div className="fld">
                <label htmlFor="seSp">特殊身分 :</label>
                <select
                  className="in"
                  id="seSp"
                  value={special}
                  disabled={!isAdmin}
                  onChange={(e) => setSpecial(e.target.value)}
                >
                  <Options items={[...new Set([special, ...SPECIAL_STATUSES])].filter(Boolean)} />
                </select>
              </div>
            </div>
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
                      <td>{i === 0 && s.type === 'ret' ? '之後空 ' + s.gap + ' 季' : ''}</td>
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
                {cur.slice(0, 1).map((c) => (
                  <tr key={c.id}>
                    <td>{TERM.match(/（(.*)）/)?.[1]}（本季）</td>
                    <td>{c.code}</td>
                    <td>{c.name}</td>
                    <td>{d.tName(c.teacher)}</td>
                  </tr>
                ))}
                {s.hist.slice(s.type === 'cont' ? 1 : 0).map((h, i) => (
                  <tr key={i}>
                    <td>{h[0]}</td>
                    <td>
                      {h[1]}
                      {s.sec}
                    </td>
                    <td>綜合聽讀</td>
                    <td>{d.teachers[(i + s.sec) % 6]?.name}</td>
                  </tr>
                ))}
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
          </div>
        </div>
      </div>
      <div className="mf">
        <button className="btn big pri" id="seSave" onClick={() => save('判定完成')}>
          <Icon n="save" /> 儲存判定
        </button>
        <button className="btn big ol2" id="seSync" onClick={() => save('已同步')}>
          <Icon n="syncFile" /> 同步至系統
        </button>
        <button className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回取消
        </button>
        {isAdmin && (
          <button className="btn big rd" id="seDis" onClick={toggle}>
            {s.active ? '停用學生' : '啟用學生'}
          </button>
        )}
      </div>
    </>
  )
}

export const openStudentEdit = (id: string) =>
  openModal({ title: '編輯與判定學生分班結果', raw: true, body: <StudentForm id={id} /> })
