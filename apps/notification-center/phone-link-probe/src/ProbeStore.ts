import { PhoneLink, Store } from '@geastack/core'

export class ProbeStore extends Store {
  state = 'off'
  platform = ''
  peer = ''
  pairingCode = ''
  clock = ''
  count = 0
  lastUid = 0
  lastKind = ''
  lastApp = ''
  lastTitle = ''
  lastMessage = ''
  lastPositive = ''
  lastNegative = ''
  lastAction = ''
  private nextStatusMs = 0

  begin() {
    PhoneLink.start('Relay Probe')
  }

  tick(nowMs: number) {
    while (PhoneLink.next()) {
      this.count = this.count + 1
      const kind = PhoneLink.kind()
      const uid = PhoneLink.uid()
      if (kind === 'removed') {
        if (uid === this.lastUid) this.clearNotification()
        continue
      }
      this.lastKind = kind
      this.lastUid = uid
      this.lastApp = PhoneLink.appName() !== '' ? PhoneLink.appName() : PhoneLink.appId()
      this.lastTitle = PhoneLink.title()
      this.lastMessage = PhoneLink.message()
      this.lastPositive = PhoneLink.positiveLabel()
      this.lastNegative = PhoneLink.negativeLabel()
    }
    if (nowMs >= this.nextStatusMs) {
      this.nextStatusMs = nowMs + 1000
      const state = PhoneLink.state()
      this.state = state
      this.platform = PhoneLink.platform()
      this.peer = PhoneLink.peerName()
      this.pairingCode = state === 'pairing' ? PhoneLink.passkey() : ''
      const t = PhoneLink.phoneTime()
      this.clock = t > 0 ? this.formatClock(t) : '--:--:--'
    }
  }

  private clearNotification() {
    this.lastKind = ''
    this.lastUid = 0
    this.lastApp = ''
    this.lastTitle = ''
    this.lastMessage = ''
    this.lastPositive = ''
    this.lastNegative = ''
    this.lastAction = ''
  }

  act(positive: boolean) {
    if (!this.lastKind) return
    PhoneLink.performAction(this.lastUid, positive)
    this.lastAction = (positive ? 'positive ' : 'negative ') + this.lastUid
  }

  forget() {
    this.clearNotification()
    this.pairingCode = ''
    PhoneLink.forget()
  }

  private formatClock(ms: number): string {
    const daySec = Math.floor(ms / 1000) % 86400
    const h = Math.floor(daySec / 3600)
    const m = Math.floor((daySec % 3600) / 60)
    const s = daySec % 60
    return this.two(h) + ':' + this.two(m) + ':' + this.two(s)
  }

  private two(v: number): string {
    return v < 10 ? '0' + v : '' + v
  }
}

export const probe = new ProbeStore()
