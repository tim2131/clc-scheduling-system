import { useNavigate } from 'react-router-dom'
import { DAYS, heat, hs, overCap, STUDENT_TYPES, type Course, type StudentType } from '@sched/shared'
import { useData } from '../../state/data'
import { Icon } from '../../ui/Icon'
import { closeDrawer, openDrawer } from '../../ui/store'
import { openCourseView } from './CourseView'

const TYPES: StudentType[] = ['new', 'cont', 'ret']

function SlotCompareBody({ ids, d: day, h }: { ids: string[]; d: number; h: number }) {
  const d = useData()
  const nav = useNavigate()
  const l = ids.map(d.cById).filter((c): c is Course => !!c)
  const tot = l.reduce((a, c) => a + c.students.length, 0)
  const cap = l.reduce((a, c) => a + c.cap, 0)
  return (
    <>
      <p style={{ margin: '0 0 4px', fontSize: 17 }}>
        <b>
          {DAYS[day - 1]} {hs(h)}
        </b>
        ・共 {l.length} 個班級
      </p>
      <p className="muted small" style={{ margin: '0 0 14px' }}>
        合計學生 {tot} / {cap} 人；同程度不同班別可在此一次確認人數、老師、教室是否平均。
      </p>
      <div className="cmp">
        {l.map((c) => {
          const st = c.students.map(d.sById)
          const k = (t: StudentType) => st.filter((s) => s && s.type === t).length
          const r = c.students.length / c.cap
          const cf = d.conflicts.filter((x) => x.a.id === c.id || x.b.id === c.id)
          const tc = d.tById(c.teacher)
          const rm = d.rById(c.room)
          const oc = overCap(c, rm)
          return (
            <div className="cmpc" key={c.id} style={cf.length ? { borderColor: '#d35014' } : undefined}>
              <h4>
                <span className={'ccode ' + heat(c)}>{c.code}</span>
                {c.name}
                <span className="right small muted">{c.room || '未排教室'}</span>
              </h4>
              <div className="kv" style={{ fontSize: 14 }}>
                <span>授課教師</span>
                <div>{tc ? `${tc.name}（${tc.type}，時數 ${d.tHours(tc.id)}/${tc.base}）` : '未排教師'}</div>
                <span>教室</span>
                <div>{rm ? `${rm.name}・容納 ${rm.cap} 人` : '未排教室'}</div>
                <span>人數</span>
                <div>
                  <div className="bar">
                    <i
                      style={{
                        width: Math.min(100, r * 100) + '%',
                        background: r < 0.5 ? '#8fbfb8' : r < 0.85 ? '#28737d' : '#d35014',
                      }}
                    />
                  </div>
                  {c.students.length} / {c.cap} 人
                </div>
                <span>學生組成</span>
                <div>
                  <div className="mix">
                    {TYPES.map((t) => (
                      <i
                        key={t}
                        style={{
                          width: (c.students.length ? (k(t) / c.students.length) * 100 : 0) + '%',
                          background: STUDENT_TYPES[t].color,
                        }}
                      />
                    ))}
                  </div>
                  <span className="small">
                    延續生 {k('cont')}・回流生 {k('ret')}・新生 {k('new')}
                  </span>
                </div>
              </div>
              {(cf.length > 0 || oc) && (
                <div className="note red" style={{ marginTop: 8 }}>
                  <Icon n="warn" c="#b83a2e" />
                  <div>
                    {cf.map((x) => `與 ${(x.a.id === c.id ? x.b : x.a).code} ${x.kind}`).join('、')}
                    {oc && (cf.length ? '；' : '') + `人數 ${c.students.length} 超過教室容納 ${rm!.cap} 人`}
                  </div>
                </div>
              )}
              <div className="row" style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className="btn xs"
                  style={{ background: '#fff', color: 'var(--teal)', borderColor: 'var(--teal)' }}
                  onClick={() => openCourseView(c.id)}
                >
                  <Icon n="eye" /> 查看
                </button>
                {d.can('admin') && !d.locked && (
                  <button
                    type="button"
                    className="btn xs"
                    style={{ background: 'var(--teal)', color: '#fff' }}
                    onClick={() => {
                      closeDrawer()
                      nav('/edit/' + c.id)
                    }}
                  >
                    <Icon n="pencil" /> 調整此班
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>
      <div className="row" style={{ marginTop: 16 }}>
        <button type="button" className="btn sm ol" onClick={closeDrawer}>
          關閉
        </button>
      </div>
    </>
  )
}

export function openSlotCompare(list: Course[], day: number, h: number) {
  const ids = list.filter((c) => c.days.includes(day) && c.start <= h && h < c.start + c.dur).map((c) => c.id)
  openDrawer(
    <>
      <Icon n="compare" /> 同時段班級比對
    </>,
    <SlotCompareBody ids={ids} d={day} h={h} />,
  )
}
