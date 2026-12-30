import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { daysName, hl2, hs, LEVELS, levelName, sharedDays, WISH_NAMES, type Teacher } from '@sched/shared'
import { useData, type Data } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { closeModal, openModal } from '../../ui/store'
import { Tabs } from '../../ui/Tabs'
import { PER, useListView } from '../../ui/ViewSwitch'
import { openHistModal } from '../builder/BuilderModals'
import { Options, usePager } from '../common'
import { FilterPanel } from '../courses/CoursesPage'
import { openTeacherEdit } from './TeacherEdit'
import { WishCollect } from './WishCollect'
import { openWishBatch, openWishSummary } from './WishTables'
import { found } from '../../lib/search'

function ConflictBody({ id }: { id: string }) {
  const d = useData()
  const x = d.tById(id)!
  const cs = d.conflicts.filter((c) => c.a.teacher === id || c.b.teacher === id)
  const days = [...new Set(cs.flatMap((c) => sharedDays(c.a, c.b)))]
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
                <Icon n="calendar" /> 影響天數(每週)：{days.length} 天 {days.length ? `(${daysName(days)})` : ''}
              </p>
            </div>
            <h3>
              <Icon n="list" /> 衝突詳細清單
            </h3>
            {cs.length ? (
              cs.map((c, i) => {
                const mine = c.a.teacher === id ? c.a : c.b
                const o = mine === c.a ? c.b : c.a
                return (
                  <div className="box" key={i}>
                    <p>
                      <b>星期：</b>
                      {daysName(sharedDays(c.a, c.b))}
                    </p>
                    <p>
                      <b>時段：</b>
                      {hl2(mine.start)}-{hl2(mine.start + mine.dur)}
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

const TABS = [
  ['list', '教師名單'],
  ['wish', '志願序收集'],
] as const

export default function TeachersPage() {
  const { tab } = useParams()
  const nav = useNavigate()
  const tabs = (
    <Tabs
      items={TABS}
      value={tab === 'wish' ? 'wish' : 'list'}
      onPick={(k) => nav(k === 'wish' ? '/teachers/wish' : '/teachers')}
    />
  )
  if (tab === 'wish')
    return (
      <div className="panel">
        {tabs}
        <WishCollect />
      </div>
    )
  return <TeacherList tabs={tabs} />
}

function TeacherList({ tabs }: { tabs: React.ReactNode }) {
  const d = useData()
  const empty = { type: '', state: '全部狀態', resp: '全部', level: '' }
  const [draft, setDraft] = useState(empty)
  const [f, setF] = useState(empty)
  const [q, setQ] = useState('')
  const list = useMemo(
    () =>
      d.teachers.filter(
        (x) =>
          (!f.type || x.type === f.type) &&
          (!f.level || x.lv.includes(f.level)) &&
          (f.state === '全部狀態'
            ? x.active
            : f.state === '已停用'
              ? !x.active
              : x.active && d.tState(x).label === f.state) &&
          (f.resp === '全部' || (f.resp === '無回應' ? !x.wishes : !!x.wishes)) &&
          found(q, x.name),
      ),
    [d, f, q],
  )
  const { view, switcher } = useListView('teachers')
  const p = usePager(list, PER[view], JSON.stringify(f) + q, switcher)
  const tc = d.conflicts.filter((x) => x.kind === '教師重複')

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
          ['季別', <input className="in" value={d.term} readOnly title="依上方選擇的季別" aria-label="季別" />],
          [
            '教師身分',
            <select
              className="in"
              id="tfTy"
              value={draft.type}
              onChange={(e) => setDraft({ ...draft, type: e.target.value })}
            >
              <Options placeholder="全部身分" items={['專任', '兼任']} />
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
          [
            '可授課級數',
            <select
              className="in"
              id="tfLv"
              value={draft.level}
              onChange={(e) => setDraft({ ...draft, level: e.target.value })}
            >
              <Options placeholder="全部級數" items={LEVELS.map((l) => [l, levelName(l)] as const)} />
            </select>,
          ],
        ]}
      />
      <div className="panel">
        {tabs}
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
                `${d.tName(x.a.teacher)}：${x.a.name}${x.a.code} [${daysName(sharedDays(x.a, x.b))} ${hs(x.a.start)} - ${hs(x.a.start + x.a.dur)}]、${x.b.name}${x.b.code}`,
            )
            .join('；') || '目前無教師同時段重複排課。'}
        </p>
        <div className="lbar">
          <button type="button" className="btn tb ok" onClick={openWishSummary}>
            <Icon n="refresh" /> 一鍵自動整理志願序
          </button>
          <button type="button" className="btn tb ol2" onClick={openWishBatch}>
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
        {!p.items.length ? (
          <p className="muted">沒有符合條件的教師</p>
        ) : view === 'list' ? (
          <TeacherTable list={p.items} d={d} />
        ) : (
          <div className="grid3 tgrid">
            {p.items.map((x) => (
              <TeacherCard key={x.id} x={x} d={d} />
            ))}
          </div>
        )}
        {p.bar}
      </div>
    </>
  )
}

const openConflict = (x: Teacher) =>
  openModal({ title: `查看衝突時段 - ${x.name} 老師`, raw: true, body: <ConflictBody id={x.id} /> })
/** 「排課老師／講師」只留職稱 */
const titleOf = (x: Teacher) => x.title.replace('排課老師／', '')

/** 清單：只放常用來比較的資料，其他在編輯裡看 */
function TeacherTable({ list, d }: { list: Teacher[]; d: Data }) {
  return (
    <div className="scroll">
      <table className="tbl z ltbl" id="tTable">
        <thead>
          <tr>
            <th>姓名與職稱</th>
            <th>專兼任</th>
            <th>已授課／基本時數</th>
            <th>狀態</th>
            <th>開課志願</th>
            <th>可授課級數</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          {list.map((x) => {
            const h = d.tHours(x.id)
            const st = d.tState(x)
            const wishes = [...(x.wishes ?? []), ...x.others]
            const more = wishes.slice(3)
            return (
              <tr key={x.id} className={x.active ? undefined : 'off'}>
                <td>
                  <b>{x.name}</b>
                  <span className="nm2">{titleOf(x)}</span>
                </td>
                <td>{x.type}</td>
                <td>
                  <div className="hrbar">
                    <div className="bar">
                      <i style={{ width: Math.min(100, (h / x.base) * 100) + '%', background: st.color }} />
                    </div>
                    <span className={h > x.base ? 'red' : undefined}>
                      {h}/{x.base}
                    </span>
                  </div>
                </td>
                <td>
                  {x.active ? (
                    <span className="chip" style={{ background: st.bg }}>
                      {st.label}
                    </span>
                  ) : (
                    <span className="pill p-draft">已停用</span>
                  )}
                </td>
                <td>
                  {wishes.length ? (
                    <ol className="wl">
                      {wishes.slice(0, 3).map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                      {more.length > 0 && (
                        <li className="more" title={more.join('、')}>
                          ＋{more.length}
                        </li>
                      )}
                    </ol>
                  ) : (
                    <span className="chip dash">無回應</span>
                  )}
                </td>
                <td>{x.lv.length ? x.lv.join('、') : <span className="muted">尚未勾選</span>}</td>
                <td>
                  <div className="ops">
                    <button className="btn xs olo" onClick={() => openTeacherEdit(x.id, x.name)}>
                      <Icon n="pencil" /> 編輯
                    </button>
                    <button className="btn xs olb" onClick={() => openConflict(x)}>
                      <Icon n="eye" /> 衝突
                    </button>
                    <button className="btn xs olb" onClick={() => openHistModal(x.id, x.name)}>
                      <Icon n="list" /> 紀錄
                    </button>
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function TeacherCard({ x, d }: { x: Teacher; d: Data }) {
  const h = d.tHours(x.id)
  const st = d.tState(x)
  const lvs = [...new Set(x.hist.map((q) => q[2]).filter((v) => v && v !== '—'))].sort()
  return (
    <div className="card tchr" style={x.active ? undefined : { opacity: 0.55 }}>
      <div className="hd">
        <Icon n="avatar" c="#2f3e46" />
        <div>
          <b>{x.name}</b>
          <span>
            {titleOf(x)}・{x.type}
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
        <span style={{ color: h > x.base ? '#b83a2e' : 'inherit' }}>
          {h > x.base ? `超過基本時數 ${h - x.base} 小時` : `尚可排 ${x.base - h} 小時`}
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
            {WISH_NAMES[i]} : [{w}]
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
              {o}
            </span>
          ))}
        </p>
      )}
      <p>
        可授課級數 :{' '}
        {x.lv.length ? (
          x.lv.map((v) => (
            <span key={v} className="chip">
              {v}級
            </span>
          ))
        ) : (
          <span className="muted">尚未勾選</span>
        )}
      </p>
      <p className="th">
        歷年授課級數 :{' '}
        {lvs.length ? (
          lvs.map((v) => (
            <span key={v} className="chip gy">
              {v}級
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
        <button className="btn sm olb" onClick={() => openConflict(x)}>
          <Icon n="eye" /> 查看衝突時段
        </button>
      </div>
    </div>
  )
}
