// 新增／編輯課程名稱的視窗：系統設定和「建立課程」共用
import { useState } from 'react'
import { SUBJECT_KIND_KEYS, SUBJECT_KINDS, subjectSchema, type Subject, type SubjectKind } from '@sched/shared'
import type { Course, Teacher } from '@sched/shared'
import { api } from '../../lib/api'
import { run, useData, usePatch, type Data } from '../../state/data'
import { FormBody, Picks } from '../../ui/FormBody'
import { openModal, toast } from '../../ui/store'
import { FieldError } from '../common'

/** 這個名稱目前有幾門課程（所有季別）、幾位老師的志願在用 */
export function usageOf(d: Data, s: Subject) {
  const tour = (term: string) => d.termById(term)?.program === 'tour'
  const courses = d.courses.filter(
    (c) =>
      c.name === s.name &&
      (s.kind === 'elective' ? c.type === '選修' : c.type !== '選修' && tour(c.term) === (s.kind === 'tour')),
  )
  const wishes = s.kind === 'tour' ? 0 : d.teachers.filter((t) => t.wishes?.includes(s.name)).length
  return { courses: courses.length, here: courses.filter((c) => c.term === d.term).length, wishes }
}

function SubjectForm({ s, kind, onDone }: { s?: Subject; kind: SubjectKind; onDone?: (name: string) => void }) {
  const d = useData()
  const patch = usePatch()
  const [v, setV] = useState({
    name: s?.name ?? '',
    en: s?.en ?? '',
    kind: s?.kind ?? kind,
    on: s?.active === false ? '停用' : '啟用',
  })
  const [err, setErr] = useState('')
  const used = s && usageOf(d, s)
  const renamed = !!s && v.name.trim() !== s.name
  const save = async () => {
    const r0 = subjectSchema.safeParse(v)
    if (!r0.success) {
      setErr(r0.error.issues[0]!.message)
      return false
    }
    const { name, en } = r0.data
    if (s) {
      const r = await run(
        api.patch<{
          subjects: Subject[]
          moved: { courses: number; teachers: number } | null
          courses?: Course[]
          teachers?: Teacher[]
        }>('/subjects/' + s.id, { name, en, active: v.on === '啟用' }),
        setErr,
      )
      if (!r) return false
      patch.subjects(r.subjects)
      if (r.courses) patch.courses(r.courses)
      if (r.teachers) patch.teachers(r.teachers)
      toast(
        r.moved && r.moved.courses + r.moved.teachers
          ? `已改名為「${name}」，同步更新 ${r.moved.courses} 門課程、${r.moved.teachers} 位老師的志願`
          : `已更新課程名稱：${name}`,
      )
    } else {
      const r = await run(api.post<{ subjects: Subject[] }>('/subjects', r0.data), setErr)
      if (!r) return false
      patch.subjects(r.subjects)
      toast(`已新增課程名稱：${name}`)
      onDone?.(name)
    }
  }
  return (
    <FormBody onSave={save} saveText={s ? '儲存' : '新增'} saveIcon={s ? 'save' : 'plus'}>
      {!onDone && !s && (
        <div className="fld" style={{ marginBottom: 16 }}>
          <label>分類：</label>
          <Picks
            label="分類"
            wide
            value={v.kind}
            onChange={(k) => setV({ ...v, kind: k as SubjectKind })}
            items={SUBJECT_KIND_KEYS.map((k) => [k, SUBJECT_KINDS[k]] as const)}
          />
        </div>
      )}
      <div className="fld">
        <label htmlFor="sjN">課程名稱：</label>
        <input
          className={'in' + (err ? ' bad' : '')}
          id="sjN"
          autoFocus
          maxLength={20}
          value={v.name}
          placeholder="例如：新聞華語"
          onChange={(e) => {
            setV({ ...v, name: e.target.value })
            setErr('')
          }}
        />
        <FieldError msg={err} />
      </div>
      <div className="fld" style={{ marginTop: 14 }}>
        <label htmlFor="sjE">英文名稱（選填）：</label>
        <input
          className="in"
          id="sjE"
          maxLength={40}
          value={v.en}
          placeholder="例如：Chinese in the News"
          onChange={(e) => setV({ ...v, en: e.target.value })}
        />
        <small className="muted" style={{ display: 'block', marginTop: 6 }}>
          英文版介面會顯示這個名稱，沒填就顯示中文。
        </small>
      </div>
      {s && (
        <div className="fld" style={{ marginTop: 14 }}>
          <label>狀態：</label>
          <Picks
            label="狀態"
            wide
            value={v.on}
            onChange={(on) => setV({ ...v, on })}
            items={[
              ['啟用', '啟用'],
              ['停用', '停用'],
            ]}
          />
          <small className="muted" style={{ display: 'block', marginTop: 6 }}>
            停用後不能再選，已經排好的課和老師的志願不受影響。
          </small>
        </div>
      )}
      {renamed && !!used && used.courses + used.wishes > 0 && (
        <p className="small" style={{ margin: '14px 0 0' }} aria-live="polite">
          改名後，{used.courses} 門課程和 {used.wishes} 位老師的志願會一起換成新名稱。
        </p>
      )}
    </FormBody>
  )
}

export const openSubjectForm = (o: { s?: Subject; kind?: SubjectKind; onDone?: (name: string) => void }) =>
  openModal({
    title: o.s
      ? `編輯課程名稱 - ${o.s.name}`
      : o.onDone
        ? `新增${SUBJECT_KINDS[o.kind ?? 'lang']}名稱`
        : '新增課程名稱',
    cls: 'sm',
    raw: true,
    body: <SubjectForm s={o.s} kind={o.kind ?? 'lang'} onDone={o.onDone} />,
  })
