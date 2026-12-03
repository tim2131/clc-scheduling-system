// 呼叫後端 API：一律帶 cookie，寫入請求附上 CSRF token，錯誤統一轉成 ApiError
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: Record<string, string>,
  ) {
    super(message)
  }
}

let csrf = ''
export const setCsrf = (t: string) => {
  csrf = t
}
const readCsrfCookie = () => document.cookie.match(/(?:^|;\s*)csrf=([^;]+)/)?.[1] ?? ''

type Listener = (e: ApiError) => void
const listeners = new Set<Listener>()
/** 401／過期等全域錯誤的監聽（登入狀態會跟著更新） */
export const onApiError = (fn: Listener) => {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' }
  if (body !== undefined) headers['content-type'] = 'application/json'
  if (method !== 'GET') headers['x-csrf-token'] = csrf || readCsrfCookie()
  let res: Response
  try {
    res = await fetch('/api' + url, {
      method,
      headers,
      credentials: 'same-origin',
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'NETWORK', '無法連線到伺服器，請檢查網路後再試')
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null)
  if (!res.ok) {
    const e = new ApiError(
      res.status,
      data?.error?.code ?? 'ERROR',
      data?.error?.message ?? '系統發生錯誤',
      data?.error?.details,
    )
    listeners.forEach((l) => l(e))
    throw e
  }
  return data as T
}

export const api = {
  get: <T>(url: string) => request<T>('GET', url),
  post: <T>(url: string, body: unknown = {}) => request<T>('POST', url, body),
  patch: <T>(url: string, body: unknown) => request<T>('PATCH', url, body),
  put: <T>(url: string, body: unknown) => request<T>('PUT', url, body),
  del: <T>(url: string, body: unknown) => request<T>('DELETE', url, body),
}
