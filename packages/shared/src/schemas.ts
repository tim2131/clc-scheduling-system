// 輸入驗證：前端表單與後端 API 共用同一份規則
import { z } from 'zod'
import { EQUIPMENT, LEVELS, PASSWORD_RULE, SLOT_CODES, STUDENT_SORTS } from './constants'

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

export const unlockSchema = z.object({ password: z.string().min(1, '請輸入密碼').max(PASSWORD_RULE.maxLength) })

const timeFields = {
  day: z.number().int().min(1).max(7),
  start: z.number().int().min(8).max(17),
  dur: z.number().int().min(1).max(4),
}
const endsInDay = (v: { start?: number; dur?: number }) =>
  v.start === undefined || v.dur === undefined || v.start + v.dur <= 18

export const courseCreateSchema = z
  .object({
    term: text(64).min(1),
    type: z.enum(['必修', '小班', '選修']),
    name: name(32),
    level,
    ...timeFields,
    teacher: id(8),
    room: id(16),
    cap: z.number().int().min(1).max(60),
    students: z.array(id(12)).max(60),
    repeat: text(128),
    status: z.enum(['正常', '草稿']),
  })
  .refine(endsInDay, { message: '課程結束時間不可超過 18:00', path: ['dur'] })
  .refine((v) => v.type === '選修' || v.students.length > 0, {
    message: '一般與小班課程需排入學生',
    path: ['students'],
  })
  .refine((v) => v.type === '選修' || v.level !== '—', { message: '請選擇級數', path: ['level'] })

export const courseBatchCreateSchema = z.object({ courses: z.array(courseCreateSchema).min(1).max(50) })

export const coursePatchSchema = z
  .object({
    name: name(32),
    level,
    ...timeFields,
    teacher: id(8),
    room: id(16),
    cap: z.number().int().min(1).max(60),
    students: z.array(id(12)).max(60),
    repeat: text(128),
    status: z.enum(['正常', '草稿']),
    /** 寫進日誌的動作名稱，例如「移動」「調整時間」 */
    reason: text(32),
  })
  .partial()
  .refine(endsInDay, { message: '課程結束時間不可超過 18:00', path: ['dur'] })

export const courseIdsSchema = z.object({ ids: z.array(id(8)).min(1).max(200) })
export const courseBatchSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('publish'), ids: z.array(id(8)).min(1).max(200) }),
  z.object({ action: z.literal('notify'), ids: z.array(id(8)).min(1).max(200), msg: text(300).optional() }),
  z.object({ action: z.literal('room'), ids: z.array(id(8)).min(1).max(200), room: id(16) }),
])

const availKey = z.string().regex(/^[1-7]-(8|9|1[0-7])$/, '時段格式不正確')
export const teacherSchema = z.object({
  name: name(16),
  title: text(16).min(1),
  type: z.enum(['專任', '兼任']),
  base: z.number().int().min(1).max(40),
  lv: z.array(z.enum(LEVELS)).max(8),
  wishes: z.array(text(32).min(1)).max(3).nullable(),
  others: z.array(text(32).min(1)).max(10),
  avail: z.array(availKey).max(70),
  active: z.boolean(),
})
export const teacherPatchSchema = teacherSchema.partial()
export const wishSchema = teacherSchema.pick({ wishes: true, others: true, avail: true })

const noteSchema = z.tuple([text(8).min(1), text(200).min(1)])
export const studentSchema = z.object({
  zh: name(16),
  en: name(32),
  nat: text(16).min(1),
  level: level,
  type: z.enum(['new', 'cont', 'ret']),
  special: text(16),
  /** 偏好時段代碼，例如 111 */
  code: z.enum(Object.keys(SLOT_CODES) as [string, ...string[]]),
  forced: z.object({ slot: text(32).min(1), why: text(100) }).nullable(),
  notes: z.array(noteSchema).max(20),
  judge: text(8),
  sug: text(2),
  active: z.boolean(),
  renew: text(8),
})
export const studentCreateSchema = studentSchema
  .pick({ zh: true, en: true, nat: true, special: true, code: true })
  .extend({
    level: level.default('—'),
    type: z.enum(['new', 'cont', 'ret']).default('new'),
  })
export const studentPatchSchema = studentSchema.partial()
export const studentBatchLevelSchema = z.object({ ids: z.array(id(12)).min(1).max(300), level: z.enum(LEVELS) })
export const studentImportSchema = z.object({ rows: z.array(studentCreateSchema).min(1).max(500) })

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

export const accountCreateSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(32)
    .regex(/^[a-z0-9._-]+$/, '帳號只能使用小寫英文、數字與 . _ -'),
  name: name(16),
  role: z.enum(['admin', 'teacher']),
  teacherId: id(8).nullable(),
})
export const accountPatchSchema = z
  .object({ status: z.enum(['啟用', '停用']), role: z.enum(['admin', 'teacher']) })
  .partial()

export const settingsPatchSchema = z
  .object({
    sort: z.enum(Object.keys(STUDENT_SORTS) as [keyof typeof STUDENT_SORTS]),
    sortCustomCont: z.boolean(),
    idleMinutes: z.number().int().min(5).max(60),
    /** 新舊生時段比對頁的開班決定：{ 時段代碼: 決定 } */
    openDecisions: z.record(z.string().regex(/^\d{3}$/), text(24)),
  })
  .partial()

export const nextTermPublishSchema = z.object({
  scope: z.enum(['structure', 'teacher', 'students']),
  /** 第 3 步手動調整的教師／教室：{ 來源課程 id: {teacher, room} } */
  overrides: z.record(z.string().max(8), z.object({ teacher: id(8).optional(), room: id(16).optional() })).default({}),
  /** 第 2 步手動調整的學生分配：{ 學號: 下一季班別代碼 } */
  studentTo: z.record(z.string().max(12), z.string().max(8)).default({}),
})

export type CourseCreate = z.infer<typeof courseCreateSchema>
export type CoursePatch = z.infer<typeof coursePatchSchema>
export type TeacherPatch = z.infer<typeof teacherPatchSchema>
export type StudentCreate = z.infer<typeof studentCreateSchema>
export type StudentPatch = z.infer<typeof studentPatchSchema>
export type RoomInput = z.infer<typeof roomSchema>
export type RoomPatch = z.infer<typeof roomPatchSchema>
export type SettingsPatch = z.infer<typeof settingsPatchSchema>

// ── 學生端：調整時段申請 ──
export const studentRequestSchema = z.object({
  want: z.enum(Object.keys(SLOT_CODES) as [string, ...string[]], { message: '請選擇想調整的時段' }),
  reason: z.string().trim().min(4, '請簡單說明原因（至少 4 個字）').max(200, '原因最多 200 字'),
})

export const requestDecideSchema = z.object({
  approve: z.boolean(),
  reply: text(200),
})

export const teacherRemindSchema = z.object({ ids: z.array(id(8)).min(1).max(100) })
