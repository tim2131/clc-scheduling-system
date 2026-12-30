// 排課用的卡片：教師、教室、學生，以及畫布裡的學生列
import {
  canTeach,
  hl2,
  slotTag,
  STUDENT_TYPES,
  wishRank,
  WISH_NAMES,
  type Course,
  type Room,
  type Student,
  type Teacher,
} from '@sched/shared'
import { ICONS } from '../../lib/icons'
import { Icon } from '../../ui/Icon'
import { typeLabel } from '../common'
import { openHistModal, openNotesModal } from './BuilderModals'
import { levelOf, type B } from './model'

const range = (b: B) => `${hl2(b.start)} ~ ${hl2(b.start + b.dur)}`
const Kebab = () => <span className="kebab" dangerouslySetInnerHTML={{ __html: ICONS.kebab }} />

function Remove({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="sx" aria-label={'移除' + label} title="移除" onClick={onClick}>
      <Icon n="x" />
    </button>
  )
}

export function TeacherCard({
  t,
  b,
  busy,
  onRemove,
}: {
  t: Teacher
  b: B
  /** 同時段已經排的課 */
  busy?: Course
  /** 有值代表已放在畫布上 */
  onRemove?: () => void
}) {
  const level = levelOf(b)
  const hist = t.hist.filter((h) => h[1] === b.subject && (b.type === '選修' || h[2] === b.level))
  const w = wishRank(t, b.subject)
  const ok = canTeach(t, level)
  return (
    <div
      className={'card tcard' + (onRemove ? ' slotted' : '')}
      data-t={onRemove ? undefined : t.id}
      aria-label={t.name + ' 老師'}
    >
      {onRemove ? <Remove label="教師" onClick={onRemove} /> : <Kebab />}
      <div className="nm">
        <Icon n="user" />[{t.name} 老師]
      </div>
      <div className="tags">
        <span className="chip">
          <Icon n="clock" /> {range(b)}
        </span>
      </div>
      <div className="tags">
        {w === undefined ? (
          <span className="chip dash">無回應</span>
        ) : (
          <span className="chip gy">
            <Icon n="star" /> {w === null ? '非志願科目' : (WISH_NAMES[w] ?? '其他志願')}
          </span>
        )}
        {t.others.slice(0, 2).map((o) => (
          <span key={o} className="chip dash">
            其他：{o}
          </span>
        ))}
      </div>
      <div className="tags">
        <span className={'chip' + (ok ? '' : ' amb')}>
          <Icon n="grad" />{' '}
          {t.lv.length ? (
            <span className="kp">
              可授 {t.lv.join('、')} 級{!ok && <span className="nw">（不含 {level} 級）</span>}
            </span>
          ) : (
            '未勾選級數'
          )}
        </span>
      </div>
      {busy && (
        <div className="tags">
          <span className="chip red">此時段已排 {busy.code}</span>
        </div>
      )}
      {hist.length > 0 && (
        <button type="button" className="hist" onClick={() => openHistModal(t.id, t.name)}>
          <Icon n="history" />
          曾授 {b.subject} ×{hist.length}季
        </button>
      )}
    </div>
  )
}

export function RoomCard({
  r,
  b,
  used,
  usedIn,
  lent,
  onRemove,
}: {
  r: Room
  b: B
  used?: Course
  /** 這次一起開的其他班已經用了這間 */
  usedIn?: string
  /** 上課期間有借用 */
  lent?: boolean
  onRemove?: () => void
}) {
  return (
    <div
      className={'card rcard' + (onRemove ? ' slotted' : '')}
      data-r={onRemove ? undefined : r.id}
      aria-label={r.name}
    >
      {onRemove ? <Remove label="教室" onClick={onRemove} /> : <Kebab />}
      <div className="nm">
        <Icon n="laptop" />[{r.name}]
      </div>
      <div className="tags">
        <span className="chip">
          <Icon n="clock" /> {range(b)}
        </span>
      </div>
      <div className="tags">
        <span className="chip cr">
          <Icon n="capacity" /> 容納人數：{r.cap}人
        </span>
      </div>
      <div className="tags">
        <span className="chip mt">
          <Icon n="checkSq" /> {r.eq[0] ?? '一般教室'}
        </span>
      </div>
      {used && (
        <div className="tags">
          <span className="chip red">
            <Icon n="warn" /> 此時段已被 {used.code} 使用
          </span>
        </div>
      )}
      {lent && (
        <div className="tags">
          <span className="chip amb">
            <Icon n="warn" /> 上課期間有借用
          </span>
        </div>
      )}
      {usedIn && (
        <div className="tags">
          <span className="chip red">{usedIn} 已使用</span>
        </div>
      )}
      {r.st !== '正常' && (
        <div className="tags">
          <span className="chip amb">{r.st}</span>
        </div>
      )}
    </div>
  )
}

export function StudentCard({
  s,
  at,
  picked,
  onPick,
}: {
  s: Student
  /** 已經在哪些班；hit 代表同時段 */
  at: { code: string; id: string; hit: boolean }[]
  picked: boolean
  onPick: (v: boolean) => void
}) {
  return (
    <div
      className={'card scard ' + STUDENT_TYPES[s.type].cls + (s.forced ? ' forced' : '')}
      data-s={s.id}
      aria-label={s.zh + ' ' + s.en}
    >
      <span className="ty">{typeLabel(s)}</span>
      <div className="sn">
        <b>{s.zh}</b>
        <span>{s.en}</span>
      </div>
      <div className="sm">
        <span>{s.nat}</span>
        <span className="sc">
          <Icon n="clock" />
          {slotTag(s.code)}
        </span>
        <span>{s.special}</span>
      </div>
      {(s.forced || s.notes.length > 0 || at.length > 0) && (
        <div className="flags">
          {at.map((c) => (
            <span key={c.id} className={'chip ' + (c.hit ? 'red' : 'gy')}>
              {c.hit ? '同時段已在' : '已排'} {c.code}
            </span>
          ))}
          {s.forced && (
            <span className="chip red">
              <Icon n="flag" /> 必排
            </span>
          )}
          {s.notes.length > 0 && (
            <button type="button" className="chip amb" onClick={() => openNotesModal(s.id, s.zh)}>
              <Icon n="notes" /> 備註 {s.notes.length}
            </button>
          )}
        </div>
      )}
      <div className="sact">
        <button type="button" className="sinfo" data-info={s.id} aria-label={s.zh + ' 詳細資訊'}>
          !
        </button>
        <input
          type="checkbox"
          className="spick"
          data-pick={s.id}
          checked={picked}
          aria-label={'勾選 ' + s.zh}
          onChange={(e) => onPick(e.target.checked)}
        />
      </div>
    </div>
  )
}

/** 畫布裡的學生；多個班時可以拖到別班，或按箭頭選班級 */
export function StudentRow({ s, onRemove, onMove }: { s: Student; onRemove: () => void; onMove?: () => void }) {
  return (
    <div className={'prow ' + STUDENT_TYPES[s.type].cls} data-s={s.id}>
      <span className="pn">
        <span className="pz">
          {s.zh}
          {s.forced && <span className="must">必排</span>}
        </span>
        <span className="pe">{s.en}</span>
      </span>
      <button type="button" className="sinfo" data-info={s.id} aria-label={s.zh + ' 詳細資訊'}>
        !
      </button>
      {onMove && (
        <button type="button" className="smv" aria-label={s.zh + ' 移到其他班'} title="移到其他班" onClick={onMove}>
          <Icon n="swap" />
        </button>
      )}
      <Remove label={' ' + s.zh} onClick={onRemove} />
    </div>
  )
}
