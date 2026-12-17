import { Display, Store } from '@geastack/core'

const IDLE_SLEEP_MS = 5000
const NOTIFY_EVERY_MS = 20000
// Measurement phases from boot, for `gea devctl taskstats` sampled at known
// times: held awake until AWAKE_UNTIL_MS, held asleep until ASLEEP_UNTIL_MS,
// then the idle/notification cycle above.
const AWAKE_UNTIL_MS = 40000
const ASLEEP_UNTIL_MS = 80000

export class ProbeStore extends Store {
  clock = '0'
  status = 'awake'
  detail = 'sleeps after 5 s idle'
  timing = ''
  wakes = 0
}

export const ui = new ProbeStore()

class Probe {
  lastInputMs = 0
  nextNotifyMs = 0
  startMs = 0
  notifications = 0

  init() {
    const now = performance.now()
    this.startMs = now
    this.lastInputMs = now
    this.nextNotifyMs = now + ASLEEP_UNTIL_MS
  }

  tick() {
    const now = performance.now()
    const sinceBoot = now - this.startMs
    ui.clock = String(Math.floor(sinceBoot / 100) / 10)
    if (sinceBoot < AWAKE_UNTIL_MS) {
      this.lastInputMs = now
      return
    }
    if (sinceBoot < ASLEEP_UNTIL_MS) {
      if (Display.awake()) {
        ui.status = 'asleep'
        Display.sleep()
      }
      return
    }
    if (now >= this.nextNotifyMs) {
      this.notifications = this.notifications + 1
      this.nextNotifyMs = now + NOTIFY_EVERY_MS
      ui.detail = 'notification #' + String(this.notifications)
      this.wake()
      return
    }
    if (Display.awake() && now - this.lastInputMs >= IDLE_SLEEP_MS) {
      ui.status = 'asleep'
      Display.sleep()
    }
  }

  input(source: string) {
    this.lastInputMs = performance.now()
    if (!Display.awake()) {
      ui.detail = 'woken by ' + source
      this.wake()
    }
  }

  private wake() {
    const start = performance.now()
    this.lastInputMs = start
    ui.status = 'awake'
    ui.wakes = ui.wakes + 1
    Display.wake()
    const wakeMs = Math.round(performance.now() - start)
    requestAnimationFrame(() => {
      const frameMs = Math.round(performance.now() - start)
      ui.timing = 'wake ' + wakeMs + ' ms / frame ' + frameMs + ' ms'
    })
  }
}

export const probe = new Probe()
