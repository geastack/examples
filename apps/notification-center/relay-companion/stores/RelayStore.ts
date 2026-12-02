import { LocalNotifications, NotificationRelay, Store } from '@geastack/core'

export interface AppRow {
  id: string
  name: string
  initial: string
  muted: boolean
}

function initialOf(name: string): string {
  return name.length > 0 ? name.substring(0, 1).toUpperCase() : '?'
}

export class RelayStore extends Store {
  supported = false
  listener = false
  notifications = 'undetermined'
  paired = false
  deviceName = ''
  link = 'off'
  enabled = false
  forwarded = 0
  lastForwarded = ''
  muted = ''
  apps: AppRow[] = []
  appCount = -1
  toast = ''
  toastTicks = 0
  // Derived from the above in derive(); plain fields so templates track them.
  setupDone = false
  statusLabel = 'Unavailable'
  statusTone = 'idle'
  linkDetail = 'Not connected'

  init() {
    this.refresh()
  }

  // Re-reads the relay state; assigns only what changed so an idle screen
  // does not re-render every second.
  refresh() {
    const supported = NotificationRelay.supported()
    if (supported != this.supported) this.supported = supported
    const listener = NotificationRelay.listenerEnabled()
    if (listener != this.listener) this.listener = listener
    const notifications = LocalNotifications.permission()
    if (notifications != this.notifications) this.notifications = notifications
    const paired = NotificationRelay.paired()
    if (paired != this.paired) this.paired = paired
    const deviceName = NotificationRelay.deviceName()
    if (deviceName != this.deviceName) this.deviceName = deviceName
    const link = NotificationRelay.link()
    if (link != this.link) this.link = link
    const enabled = NotificationRelay.enabled()
    if (enabled != this.enabled) this.enabled = enabled
    const forwarded = NotificationRelay.forwardedCount()
    if (forwarded != this.forwarded) this.forwarded = forwarded
    const lastForwarded = NotificationRelay.lastForwarded()
    if (lastForwarded != this.lastForwarded) this.lastForwarded = lastForwarded
    const muted = NotificationRelay.mutedApps()
    const appCount = NotificationRelay.appCount()
    if (appCount != this.appCount || muted != this.muted) {
      this.muted = muted
      this.appCount = appCount
      this.loadApps()
    }
    this.derive()
    if (this.toastTicks > 0) {
      this.toastTicks = this.toastTicks - 1
      if (this.toastTicks == 0) this.toast = ''
    }
  }

  loadApps() {
    const mutedList = ',' + this.muted + ','
    const rows: AppRow[] = []
    for (let i = 0; i < this.appCount; i++) {
      const id = NotificationRelay.appIdAt(i)
      const name = NotificationRelay.appNameAt(i)
      rows.push({ id: id, name: name, initial: initialOf(name), muted: mutedList.indexOf(',' + id + ',') >= 0 })
    }
    this.apps = rows
  }

  derive() {
    const setupDone = this.listener && this.notifications == 'granted' && this.paired
    if (setupDone != this.setupDone) this.setupDone = setupDone
    let label = 'Off'
    if (!this.supported) label = 'Unavailable'
    else if (!this.paired) label = 'Not paired'
    else if (!this.enabled) label = 'Paused'
    else if (this.link == 'connected') label = 'Connected'
    else if (this.link == 'connecting') label = 'Searching'
    if (label != this.statusLabel) this.statusLabel = label
    let tone = 'idle'
    if (this.paired && this.enabled && this.link == 'connected') tone = 'good'
    else if (this.paired && this.enabled && this.link == 'connecting') tone = 'wait'
    if (tone != this.statusTone) this.statusTone = tone
    let detail = 'Not connected'
    if (!this.enabled) detail = 'Forwarding is paused'
    else if (this.link == 'connected') detail = 'Connected over Bluetooth'
    else if (this.link == 'connecting') detail = 'Looking for your Relay nearby'
    if (detail != this.linkDetail) this.linkDetail = detail
  }

  openListenerSettings() {
    NotificationRelay.openListenerSettings()
  }

  allowNotifications() {
    LocalNotifications.requestPermission()
  }

  pair() {
    NotificationRelay.pair()
  }

  toggleEnabled() {
    NotificationRelay.setEnabled(!this.enabled)
    this.enabled = !this.enabled
    this.derive()
  }

  sendTest() {
    NotificationRelay.sendTest()
    this.showToast(this.link == 'connected' ? 'Test sent to ' + this.deviceName : 'Relay is not connected')
  }

  forget() {
    NotificationRelay.forget()
    this.showToast('Relay forgotten')
    this.refresh()
  }

  toggleApp(id: string) {
    let csv = ''
    for (let i = 0; i < this.apps.length; i++) {
      const row = this.apps[i]
      const muted = row.id == id ? !row.muted : row.muted
      if (muted) csv = csv.length > 0 ? csv + ',' + row.id : row.id
    }
    NotificationRelay.setMutedApps(csv)
    this.refresh()
  }

  showToast(text: string) {
    this.toast = text
    this.toastTicks = 3
  }
}

export const relay = new RelayStore()
