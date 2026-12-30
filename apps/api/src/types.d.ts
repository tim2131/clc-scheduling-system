import type { Role } from '@sched/shared'
import type { Sandbox } from './services/sandbox'

declare global {
  namespace Express {
    interface Request {
      sandbox?: Sandbox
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
