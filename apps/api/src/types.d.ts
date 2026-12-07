import type { Role } from '@sched/shared'

declare global {
  namespace Express {
    interface Request {
      sandbox?: { id: string; lastSeenAt: Date }
      user?: {
        id: number
        username: string
        name: string
        role: Role
        teacherId: string | null
        studentId?: string | null
        mustChangePassword: boolean
      }
    }
  }
}
export {}
