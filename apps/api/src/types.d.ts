import type { Role } from '@sched/shared'

declare global {
  namespace Express {
    interface Request {
      sandbox?: { id: string; lastSeenAt: Date }
      user?: {
        id: number
        username: string
        name: string
        roles: Role[]
        teacherId: string | null
        studentId?: string | null
        mustChangePassword: boolean
      }
    }
  }
}
export {}
