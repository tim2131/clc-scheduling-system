// 重複設定：新增課程和編輯課程共用同一組欄位，下方直接列出實際上課的日期
import { useId } from 'react'
import { classDates, type Repeat } from '@sched/shared'
import { slash } from '../../lib/date'
import type { Data } from '../../state/data'
import { Options } from '../common'
import { pickRule, repeatOf, type B } from './model'

const RULES: Repeat['rule'][] = ['每週', '每兩週', '不重複']
const clampCount = (v: string) => Math.max(1, Math.min(30, Math.round(Number(v)) || 1))

export function RepeatFields({
  d,
  b,
  set,
  panel,
  wrong,
}: {
  d: Data
  b: B
  set: (p: Partial<B>) => void
  /** 編輯課程：放在上課時間的面板裡，欄位名稱用小字 */
  panel?: boolean
  /** 儲存時發現不能用的欄位 */
  wrong?: string
}) {
  const id = useId()
  const cls = (k: string) => 'in' + (wrong === k ? ' bad' : '')
  const once = b.rule === '不重複'
  const dates = b.from ? classDates({ days: b.days, repeat: repeatOf(d, b) }, d.cur, d.holidays) : []
  const first = dates[0]
  const last = dates.at(-1)
  return (
    <>
      <div className="fld">
        <label htmlFor={id + 'rule'}>{panel ? '重複設定' : '重複設定 :'}</label>
        <select
          className={cls('rule')}
          id={id + 'rule'}
          data-rp="rule"
          value={b.rule}
          onChange={(e) => set(pickRule(d, b, e.target.value as Repeat['rule']))}
        >
          <Options items={RULES} />
        </select>
      </div>
      <div className="fld">
        <label htmlFor={id + 'from'}>{panel ? '開始日期' : '開始日期 :'}</label>
        <input
          className={cls('from')}
          type="date"
          id={id + 'from'}
          data-rp="from"
          value={b.from}
          min={d.cur.start}
          max={d.cur.end}
          onChange={(e) => set({ from: e.target.value })}
        />
      </div>
      <div className="fld rpend">
        <label htmlFor={id + 'end'}>{panel ? '結束方式' : '結束方式 :'}</label>
        <div className="pair">
          <select
            className={cls('end')}
            id={id + 'end'}
            data-rp="end"
            disabled={once}
            value={b.endMode}
            onChange={(e) => set({ endMode: e.target.value as B['endMode'] })}
          >
            <Options
              items={[
                ['until', '直到日期'],
                ['count', '重複次數'],
              ]}
            />
          </select>
          {b.endMode === 'until' ? (
            <input
              className={cls('until')}
              type="date"
              aria-label="重複直到"
              data-rp="until"
              disabled={once}
              value={b.until}
              min={b.from || d.cur.start}
              max={d.cur.end}
              onChange={(e) => set({ until: e.target.value })}
            />
          ) : (
            <div className="unit">
              <input
                className={cls('count')}
                type="number"
                min={1}
                max={30}
                aria-label="重複次數"
                data-rp="count"
                disabled={once}
                value={b.count}
                onChange={(e) => set({ count: clampCount(e.target.value) })}
              />
              <span>次</span>
            </div>
          )}
        </div>
      </div>
      <div className="fld">
        <span className="rplb">{panel ? '上課日期' : '上課日期 :'}</span>
        <div className="rps" aria-live="polite">
          {first && last ? (
            <>
              <b>
                {slash(first)}
                {last !== first && '–' + slash(last)}
              </b>
              <span>共上課 {dates.length} 天</span>
            </>
          ) : (
            <span className="rpx">沒有上課日，請調整設定</span>
          )}
        </div>
      </div>
    </>
  )
}
