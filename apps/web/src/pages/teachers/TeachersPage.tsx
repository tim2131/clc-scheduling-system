import { useMemo, useState } from 'react'
import { DAYS, hl, hs, TERM, type Conflict } from '@sched/shared'
import { fmtDate } from '../../lib/date'
import { useData, type Data } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { closeModal, openModal, toast } from '../../ui/store'
import { openHistModal } from '../builder/BuilderModals'
import { dAdd, monOf } from '../calendar/calendarUtil'
import { scheduleToday } from '../../lib/date'
import { Options, usePager } from '../common'
import { FilterPanel } from '../courses/CoursesPage'
import { openTeacherEdit } from './TeacherEdit'

function BatchWish() {
  const d = useData()
  return (
    <>
      <div className="mb">
        <p className="muted">
          一次檢視所有老師的開課志願；未回應者以「無回應」標示。要修改請點各教師的「編輯教師資料」。
        </p>
        <div className="scroll">
          <table className="tbl z">
            <thead>
              <tr>
                <th>教師</th>
                <th>專兼任</th>
                <th>第一志願</th>
                <th>第二志願</th>
                <th>第三志願</th>
                <th>其他</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {d.teachers.map((x) => (
                <tr key={x.id}>
                  <td>
                    <b>{x.name}</b>
                  </td>
                  <td>{x.type}</td>
                  {x.wishes ? (
                    [0, 1, 2].map((i) => <td key={i}>{x.wishes![i] || '—'}</td>)
                  ) : (
                    <td colSpan={3}>
                      <span className="chip dash">無回應</span>
                    </td>
                  )}
                  <td>
                    {x.others.length
                      ? x.others.map((o) => (
                          <span key={o} className="chip dash">
                            {o.replace('其他：', '')}{' '}
                          </span>
                        ))
                      : '—'}
                  </td>
                  <td>
                    <button className="btn xs ed" onClick={() => openTeacherEdit(x.id, x.name)}>
                      <Icon n="pencil" /> 編輯
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="mf">
        <button className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回
        </button>
      </div>
    </>
  )
}

function ConflictBody({ id }: { id: string }) {
  const d = useData()
  const x = d.tById(id)!
  const cs = d.conflicts.filter((c) => c.a.term === TERM && (c.a.teacher === id || c.b.teacher === id))
  const days = [...new Set(cs.map((c) => DAYS[c.a.day - 1]))]
  const mon = monOf(scheduleToday())
  return (
    <>
      <div className="mb">
        <div className="mside">
          <div className="pc">
            <Icon n="avatar" c="#2f3e46" />
            <p>教師姓名：{x.name}</p>
            <p>職稱：{x.title}</p>
          </div>
          <div>
            <h3>
              <Icon n="chart" /> 衝突摘要
            </h3>
            <div className="box">
              <p>
                <Icon n="users" /> 總衝突數：{cs.length} 次
              </p>
              <p>
                <Icon n="swap" /> 教師重複：{cs.filter((c) => c.kind === '教師重複').length} 次
              </p>
              <p>
                <Icon n="laptop" /> 教室重複：{cs.filter((c) => c.kind === '教室重複').length} 次
              </p>
              <p>
                <Icon n="calendar" /> 影響天數(每週)：{days.length} 天 {days.length ? '(' + days.join('、') + ')' : ''}
              </p>
            </div>
            <h3>
              <Icon n="list" /> 衝突詳細清單
            </h3>
            {cs.length ? (
              cs.map((c: Conflict, i) => {
                const mine = c.a.teacher === id ? c.a : c.b
                const o = mine === c.a ? c.b : c.a
                return (
                  <div className="box" key={i}>
                    <p>
                      <b>日期：</b>
                      {fmtDate(dAdd(mon, mine.day - 1))}
                    </p>
                    <p>
                      <b>時段：</b>
                      {DAYS[mine.day - 1]} {hl(mine.start)}-{hl(mine.start + mine.dur)}
                    </p>
                    <p>
                      <b>課程名稱：</b>
                      {mine.name}
                      {mine.code}
                    </p>
                    <p>
                      <b>衝突對象(教師/課程/教室)：</b>
                      {d.tName(o.teacher)}/{o.name}
                      {o.code}/{o.room}教室
                    </p>
                    <p>
                      <b>判定狀態：</b>
                      <span className="pill p-red">{c.kind}</span>
                    </p>
                  </div>
                )
              })
            ) : (
              <div className="box">
                <p>本季沒有衝突時段。</p>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="mf">
        <button className="btn big pri" onClick={closeModal}>
          <Icon n="confirm" /> 確認
        </button>
        <button className="btn big grey" onClick={closeModal}>
          <Icon n="undo" /> 返回取消
        </button>
      </div>
    </>
  )
}

/** 依志願順位與剩餘時數排序：越適合排課的老師越前面 */
const autoScore = (d: Data, id: string) => {
  const t = d.tById(id)!
  const remain = t.base - d.tHours(id)
  return (t.wishes ? 0 : 1000) + (t.active ? 0 : 2000) - remain
}

export default function TeachersPage() {
  const d = useData()
  const empty = { type: '', state: '全部狀態', resp: '全部' }
  const [draft, setDraft] = useState(empty)
  const [f, setF] = useState(empty)
  const [q, setQ] = useState('')
  const [auto, setAuto] = useState(false)

  const list = useMemo(() => {
    const l = d.teachers.filter(
      (x) =>
        (!f.type || x.type === f.type) &&
        (f.state === '全部狀態'
          ? x.active
          : f.state === '已停用'
            ? !x.active
            : x.active && d.tState(x).label === f.state) &&
        (f.resp === '全部' || (f.resp === '無回應' ? !x.wishes : !!x.wishes)) &&
        (!q || x.name.includes(q)),
    )
    return auto ? [...l].sort((a, b) => autoScore(d, a.id) - autoScore(d, b.id)) : l
  }, [d, f, q, auto])
  const p = usePager(list, 9, JSON.stringify(f) + q + auto)
  const tc = d.conflicts.filter((x) => x.kind === '教師重複' && x.a.term === TERM)

  return (
    <>
      <FilterPanel
        title="教師授課意願與時數監控中心"
        onApply={() => setF(draft)}
        onClear={() => {
          setDraft(empty)
          setF(empty)
          setQ('')
        }}
        fields={[
          [
            '學期',
            <select className="in" aria-label="學期">
              <option>{TERM.split('（')[0]}</option>
            </select>,
          ],
          [
            '教師身分',
            <select
              className="in"
              id="tfTy"
              value={draft.type}
              onChange={(e) => setDraft({ ...draft, type: e.target.value })}
            >
              <Options placeholder="全部（專任／兼任）" items={['專任', '兼任']} />
            </select>,
          ],
          [
            '授課狀態',
            <select
              className="in"
              id="tfSt"
              value={draft.state}
              onChange={(e) => setDraft({ ...draft, state: e.target.value })}
            >
              <Options items={['全部狀態', '正常', '接近上限', '上限警示', '已停用']} />
            </select>,
          ],
          [
            '開課意願回應',
            <select
              className="in"
              id="tfR"
              value={draft.resp}
              onChange={(e) => setDraft({ ...draft, resp: e.target.value })}
            >
              <Options items={['全部', '已填寫', '無回應']} />
            </select>,
          ],
        ]}
      />
      <div className="panel">
        <span className="tagp">
          <Icon n="clockFill" /> 時段衝突偵測
        </span>
        <p className="cfh">
          <b>需調整名單 (同時段重複排課) :</b>
        </p>
        <p className="cfl">
          {tc
            .map(
              (x) =>
                `${d.tName(x.a.teacher)}：${x.a.name}${x.a.code} [${hs(x.a.start)} - ${hs(x.a.start + x.a.dur)}]、${x.b.name}${x.b.code}`,
            )
            .join('；') || '目前無教師同時段重複排課。'}
        </p>
        <div className="lbar">
          <button
            className="btn tb ok"
            id="tAuto"
            aria-pressed={auto}
            onClick={() => {
              setAuto(!auto)
              toast(auto ? '已恢復原本的教師順序' : '已依開課志願、時數餘裕自動整理順序')
            }}
          >
            <Icon n="refresh" /> {auto ? '恢復原本順序' : '一鍵自動整理志願序'}
          </button>
          <button
            className="btn tb ol2"
            id="tBatch"
            onClick={() => openModal({ title: '志願序批次檢視', cls: 'lg', raw: true, body: <BatchWish /> })}
          >
            <Icon n="list" /> 志願序批次編輯
          </button>
          <button className="btn tb ol2" id="tAdd" onClick={() => openTeacherEdit(null)}>
            <Icon n="userPlus" /> 新增教師
          </button>
          <div className="search">
            <Icon n="search" />
            <input
              className="in"
              id="tQ"
              placeholder="請輸入姓名搜尋"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="搜尋教師"
            />
          </div>
        </div>
        <div className="grid3 tgrid">
          {p.items.map((x) => {
            const h = d.tHours(x.id)
            const st = d.tState(x)
            const lvs = [...new Set(x.hist.map((q) => q[2]).filter((v) => v && v !== '—'))].sort()
            return (
              <div key={x.id} className="card tchr" style={x.active ? undefined : { opacity: 0.55 }}>
                <div className="hd">
                  <Icon n="avatar" c="#2f3e46" />
                  <div>
                    <b>{x.name}</b>
                    <span>
                      {x.title.replace('排課老師／', '')}・{x.type}
                    </span>
                  </div>
                  {!x.active && <span className="pill p-draft right">已停用</span>}
                </div>
                <p>
                  <b>時數監控 :</b>
                </p>
                <div className="bar">
                  <i style={{ width: Math.min(100, (h / x.base) * 100) + '%', background: st.color }} />
                </div>
                <div className="hrs">
                  <span>
                    已授課時數 ({h}/{x.base})
                  </span>
                  <span>
                    時數上限{' '}
                    <span style={{ color: h > x.base ? '#b83a2e' : 'inherit' }}>
                      ({h}/{x.base})
                    </span>
                  </span>
                </div>
                <p>
                  <b>狀態標籤 :</b>{' '}
                  <span className="chip" style={{ background: st.bg }}>
                    {st.label}
                  </span>
                </p>
                <p>
                  <b>意願統計 :</b>
                </p>
                {x.wishes ? (
                  x.wishes.map((w, i) => (
                    <p key={i}>
                      第{'一二三四五'[i]}志願 : [{w}]
                    </p>
                  ))
                ) : (
                  <p>
                    <span className="chip dash">無回應</span> <span className="muted">尚未填寫開課志願</span>
                  </p>
                )}
                {x.others.length > 0 && (
                  <p>
                    其他 :{' '}
                    {x.others.map((o) => (
                      <span key={o} className="chip dash">
                        {o.replace('其他：', '')}{' '}
                      </span>
                    ))}
                  </p>
                )}
                <p className="th">
                  歷年授課級數 :{' '}
                  {lvs.length ? (
                    lvs.map((v) => (
                      <span key={v} className="chip gy">
                        {v}級{' '}
                      </span>
                    ))
                  ) : (
                    <span className="muted">尚無紀錄</span>
                  )}{' '}
                  <a
                    href="#"
                    onClick={(e) => {
                      e.preventDefault()
                      openHistModal(x.id, x.name)
                    }}
                  >
                    紀錄
                  </a>
                </p>
                <div className="row tbtns">
                  <button className="btn sm olo" onClick={() => openTeacherEdit(x.id, x.name)}>
                    <Icon n="pencil" /> 編輯教師資料
                  </button>
                  <button
                    className="btn sm olb"
                    onClick={() =>
                      openModal({ title: `查看衝突時段 - ${x.name} 老師`, raw: true, body: <ConflictBody id={x.id} /> })
                    }
                  >
                    <Icon n="eye" /> 查看衝突時段
                  </button>
                </div>
              </div>
            )
          })}
          {!p.items.length && <p className="muted">沒有符合條件的教師</p>}
        </div>
        {p.bar}
      </div>
    </>
  )
}
