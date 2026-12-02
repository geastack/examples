import { Store } from '@geajs/core'
import { api } from '../api'
import type { NotificationItem } from '../types'
import app from './app-store'

const POLL_MS = 2000

export interface AppChip {
  appId: string
  appName: string
  count: number
}

class FeedStore extends Store {
  items: NotificationItem[] = []
  seq = 0
  loaded = false
  query = ''
  appFilter = ''
  unreadOnly = false
  busy = false

  private timer = 0
  private polling = false

  get visible(): NotificationItem[] {
    const q = this.query.trim().toLowerCase()
    const appFilter = this.appFilter
    const unreadOnly = this.unreadOnly
    return this.items.filter((item) => {
      if (appFilter && item.appId !== appFilter) return false
      if (unreadOnly && item.read) return false
      if (!q) return true
      return (
        item.title.toLowerCase().includes(q) ||
        item.message.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.appName.toLowerCase().includes(q)
      )
    })
  }

  get chips(): AppChip[] {
    const byApp = new Map<string, AppChip>()
    for (const item of this.items) {
      const chip = byApp.get(item.appId)
      if (chip) chip.count++
      else byApp.set(item.appId, { appId: item.appId, appName: item.appName || item.appId, count: 1 })
    }
    return [...byApp.values()].sort((a, b) => b.count - a.count).slice(0, 12)
  }

  get unread(): number {
    return this.items.reduce((n, item) => n + (item.read ? 0 : 1), 0)
  }

  start(): void {
    if (this.timer) return
    void this.poll()
    this.timer = window.setInterval(() => void this.poll(), POLL_MS)
  }

  stop(): void {
    window.clearInterval(this.timer)
    this.timer = 0
  }

  async poll(): Promise<void> {
    if (this.polling || document.hidden) return
    this.polling = true
    try {
      let page = await api.notifications(this.loaded ? this.seq : 0)
      // A seq that went backwards means the device restarted (or its history
      // was rebuilt): the delta cannot be trusted, take a full page instead.
      if (this.loaded && page.seq < this.seq) {
        this.loaded = false
        page = await api.notifications(0)
      }
      if (!this.loaded) {
        this.items = [...page.items].sort((a, b) => b.id - a.id)
        this.loaded = true
      } else {
        this.merge(page.items, page.deleted ?? [])
      }
      this.seq = page.seq
      app.online = true
    } catch {
      app.online = false
    } finally {
      this.polling = false
    }
  }

  private merge(changed: NotificationItem[], deleted: number[]): void {
    if (deleted.length) {
      const gone = new Set(deleted)
      this.items = this.items.filter((item) => !gone.has(item.id))
    }
    if (!changed.length) return
    const fresh: NotificationItem[] = []
    for (const item of changed) {
      const index = this.items.findIndex((existing) => existing.id === item.id)
      if (index >= 0) this.items[index] = item
      else fresh.push(item)
    }
    if (fresh.length) {
      fresh.sort((a, b) => b.id - a.id)
      this.items.unshift(...fresh)
    }
  }

  setQuery(value: string): void {
    this.query = value
  }

  toggleApp(appId: string): void {
    this.appFilter = this.appFilter === appId ? '' : appId
  }

  private find(id: number): NotificationItem | undefined {
    return this.items.find((item) => item.id === id)
  }

  async markRead(id: number): Promise<void> {
    const item = this.find(id)
    if (item) item.read = true
    try {
      await api.markRead(id)
    } catch (error) {
      if (item) item.read = false
      app.fail(error)
    }
  }

  async markAllRead(): Promise<void> {
    const unread = this.items.filter((item) => !item.read)
    for (const item of unread) item.read = true
    try {
      await api.markAllRead()
      app.notify('All caught up')
    } catch (error) {
      for (const item of unread) item.read = false
      app.fail(error)
    }
  }

  async remove(id: number): Promise<void> {
    const before = this.items
    this.items = this.items.filter((item) => item.id !== id)
    try {
      await api.remove(id)
    } catch (error) {
      this.items = before
      app.fail(error)
    }
  }

  async clear(): Promise<void> {
    if (!confirm('Clear every notification from Relay? Your phone keeps its own copies.')) return
    const before = this.items
    this.items = []
    try {
      await api.clear()
      app.notify('History cleared')
    } catch (error) {
      this.items = before
      app.fail(error)
    }
  }

  async act(id: number, positive: boolean): Promise<void> {
    const item = this.find(id)
    try {
      await api.action(id, positive)
      if (item) item.read = true
      app.notify(positive ? `${item?.positiveLabel || 'Action'} sent to phone` : `${item?.negativeLabel || 'Action'} sent to phone`)
    } catch (error) {
      app.fail(error)
    }
  }

  async sendTest(title: string, message: string): Promise<boolean> {
    this.busy = true
    try {
      await api.test(title, message)
      app.notify('Test sent, check the screen')
      void this.poll()
      return true
    } catch (error) {
      app.fail(error)
      return false
    } finally {
      this.busy = false
    }
  }
}

export default new FeedStore()
