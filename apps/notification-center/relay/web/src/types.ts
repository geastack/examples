// Mirrors examples/apps/notification-center/relay/API.md (v1). Keep in sync with that file.

export type RuleMode = 'show' | 'silent' | 'mute'

export interface NotificationItem {
  id: number
  uid: number
  source: 'ios' | 'android' | 'test'
  appId: string
  appName: string
  title: string
  subtitle: string
  message: string
  time: number
  receivedAt: number
  category: number
  flags: number
  positiveLabel: string
  negativeLabel: string
  read: boolean
  removedOnPhone: boolean
}

export interface AppRule {
  mode: RuleMode
  priority: boolean
}

export interface AppInfo {
  appId: string
  appName: string
  count: number
  lastTime: number
  rule: AppRule
}

export interface QuietHours {
  enabled: boolean
  start: string
  end: string
}

export interface Settings {
  deviceName: string
  screenTimeoutSec: number
  brightness: number
  chime: boolean
  vibrate: boolean
  quietHours: QuietHours
  wifiMode: 'always' | 'onDemand'
  wifiTimeoutMin: number
  historyLimit: number
  defaultRule: AppRule
}

export interface Status {
  deviceName: string
  firmware: string
  battery: number
  charging: boolean
  uptimeMs: number
  wifi: { ssid: string; ip: string; rssi: number; mode: 'sta' | 'ap' }
  phone: { state: string; platform: 'ios' | 'android' | ''; peerName: string }
  unread: number
  total: number
  seq: number
}

export interface NotificationPage {
  seq: number
  items: NotificationItem[]
  deleted?: number[]
}

export interface PhoneInfo {
  state: string
  platform: 'ios' | 'android' | ''
  peerName: string
  passkey: string | number
}

export interface WifiNetwork {
  ssid: string
  rssi: number
  secured: boolean
}

export interface WifiScan {
  scanning: boolean
  networks: WifiNetwork[]
}

export interface SetupInfo {
  setupMode: boolean
  deviceName: string
  token?: string
}
