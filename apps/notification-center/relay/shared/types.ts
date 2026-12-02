// Relay's data model. The JSON shapes match examples/apps/notification-center/relay/API.md field
// for field: the HTTP layer serializes these records as they are.

export interface NotificationItem {
  id: number
  uid: number
  source: string // 'ios' | 'android' | 'test'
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
  mode: string // 'show' | 'silent' | 'mute'
  priority: boolean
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
  wifiMode: string // 'always' | 'onDemand'
  wifiTimeoutMin: number
  historyLimit: number
  defaultRule: AppRule
}

// One known app: its rule (absent = default rule) and the counters the
// dashboard's app list shows. Persisted with the config.
export interface AppEntry {
  appId: string
  appName: string
  count: number
  lastTime: number
  hasRule: boolean
  rule: AppRule
}

export interface AppInfo {
  appId: string
  appName: string
  count: number
  lastTime: number
  rule: AppRule
}

// Everything except history, persisted as one JSON document.
export interface RelayConfig {
  version: number
  settings: Settings
  apps: AppEntry[]
  pin: string
  nextId: number
  wifiSsid: string
  wifiPassword: string
}

export const RULE_SHOW = 'show'
export const RULE_SILENT = 'silent'
export const RULE_MUTE = 'mute'

export const WIFI_ALWAYS = 'always'
export const WIFI_ON_DEMAND = 'onDemand'

export const SOURCE_IOS = 'ios'
export const SOURCE_ANDROID = 'android'
export const SOURCE_TEST = 'test'

// ANCS EventFlags bits.
export const FLAG_SILENT = 1
export const FLAG_IMPORTANT = 2
export const FLAG_PRE_EXISTING = 4
export const FLAG_POSITIVE = 8
export const FLAG_NEGATIVE = 16

export const FIRMWARE_VERSION = '1.0.0'

export function defaultRule(): AppRule {
  return { mode: RULE_SHOW, priority: false }
}

export function defaultSettings(): Settings {
  return {
    deviceName: 'Relay',
    screenTimeoutSec: 10,
    brightness: 80,
    chime: true,
    vibrate: true,
    quietHours: { enabled: false, start: '22:00', end: '07:00' },
    wifiMode: WIFI_ON_DEMAND,
    wifiTimeoutMin: 10,
    historyLimit: 200,
    defaultRule: defaultRule()
  }
}

export function copyRule(rule: AppRule): AppRule {
  return { mode: rule.mode, priority: rule.priority }
}

export function copySettings(s: Settings): Settings {
  return {
    deviceName: s.deviceName,
    screenTimeoutSec: s.screenTimeoutSec,
    brightness: s.brightness,
    chime: s.chime,
    vibrate: s.vibrate,
    quietHours: { enabled: s.quietHours.enabled, start: s.quietHours.start, end: s.quietHours.end },
    wifiMode: s.wifiMode,
    wifiTimeoutMin: s.wifiTimeoutMin,
    historyLimit: s.historyLimit,
    defaultRule: copyRule(s.defaultRule)
  }
}
