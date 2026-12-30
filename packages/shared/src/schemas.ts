// 輸入驗證：前端表單與後端 API 共用同一份規則
import { z } from 'zod'
import {
  EQUIPMENT,
  LEVELS,
  MAX_OTHER_WISHES,
  MAX_PARALLEL,
  MAX_WISHES,
  NO_LEVEL,
  PASSWORD_RULE,
  SLOT_KEYS,
  STAFF_ROLES,
  STUDENT_SORTS,
  SUBJECT_KIND_KEYS,
} from './constants'
import { datesError, daysBetween, draftMissing, wishError } from './rules'

const id = (max = 16) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[A-Za-z0-9_-]+$/, '代碼格式不正確')
const text = (max: number) => z.string().trim().max(max)
const name = (max = 32) => z.string().trim().min(1, '請輸入名稱').max(max)
const level = z.enum([...LEVELS, '—'])

export const loginSchema = z.object({
  username: z.string().trim().min(1, '請輸入帳號').max(32),
  password: z.string().min(1, '請輸入密碼').max(PASSWORD_RULE.maxLength),
})

export const passwordSchema = z
  .string()
  .min(PASSWORD_RULE.minLength, `密碼${PASSWORD_RULE.hint}`)
  .max(PASSWORD_RULE.maxLength, '密碼太長')
  .regex(PASSWORD_RULE.pattern, `密碼${PASSWORD_RULE.hint}`)

export const changePasswordSchema = z
  .object({
    current: z.string().min(1, '請輸入目前密碼').max(PASSWORD_RULE.maxLength),
    next: passwordSchema,
    confirm: z.string(),
  })
  .refine((v) => v.next === v.confirm, { message: '兩次輸入的密碼不一致', path: ['confirm'] })
  .refine((v) => v.next !== v.current, { message: '新密碼不可與目前密碼相同', path: ['next'] })

export const profileSchema = z.object({ name: name(16) })
export const unlockSchema = z.object({ password: z.string().min(1, '請輸入密碼').max(PASSWORD_RULE.maxLength) })

const ymd = z.iso.date('日期格式不正確')
const termId = text(24).min(1, '請選擇季別')
const courseLevel = z.enum([...LEVELS, NO_LEVEL, '—'])

const days = z
  .array(z.number().int().min(1).max(7))
  .min(1, '至少要有一個上課日')
  .max(7)
  .transform((l) => [...new Set(l)].sort((a, b) => a - b))
const repeat = z
  .object({
    rule: z.enum(['每週', '每兩週', '不重複']),
    from: ymd.nullable(),
    until: ymd.nullable(),
    count: z.number().int().min(1).max(30).nullable(),
  })
  .refine((v) => !v.from || !v.until || v.until >= v.from, { message: '直到日期不能早於開始日期', path: ['until'] })
const courseFields = {
  name: name(32),
  level: courseLevel,
  days,
  start: z.number().int().min(8).max(17),
  dur: z.number().int().min(1).max(4),
  /** 空字串 = 還沒排，只有草稿可以 */
  teacher: z.union([id(8), z.literal('')]),
  room: z.union([id(16), z.literal('')]),
  cap: z.number().int().min(1).max(60),
  students: z.array(id(12)).max(60),
  repeat,
  status: z.enum(['正常', '草稿']),
}
const endsInDay = (v: { start?: number; dur?: number }) =>
  v.start === undefined || v.dur === undefined || v.start + v.dur <= 18
const END_MSG = { message: '課程結束時間不可超過 18:00', path: ['dur'] }

export const courseCreateSchema = z
  .object({ term: termId, type: z.enum(['小班', '選修']), ...courseFields })
  .refine(endsInDay, END_MSG)
  .superRefine((v, ctx) => {
    if (v.status === '草稿') return
    const miss = draftMissing(v)
    if (miss.length)
      ctx.addIssue({ code: 'custom', path: ['status'], message: `還沒排${miss.join('、')}，可以先存成草稿` })
  })
  .refine((v) => v.type === '選修' || v.level !== '—', { message: '請選擇級數', path: ['level'] })

/** 一次建立同時段的平行班（最多 4 班） */
export const courseBatchCreateSchema = z.object({ courses: z.array(courseCreateSchema).min(1).max(MAX_PARALLEL) })

/** 編輯同時段的一組班：有 id 的更新，沒有的新增，這一組少掉的刪除 */
export const courseGroupSaveSchema = z.object({
  ids: z.array(id(8)).min(1).max(MAX_PARALLEL),
  courses: z
    .array(z.intersection(z.object({ id: id(8).optional() }), courseCreateSchema))
    .min(1)
    .max(MAX_PARALLEL),
})

export const coursePatchSchema = z
  .object({
    ...courseFields,
    /** 寫進日誌的動作名稱，例如「移動」「調整時間」 */
    reason: text(32),
  })
  .partial()
  .refine(endsInDay, END_MSG)

export const courseIdsSchema = z.object({ ids: z.array(id(8)).min(1).max(200) })
export const courseBatchSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('publish'), ids: z.array(id(8)).min(1).max(200) }),
  z.object({ action: z.literal('notify'), ids: z.array(id(8)).min(1).max(200), msg: text(300).optional() }),
  z.object({ action: z.literal('room'), ids: z.array(id(8)).min(1).max(200), room: id(16) }),
])
/** 學生換班：從 from 換到 to；at 用在復原（放回原本的順位） */
export const transferSchema = z
  .object({ student: id(12), from: id(8), to: id(8), at: z.number().int().min(0).max(60).optional() })
  .refine((v) => v.from !== v.to, { message: '請選擇不同的班級', path: ['to'] })

/** 第一到第五志願不能重複，而且只能從課程名稱清單選（清單在資料庫，由 API 檢查）；其他志願可以自己填 */
const wishList = z
  .array(name(32))
  .max(MAX_WISHES)
  .refine((l) => new Set(l).size === l.length, '志願不能重複')
const otherList = z.array(text(20).min(1)).max(MAX_OTHER_WISHES, `其他志願最多 ${MAX_OTHER_WISHES} 筆`)
const levelList = z
  .array(z.enum(LEVELS))
  .max(LEVELS.length)
  .transform((l) => LEVELS.filter((x) => l.includes(x)))
const teacherFields = z.object({
  name: name(16),
  title: text(16).min(1),
  type: z.enum(['專任', '兼任']),
  base: z.number().int().min(1, '基本授課時數請填大於 0 的數字').max(40),
  max: z.number().int().min(1).max(60),
  online: z.boolean(),
  lv: levelList,
  wishes: wishList.nullable(),
  others: otherList,
  active: z.boolean(),
})
type WishFields = { wishes?: string[] | null; others?: string[]; base?: number; max?: number }
const teacherRules = (v: WishFields, ctx: z.RefinementCtx) => {
  const e = wishError(v.wishes ?? [], v.others ?? [])
  if (e) ctx.addIssue({ code: 'custom', path: ['others'], message: e })
  if (v.max !== undefined && v.base !== undefined && v.max < v.base)
    ctx.addIssue({ code: 'custom', path: ['max'], message: '總時數上限不能小於基本授課時數' })
}
export const teacherSchema = teacherFields.superRefine(teacherRules)
export const teacherPatchSchema = teacherFields.partial().superRefine(teacherRules)
/** 志願序批次編輯：一次存好幾位老師 */
export const wishBatchSchema = z.object({
  rows: z
    .array(
      z
        .object({ id: id(8), wishes: wishList.nullable(), others: otherList })
        .superRefine((v, ctx) => teacherRules(v, ctx)),
    )
    .min(1)
    .max(100),
})
/** 老師自己送出志願：至少填一個志願，並勾選可授課級數 */
export const wishSchema = z.object({ wishes: wishList, others: otherList, lv: levelList }).superRefine((v, ctx) => {
  const message = wishError(v.wishes, v.others, v.lv, true)
  if (message) ctx.addIssue({ code: 'custom', path: [message.includes('級數') ? 'lv' : 'wishes'], message })
})
/** 設定志願收集期間；截止、重新開放只改 open */
export const wishCollectSchema = z
  .object({ start: ymd, end: ymd, open: z.boolean() })
  .refine((v) => v.end >= v.start, { message: '截止日期不能早於開始日期', path: ['end'] })

const slotPrefs = z
  .array(z.enum(SLOT_KEYS))
  .max(SLOT_KEYS.length)
  .refine((l) => new Set(l).size === l.length, '時段志願不能重複')
const noteSchema = z.tuple([text(8).min(1), text(200).min(1)])
export const studentSchema = z.object({
  zh: name(16),
  en: name(32),
  nat: text(16).min(1),
  type: z.enum(['new', 'cont', 'ret']),
  special: text(16),
  /** 編號時段 1–4 */
  code: z.enum(SLOT_KEYS),
  forced: z.object({ slot: text(32).min(1), why: text(100) }).nullable(),
  notes: z.array(noteSchema).max(20),
  active: z.boolean(),
  renew: z.enum(['確定續讀', '未回覆', '不續讀', '—']),
  /** 下一季的時段志願序 */
  prefs: slotPrefs,
})
export const studentCreateSchema = studentSchema
  .pick({ zh: true, en: true, nat: true, special: true, code: true })
  .extend({
    level: level.default('—'),
    type: z.enum(['new', 'cont', 'ret']).default('new'),
  })
export const studentPatchSchema = studentSchema.partial()
/** 判定級數：level 為 "sug" 時各自套用系統建議；和建議不同要填原因 */
export const judgeSchema = z.object({
  ids: z.array(id(12)).min(1).max(300),
  level: z.union([z.enum(LEVELS), z.literal('sug')]),
  why: text(100).default(''),
})
/** 同步判定結果；不帶 ids 就是這一季全部「判定完成」的學生 */
export const syncSchema = z.object({ ids: z.array(id(12)).min(1).max(300).optional() })
/** 復原判定：把學生改回判定前的內容 */
export const judgeUndoSchema = z.object({
  rows: z
    .array(
      z.object({
        id: id(12),
        level,
        judge: z.enum(['尚未判定', '待判定', '判定完成', '已同步']),
        judgeBy: text(16),
        judgeAt: text(16).nullable(),
        judgeWhy: text(100),
      }),
    )
    .min(1)
    .max(300),
})

export const roomSchema = z.object({
  id: id(16),
  name: name(24),
  cap: z.number().int().min(1).max(200),
  bld: text(48),
  eq: z.array(z.enum(EQUIPMENT)).max(EQUIPMENT.length),
  open: text(48),
  st: z.enum(['正常', '維護中', '停用']),
})
export const roomPatchSchema = roomSchema.omit({ id: true }).partial()

/* ---------- 課程名稱 ---------- */
const subjectName = z.string().trim().min(1, '請輸入課程名稱').max(20, '課程名稱最多 20 個字')
export const subjectSchema = z.object({ name: subjectName, en: text(40), kind: z.enum(SUBJECT_KIND_KEYS) })
export const subjectPatchSchema = z.object({ name: subjectName, en: text(40), active: z.boolean() }).partial()
/** 調整順序：同一類的編號，由上到下 */
export const subjectOrderSchema = z.object({ ids: z.array(id(8)).min(1).max(200) })

/* ---------- Excel 批次匯入 ---------- */
// 電子郵件、電話、護照／居留證號碼在前端就略過；這裡也沒有這些欄位，送來會被捨棄
const importRows = <T extends z.ZodType>(row: T) => z.object({ rows: z.array(row).min(1, '沒有可匯入的資料').max(500) })
export const importSchemas = {
  students: importRows(
    studentCreateSchema.extend({
      id: z
        .string()
        .regex(/^S\d{7}$/, '學號格式不正確')
        .optional(),
    }),
  ),
  teachers: importRows(
    z.object({
      id: z.string().regex(/^T\d{3}$/, '教師編號格式不正確'),
      name: name(16),
      type: z.enum(['專任', '兼任']),
      base: z.number().int().min(1).max(40),
      lv: levelList,
    }),
  ),
  rooms: importRows(z.object({ id: id(16), name: name(24), cap: z.number().int().min(1).max(200), bld: text(48) })),
  scores: importRows(
    z.object({
      id: id(12),
      listen: z.number().int().min(0).max(1200),
      read: z.number().int().min(0).max(1200),
      total: z.number().int().min(0).max(1200),
    }),
  ),
  // 續讀調查結果：用學號對到這一季的學生，更新續讀意願和下一季的時段志願序
  renew: importRows(z.object({ id: id(12), renew: z.enum(['確定續讀', '未回覆', '不續讀']), prefs: slotPrefs })),
  // 學生時段意願：用學號對到這一季的學生，更新想上的時段
  slots: importRows(z.object({ id: id(12), code: z.enum(SLOT_KEYS) })),
  // 開課總表：每一列都有課程名稱；plan 有值的列同時建立課程（草稿），沒有就只加進課程名稱清單
  courses: importRows(
    z.object({
      name: subjectName,
      type: z.enum(['小班', '選修']),
      plan: z
        .object({
          level: courseLevel,
          days,
          start: courseFields.start,
          dur: courseFields.dur,
          teacher: id(8).nullable(),
          room: courseFields.room,
          cap: courseFields.cap,
        })
        .refine(endsInDay, END_MSG)
        .nullable(),
    }),
  ),
}
export type ImportKind = keyof typeof importSchemas

const roles = z
  .array(z.enum(STAFF_ROLES))
  .min(1, '請至少勾選一種身分')
  .transform((l) => STAFF_ROLES.filter((r) => l.includes(r)))
export const accountCreateSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, '帳號至少 3 個字')
    .max(32)
    .regex(/^[a-z0-9._-]+$/, '帳號只能使用小寫英文、數字與 . _ -'),
  name: name(16),
  roles,
  teacherId: id(8).nullable(),
})
export const accountPatchSchema = z
  .object({ status: z.enum(['啟用', '停用']), name: name(16), roles, teacherId: id(8).nullable() })
  .partial()

export const settingsPatchSchema = z
  .object({
    sort: z.enum(Object.keys(STUDENT_SORTS) as [keyof typeof STUDENT_SORTS]),
    sortCustomCont: z.boolean(),
    idleMinutes: z.number().int().min(5).max(60),
    autoAssign: z.boolean(),
    regradeGap: z.boolean(),
    planSize: z.union([z.literal(6), z.literal(8), z.literal(10), z.literal(13)]),
    /** 時段意願與開班的決定：{ "季別|級數|時段": 決定 }；空字串 = 清除 */
    openDecisions: z.record(z.string().max(40), z.string().regex(/^([1-4]|x|m[1-4]|)$/, '開班決定不正確')),
    /** 要開的課程名稱，和 openDecisions 用同一個鍵 */
    openSubjects: z.record(z.string().max(40), subjectName),
  })
  .partial()

/* ---------- 季別行事曆 ---------- */
const termDates = { start: ymd, end: ymd, weeks: z.number().int().min(1, '週數要大於 0').max(20) }
const checkDates = (v: { start: string; end: string; weeks: number }, ctx: z.RefinementCtx) => {
  const message = datesError(v)
  if (message) ctx.addIssue({ code: 'custom', path: ['end'], message })
}
/** 新增年度：勾選的季別與日期（重疊、順序由共用規則檢查） */
export const yearSchema = z.object({
  year: z.number().int().min(2020).max(2099),
  terms: z
    .array(z.object({ id: termId, ...termDates }).superRefine(checkDates))
    .min(1, '請至少勾選一個季別')
    .max(6),
})
/** 遊學團的一個梯次；groups 的 old 是改名前的團名，新的團沒有 */
export const tourSchema = z
  .object({
    name: z.string().trim().min(1, '請輸入梯次名稱').max(24, '梯次名稱最多 24 個字'),
    en: text(60),
    ...termDates,
    groups: z
      .array(
        z.object({
          name: z.string().trim().min(1, '團別名稱不能空白').max(16, '團別名稱最多 16 個字'),
          en: text(60),
          old: text(16).optional(),
        }),
      )
      .min(1, '請至少輸入一個團別')
      .max(20)
      .refine((l) => new Set(l.map((g) => g.name)).size === l.length, '團別名稱重複，請修改'),
  })
  .superRefine(checkDates)
export const termPatchSchema = z.object(termDates).superRefine(checkDates)
/** 示範環境的模擬日期；null = 回到實際日期 */
export const clockSchema = z.object({ date: ymd.nullable() })

/** 停課日：只停一天時，結束日和開始日相同 */
export const holidaySchema = z
  .object({
    start: z.iso.date('請填開始日期'),
    end: z.iso.date('請填結束日期'),
    name: z.string().trim().min(1, '請輸入停課原因').max(20, '停課原因最多 20 個字'),
    en: text(60),
    /** 通知當天有課的老師 */
    notify: z.boolean(),
  })
  .refine((v) => v.end >= v.start, { message: '結束日期不能早於開始日期', path: ['end'] })
  .refine((v) => v.end < v.start || daysBetween(v.start, v.end) < 60, { message: '一次最多設定 60 天', path: ['end'] })

/** 教室借用 */
export const loanSchema = z
  .object({
    room: id(16),
    start: z.iso.date('請填開始日期'),
    end: z.iso.date('請填結束日期'),
    from: z.number().int().min(8).max(17),
    to: z.number().int().min(9).max(18),
    who: z.string().trim().min(1, '請輸入借用單位').max(20, '借用單位最多 20 個字'),
    why: z.string().trim().min(1, '請輸入事由').max(30, '事由最多 30 個字'),
  })
  .refine((v) => v.end >= v.start, { message: '結束日期不能早於開始日期', path: ['end'] })
  .refine((v) => v.end < v.start || daysBetween(v.start, v.end) < 60, { message: '一次最多借 60 天', path: ['end'] })
  .refine((v) => v.to > v.from, { message: '結束時間要晚於開始時間', path: ['to'] })

export const ignoreSchema = z.object({
  items: z
    .array(z.object({ key: z.string().min(1).max(191), label: text(200).min(1) }))
    .min(1)
    .max(300),
})
/** 恢復提醒；不帶 keys 就是全部恢復 */
export const restoreSchema = z.object({ keys: z.array(z.string().max(191)).max(300).optional() })

export const nextTermPublishSchema = z.object({
  /** 來源季別、目標季別 */
  from: termId,
  to: termId,
  scope: z.enum(['structure', 'teacher', 'students']),
  /** 第 3 步手動調整的教師／教室：{ 來源課程 id: {teacher, room} } */
  overrides: z.record(z.string().max(8), z.object({ teacher: id(8).optional(), room: id(16).optional() })).default({}),
  /** 第 2 步手動調整的學生分配：{ 學號: 下一季班別代碼 } */
  studentTo: z.record(z.string().max(12), z.string().max(8)).default({}),
  /** 第 2 步已按「確認分配」的學生 */
  confirmed: z.array(id(12)).max(500).default([]),
})

export type CourseCreate = z.infer<typeof courseCreateSchema>
export type CoursePatch = z.infer<typeof coursePatchSchema>
export type WishRow = z.infer<typeof wishBatchSchema>['rows'][number]
export type TeacherPatch = z.infer<typeof teacherPatchSchema>
export type StudentCreate = z.infer<typeof studentCreateSchema>
export type ImportRow<K extends ImportKind> = z.input<(typeof importSchemas)[K]>['rows'][number]
export type StudentPatch = z.infer<typeof studentPatchSchema>
export type JudgeInput = z.input<typeof judgeSchema>
export type JudgeUndoRow = z.infer<typeof judgeUndoSchema>['rows'][number]
export type IgnoreItem = z.infer<typeof ignoreSchema>['items'][number]
export type SubjectInput = z.infer<typeof subjectSchema>
export type SubjectPatch = z.infer<typeof subjectPatchSchema>
export type RoomInput = z.infer<typeof roomSchema>
export type RoomPatch = z.infer<typeof roomPatchSchema>
export type TourInput = z.input<typeof tourSchema>
export type SettingsPatch = z.infer<typeof settingsPatchSchema>

// ── 學生端：調整時段申請 ──
export const studentRequestSchema = z.object({
  want: z.enum(SLOT_KEYS, { message: '請選擇想調整的時段' }),
  reason: z.string().trim().min(4, '請簡單說明原因（至少 4 個字）').max(200, '原因最多 200 字'),
})

export const requestDecideSchema = z.object({
  approve: z.boolean(),
  reply: text(200),
})

export const teacherRemindSchema = z.object({ ids: z.array(id(8)).min(1).max(100) })
