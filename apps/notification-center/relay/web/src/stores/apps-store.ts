import { Store } from '@geajs/core'
import { api } from '../api'
import type { AppInfo, AppRule } from '../types'
import app from './app-store'

class AppsStore extends Store {
  list: AppInfo[] = []
  loaded = false
  filter = ''

  // Writes for one app go out one after another (so the device applies them
  // in tap order), and only the newest reply is applied locally.
  private latest = new Map<string, number>()
  private chains = new Map<string, Promise<unknown>>()

  get visible(): AppInfo[] {
    const q = this.filter.trim().toLowerCase()
    if (!q) return this.list
    return this.list.filter((info) => info.appName.toLowerCase().includes(q) || info.appId.toLowerCase().includes(q))
  }

  async load(): Promise<void> {
    try {
      this.list = await api.apps()
      this.loaded = true
    } catch (error) {
      app.fail(error)
    }
  }

  async setRule(appId: string, rule: AppRule): Promise<void> {
    const index = this.list.findIndex((info) => info.appId === appId)
    if (index < 0) return
    const before = this.list[index].rule
    this.list[index].rule = rule
    const ticket = (this.latest.get(appId) ?? 0) + 1
    this.latest.set(appId, ticket)
    const previous = this.chains.get(appId) ?? Promise.resolve()
    const request = previous.catch(() => undefined).then(() => api.setRule(appId, rule))
    this.chains.set(appId, request)
    try {
      const updated = await request
      if (this.latest.get(appId) !== ticket) return
      const at = this.list.findIndex((info) => info.appId === appId)
      if (updated && updated.appId && at >= 0) this.list[at] = updated
    } catch (error) {
      if (this.latest.get(appId) !== ticket) return
      const at = this.list.findIndex((info) => info.appId === appId)
      if (at >= 0) this.list[at].rule = before
      app.fail(error)
    }
  }
}

export default new AppsStore()
