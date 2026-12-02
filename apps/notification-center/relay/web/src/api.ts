import type {
  AppInfo,
  AppRule,
  NotificationItem,
  NotificationPage,
  PhoneInfo,
  SetupInfo,
  Settings,
  Status,
  WifiScan
} from './types'

const TOKEN_KEY = 'relay.token'

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

let token = ''
try {
  token = localStorage.getItem(TOKEN_KEY) ?? ''
} catch {
  token = ''
}

let onUnauthorized: () => void = () => {}

export function setUnauthorizedHandler(handler: () => void): void {
  onUnauthorized = handler
}

export function hasToken(): boolean {
  return token.length > 0
}

export function setToken(value: string): void {
  token = value
  try {
    if (value) localStorage.setItem(TOKEN_KEY, value)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    // Private mode: the token lives for this tab only.
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  let response: Response
  try {
    response = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store'
    })
  } catch {
    throw new ApiError(0, 'Relay is out of reach')
  }
  if (response.status === 401 && path !== '/api/login') {
    setToken('')
    onUnauthorized()
  }
  if (!response.ok) {
    let message = `Request failed (${response.status})`
    try {
      const data = (await response.json()) as { error?: unknown }
      if (typeof data.error === 'string' && data.error) message = data.error
    } catch {
      // Not JSON: keep the generic message.
    }
    throw new ApiError(response.status, message)
  }
  if (response.status === 204 || response.status === 202) return undefined as T
  const text = await response.text()
  return (text ? JSON.parse(text) : undefined) as T
}

export const api = {
  setup: () => call<SetupInfo>('GET', '/api/setup'),
  login: (pin: string) => call<{ token: string }>('POST', '/api/login', { pin }),
  logout: () => call<void>('POST', '/api/logout'),
  status: () => call<Status>('GET', '/api/status'),
  notifications: (since: number) =>
    call<NotificationPage>('GET', since > 0 ? `/api/notifications?since=${since}` : '/api/notifications?limit=200'),
  markRead: (id: number) => call<void>('POST', `/api/notifications/${id}/read`),
  markAllRead: () => call<void>('POST', '/api/notifications/read-all'),
  action: (id: number, positive: boolean) => call<void>('POST', `/api/notifications/${id}/action`, { positive }),
  remove: (id: number) => call<void>('DELETE', `/api/notifications/${id}`),
  clear: () => call<void>('DELETE', '/api/notifications'),
  apps: () => call<AppInfo[]>('GET', '/api/apps'),
  setRule: (appId: string, rule: AppRule) => call<AppInfo>('PUT', `/api/apps/${encodeURIComponent(appId)}`, rule),
  settings: () => call<Settings>('GET', '/api/settings'),
  saveSettings: (patch: Partial<Settings>) => call<Settings>('PUT', '/api/settings', patch),
  phone: () => call<PhoneInfo>('GET', '/api/phone'),
  forgetPhone: () => call<void>('POST', '/api/phone/forget'),
  scan: () => call<WifiScan>('GET', '/api/wifi/scan'),
  joinWifi: (ssid: string, password: string) => call<void>('POST', '/api/wifi', { ssid, password }),
  test: (title: string, message: string) => call<NotificationItem>('POST', '/api/test', { title, message }),
  rotatePin: () => call<void>('POST', '/api/pin/rotate')
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong'
}
