import { Store } from '@geajs/core'
import { api, errorText, hasToken, setToken, setUnauthorizedHandler } from '../api'
import type { Status } from '../types'

export type Page = 'feed' | 'apps' | 'phone' | 'settings' | 'wifi'
export type Phase = 'boot' | 'login' | 'setup' | 'ready'

const PAGES: Page[] = ['feed', 'apps', 'phone', 'settings', 'wifi']

function pageFromHash(): Page {
  const name = location.hash.replace(/^#\/?/, '')
  return (PAGES as string[]).includes(name) ? (name as Page) : 'feed'
}

const EMPTY_STATUS: Status = {
  deviceName: 'Relay',
  firmware: '',
  battery: 0,
  charging: false,
  uptimeMs: 0,
  wifi: { ssid: '', ip: '', rssi: 0, mode: 'sta' },
  phone: { state: '', platform: '', peerName: '' },
  unread: 0,
  total: 0,
  seq: 0
}

class AppStore extends Store {
  phase: Phase = 'boot'
  page: Page = pageFromHash()
  deviceName = 'Relay'
  status: Status = EMPTY_STATUS
  online = true
  toast = ''
  toastTone: 'ok' | 'error' = 'ok'
  testOpen = false

  private toastTimer = 0
  private statusTimer = 0

  async boot(): Promise<void> {
    setUnauthorizedHandler(() => this.signedOut())
    window.addEventListener('hashchange', () => {
      this.page = pageFromHash()
    })
    try {
      const setup = await api.setup()
      this.deviceName = setup.deviceName || 'Relay'
      if (setup.setupMode && setup.token) {
        setToken(setup.token)
        this.phase = 'setup'
        this.go('wifi')
        this.startStatus()
        return
      }
    } catch {
      // Older firmware or a transient error: fall through to the PIN screen.
    }
    if (hasToken()) {
      this.phase = 'ready'
      this.startStatus()
    } else {
      this.phase = 'login'
    }
  }

  signedIn(token: string): void {
    setToken(token)
    this.phase = 'ready'
    this.startStatus()
  }

  signedOut(): void {
    setToken('')
    this.phase = 'login'
    window.clearInterval(this.statusTimer)
    this.statusTimer = 0
  }

  async logout(): Promise<void> {
    try {
      await api.logout()
    } catch {
      // The token is dropped locally either way.
    }
    this.signedOut()
  }

  go(page: Page): void {
    this.page = page
    const hash = `#/${page}`
    if (location.hash !== hash) history.replaceState(null, '', hash)
  }

  startStatus(): void {
    void this.refreshStatus()
    window.clearInterval(this.statusTimer)
    this.statusTimer = window.setInterval(() => void this.refreshStatus(), 5000)
  }

  async refreshStatus(): Promise<void> {
    if (this.phase !== 'ready' && this.phase !== 'setup') return
    try {
      const status = await api.status()
      this.status = status
      this.deviceName = status.deviceName || this.deviceName
      this.online = true
    } catch (error) {
      this.online = false
      void error
    }
  }

  notify(message: string, tone: 'ok' | 'error' = 'ok'): void {
    this.toast = message
    this.toastTone = tone
    window.clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => {
      this.toast = ''
    }, 2600)
  }

  fail(error: unknown): void {
    this.notify(errorText(error), 'error')
  }
}

export default new AppStore()
