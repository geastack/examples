import { Cryptography } from '@geastack/core'
import {
  type AppEntry,
  type AppInfo,
  type AppRule,
  type NotificationItem,
  type RelayConfig,
  type Settings,
  copyRule,
  defaultRule,
  defaultSettings
} from '../shared/types'
import { hexOf } from '../shared/text'
import {
  compactHistory,
  flushLog,
  pendingLogSince,
  loadConfigText,
  loadHistory,
  logClear,
  logDelete,
  logItem,
  logLineCount,
  logRead,
  logRemovedOnPhone,
  saveConfig
} from './storage'
import { monoNow } from '../shared/time'

// Flash writes run inside the app tick; one that takes long enough to drop
// frames is worth seeing in the device log.
function reportSlow(what: string, start: number) {
  const took = Math.round(monoNow() - start)
  if (took >= 100) console.log('relay: ' + what + ' took ' + took + ' ms')
}

// The device's state: settings, app rules, the notification history and the
// dashboard sessions. Everything that changes notifications bumps `seq` (the
// dashboard's delta cursor) and `version` (what the screens re-read).

const CONFIG_VERSION = 1
const MAX_TOKENS = 8
const MAX_TOMBSTONES = 256
const CONFIG_SAVE_DELAY_MS = 4000
// Per-app counters and the id counter change with every notification; they
// ride along with the next real config save, or go out on their own this long
// after they changed.
const STATS_SAVE_DELAY_MS = 300000
// SPIFFS rewrites take seconds, so writes wait for the panel to be dark. A
// write that has waited this long goes out even with the screen on.
const MAX_WRITE_DEFER_MS = 60000

interface Tombstone {
  id: number
  seq: number
}

export class RelayModel {
  settings: Settings = defaultSettings()
  apps: AppEntry[] = []
  pin = ''
  nextId = 1
  wifiSsid = ''
  wifiPassword = ''

  // Oldest first; the API and the screens present newest first.
  history: NotificationItem[] = []
  // The seq at which history[i] last changed (parallel to `history`).
  changed: number[] = []
  tombstones: Tombstone[] = []
  // The oldest seq the tombstones still cover; a `since` before it cannot be
  // answered as a delta.
  tombstoneFloor = 0

  seq = 1
  version = 1
  tokens: string[] = []

  configDirty = 0
  configDirtyAt = 0
  statsDirty = 0
  statsDirtyAt = 0

  // ---- load / save ---------------------------------------------------------

  load() {
    // Each boot starts its seq at a random base and treats everything before
    // it as unanswerable, so a dashboard cursor from a previous boot always
    // gets `reset` instead of a wrong delta.
    const base = Cryptography.randomBytes(3)
    const b0: number = base[0]
    const b1: number = base[1]
    const b2: number = base[2]
    this.seq = (b0 * 65536 + b1 * 256 + b2) * 1024 + 1
    this.tombstoneFloor = this.seq
    const text = loadConfigText()
    let fresh = true
    if (text.length > 0) {
      try {
        const config = JSON.parse(text) as RelayConfig
        if (config.version == CONFIG_VERSION) {
          this.settings = config.settings
          this.apps = config.apps
          this.pin = config.pin
          this.nextId = config.nextId > 0 ? config.nextId : 1
          this.wifiSsid = config.wifiSsid
          this.wifiPassword = config.wifiPassword
          fresh = false
        }
      } catch {
        fresh = true
      }
    }
    if (this.pin.length != 6) {
      this.pin = newPin()
      fresh = true
    }

    this.history = loadHistory()
    this.changed = []
    for (let i = 0; i < this.history.length; i++) {
      this.changed.push(this.seq)
      if (this.history[i].id >= this.nextId) this.nextId = this.history[i].id + 1
    }
    this.trimHistory()
    if (logLineCount() > this.history.length + 64) compactHistory(this.history)
    if (fresh) this.saveConfigNow()
  }

  toConfig(): RelayConfig {
    return {
      version: CONFIG_VERSION,
      settings: this.settings,
      apps: this.apps,
      pin: this.pin,
      nextId: this.nextId,
      wifiSsid: this.wifiSsid,
      wifiPassword: this.wifiPassword
    }
  }

  saveConfigNow() {
    this.configDirty = 0
    this.statsDirty = 0
    saveConfig(this.toConfig())
  }

  markConfigDirty(nowMs: number) {
    if (!this.configDirty) this.configDirtyAt = nowMs
    this.configDirty = 1
  }

  markStatsDirty(nowMs: number) {
    if (!this.statsDirty) this.statsDirtyAt = nowMs
    this.statsDirty = 1
  }

  // Called from the app tick: config writes are coalesced, and every flash
  // write waits until `idle` (panel dark, nothing about to wake it) unless it
  // has already waited MAX_WRITE_DEFER_MS.
  flush(nowMs: number, idle: boolean) {
    const configDue = this.configDirty && nowMs - this.configDirtyAt >= CONFIG_SAVE_DELAY_MS
    const statsDue = this.statsDirty && nowMs - this.statsDirtyAt >= STATS_SAVE_DELAY_MS
    const logSince = pendingLogSince()
    if (!configDue && !statsDue && logSince == 0) return
    if (!idle) {
      let oldest = nowMs
      if (configDue && this.configDirtyAt < oldest) oldest = this.configDirtyAt
      if (statsDue && this.statsDirtyAt < oldest) oldest = this.statsDirtyAt
      if (logSince != 0 && logSince < oldest) oldest = logSince
      if (nowMs - oldest < MAX_WRITE_DEFER_MS) return
    }
    if (configDue || statsDue) {
      const start = monoNow()
      this.saveConfigNow()
      // Rare (a settings change, or the counters every few minutes): always log.
      console.log('relay: config saved in ' + Math.round(monoNow() - start) + ' ms')
    }
    const start = monoNow()
    if (logLineCount() > this.history.length * 2 + 64) {
      compactHistory(this.history)
      reportSlow('history compaction', start)
    } else if (logSince != 0) {
      flushLog()
      reportSlow('history append', start)
    }
  }

  // ---- change tracking -----------------------------------------------------

  touchAt(index: number) {
    this.seq++
    this.version++
    this.changed[index] = this.seq
  }

  bury(id: number) {
    this.seq++
    this.version++
    this.tombstones.push({ id, seq: this.seq })
    if (this.tombstones.length > MAX_TOMBSTONES) {
      this.tombstoneFloor = this.tombstones[0].seq
      this.tombstones.splice(0, 1)
    }
  }

  // ---- history -------------------------------------------------------------

  indexOfId(id: number): number {
    for (let i = this.history.length - 1; i >= 0; i--) {
      if (this.history[i].id == id) return i
    }
    return -1
  }

  // Newest live (not removed-on-phone) item with this phone-side uid.
  indexOfUid(source: string, uid: number): number {
    for (let i = this.history.length - 1; i >= 0; i--) {
      const item = this.history[i]
      if (item.uid == uid && item.source == source && !item.removedOnPhone) return i
    }
    return -1
  }

  // A notification the phone replays after a reconnect (pre-existing flag):
  // the same content already in history, whatever uid it had then.
  indexOfSame(appId: string, title: string, message: string, time: number): number {
    for (let i = this.history.length - 1; i >= 0; i--) {
      const item = this.history[i]
      if (item.appId == appId && item.time == time && item.title == title && item.message == message) return i
    }
    return -1
  }

  add(item: NotificationItem) {
    item.id = this.nextId
    this.nextId++
    this.history.push(item)
    this.changed.push(0)
    this.touchAt(this.history.length - 1)
    logItem(item)
    this.trimHistory()
    this.markStatsDirty(monoNow())
  }

  replaceAt(index: number, item: NotificationItem) {
    this.history[index] = item
    this.touchAt(index)
    logItem(item)
  }

  trimHistory() {
    const limit = this.settings.historyLimit
    while (this.history.length > limit) {
      const id = this.history[0].id
      this.history.splice(0, 1)
      this.changed.splice(0, 1)
      this.bury(id)
      logDelete(id)
    }
  }

  markRead(id: number): boolean {
    const at = this.indexOfId(id)
    if (at < 0) return false
    if (!this.history[at].read) {
      this.history[at].read = true
      this.touchAt(at)
      logRead(id)
    }
    return true
  }

  markAllRead() {
    for (let i = 0; i < this.history.length; i++) {
      if (!this.history[i].read) {
        this.history[i].read = true
        this.touchAt(i)
        logRead(this.history[i].id)
      }
    }
  }

  markRemovedOnPhone(index: number) {
    const item = this.history[index]
    if (item.removedOnPhone) return
    item.removedOnPhone = true
    this.touchAt(index)
    logRemovedOnPhone(item.id)
  }

  remove(id: number): boolean {
    const at = this.indexOfId(id)
    if (at < 0) return false
    this.history.splice(at, 1)
    this.changed.splice(at, 1)
    this.bury(id)
    logDelete(id)
    return true
  }

  clear() {
    for (let i = 0; i < this.history.length; i++) this.bury(this.history[i].id)
    this.history = []
    this.changed = []
    logClear()
    compactHistory(this.history)
  }

  unreadCount(): number {
    let count = 0
    for (let i = 0; i < this.history.length; i++) {
      const item = this.history[i]
      if (!item.read && !item.removedOnPhone) count++
    }
    return count
  }

  // ---- apps and rules ------------------------------------------------------

  appIndex(appId: string): number {
    for (let i = 0; i < this.apps.length; i++) {
      if (this.apps[i].appId == appId) return i
    }
    return -1
  }

  // Counts a notification for its app (creating the entry) and returns the
  // rule that applies to it.
  noteApp(appId: string, appName: string, receivedAt: number): AppRule {
    let at = this.appIndex(appId)
    if (at < 0) {
      this.apps.push({ appId, appName, count: 0, lastTime: 0, hasRule: false, rule: defaultRule() })
      at = this.apps.length - 1
    }
    const entry = this.apps[at]
    entry.count++
    entry.lastTime = receivedAt
    if (appName.length > 0) entry.appName = appName
    this.markStatsDirty(monoNow())
    return entry.hasRule ? entry.rule : this.settings.defaultRule
  }

  ruleFor(appId: string): AppRule {
    const at = this.appIndex(appId)
    if (at >= 0 && this.apps[at].hasRule) return this.apps[at].rule
    return this.settings.defaultRule
  }

  setRule(appId: string, rule: AppRule, nowMs: number): AppInfo {
    let at = this.appIndex(appId)
    if (at < 0) {
      this.apps.push({ appId, appName: appId, count: 0, lastTime: 0, hasRule: true, rule: copyRule(rule) })
      at = this.apps.length - 1
    } else {
      this.apps[at].hasRule = true
      this.apps[at].rule = copyRule(rule)
    }
    this.markConfigDirty(nowMs)
    return this.appInfoAt(at)
  }

  appInfoAt(index: number): AppInfo {
    const entry = this.apps[index]
    return {
      appId: entry.appId,
      appName: entry.appName,
      count: entry.count,
      lastTime: entry.lastTime,
      rule: entry.hasRule ? copyRule(entry.rule) : copyRule(this.settings.defaultRule)
    }
  }

  // Most recent first.
  appInfos(): AppInfo[] {
    const order: number[] = []
    for (let i = 0; i < this.apps.length; i++) order.push(i)
    for (let i = 1; i < order.length; i++) {
      const v = order[i]
      let j = i - 1
      while (j >= 0 && this.apps[order[j]].lastTime < this.apps[v].lastTime) {
        order[j + 1] = order[j]
        j--
      }
      order[j + 1] = v
    }
    const out: AppInfo[] = []
    for (let i = 0; i < order.length; i++) out.push(this.appInfoAt(order[i]))
    return out
  }

  // ---- sessions ------------------------------------------------------------

  issueToken(): string {
    const token = hexOf(Cryptography.randomBytes(16))
    this.tokens.push(token)
    if (this.tokens.length > MAX_TOKENS) this.tokens.splice(0, 1)
    return token
  }

  tokenValid(token: string): boolean {
    if (token.length == 0) return false
    for (let i = 0; i < this.tokens.length; i++) {
      if (this.tokens[i] == token) return true
    }
    return false
  }

  revokeToken(token: string) {
    for (let i = 0; i < this.tokens.length; i++) {
      if (this.tokens[i] == token) {
        this.tokens.splice(i, 1)
        return
      }
    }
  }

  rotatePin(nowMs: number) {
    this.pin = newPin()
    this.tokens = []
    this.version++
    this.markConfigDirty(nowMs)
  }
}

function newPin(): string {
  const bytes = Cryptography.randomBytes(6)
  let pin = ''
  for (let i = 0; i < 6; i++) {
    const b: number = bytes[i]
    pin += String.fromCharCode(48 + (b % 10))
  }
  return pin
}

export const relay = new RelayModel()
