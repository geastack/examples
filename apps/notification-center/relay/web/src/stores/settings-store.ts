import { Store } from '@geajs/core'
import { api } from '../api'
import type { Settings } from '../types'
import app from './app-store'

const DEFAULTS: Settings = {
  deviceName: 'Relay',
  screenTimeoutSec: 10,
  brightness: 70,
  chime: true,
  vibrate: true,
  quietHours: { enabled: false, start: '22:00', end: '07:00' },
  wifiMode: 'always',
  wifiTimeoutMin: 10,
  historyLimit: 200,
  defaultRule: { mode: 'show', priority: false }
}

class SettingsStore extends Store {
  value: Settings = DEFAULTS
  loaded = false
  saving = false

  private pending: Partial<Settings> = {}
  private timer = 0

  async load(): Promise<void> {
    try {
      this.value = await api.settings()
      this.loaded = true
    } catch (error) {
      app.fail(error)
    }
  }

  // Applies a change locally at once and sends it after a short pause, so a
  // dragged slider becomes one request.
  change(patch: Partial<Settings>, delay = 450): void {
    Object.assign(this.value, patch)
    Object.assign(this.pending, patch)
    window.clearTimeout(this.timer)
    this.timer = window.setTimeout(() => void this.flush(), delay)
  }

  // One save in flight at a time; changes made meanwhile go in the next one,
  // and the server's (clamped) reply is applied only when nothing is pending.
  async flush(): Promise<void> {
    if (this.saving || Object.keys(this.pending).length === 0) return
    const patch = this.pending
    this.pending = {}
    this.saving = true
    try {
      const saved = await api.saveSettings(patch)
      if (Object.keys(this.pending).length === 0) this.value = saved
      if (patch.deviceName) app.deviceName = saved.deviceName
      app.notify('Saved')
    } catch (error) {
      app.fail(error)
      void this.load()
    } finally {
      this.saving = false
    }
    if (Object.keys(this.pending).length > 0) void this.flush()
  }
}

export default new SettingsStore()
