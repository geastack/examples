import { LocalNotifications, Store } from '@geastack/core'

// Fires test notifications at the phone itself so the whole Relay pipeline can
// be exercised: phone notification -> Notification Center (iOS: ANCS) or the
// notification listener (Android) -> the Relay board. A delay lets you lock the
// phone first; iOS forwards to ANCS from Notification Center.

export interface Preset {
  id: number
  name: string
  glyph: string
  tone: string
  title: string
  body: string
}

export interface LogEntry {
  key: number
  id: number
  title: string
  body: string
  when: string
  status: string
  ok: boolean
}

export const PRESETS: Preset[] = [
  {
    id: 0,
    name: 'Message',
    glyph: 'M',
    tone: 'tone-message',
    title: 'Maya Chen',
    body: 'Are we still on for dinner at 8? I booked the corner table at Lumen.'
  },
  {
    id: 1,
    name: 'Calendar',
    glyph: 'C',
    tone: 'tone-calendar',
    title: 'Design review in 10 minutes',
    body: 'Room 4B - Relay v2 enclosure and strap options'
  },
  {
    id: 2,
    name: 'Email',
    glyph: 'E',
    tone: 'tone-email',
    title: 'Jonas Weber - Q4 shipping plan',
    body: 'Attached is the updated timeline. The first 500 units leave the factory on the 14th.'
  },
  {
    id: 3,
    name: 'Missed call',
    glyph: 'P',
    tone: 'tone-call',
    title: 'Missed call',
    body: 'Mom - mobile, 2 missed calls'
  },
  {
    id: 4,
    name: 'Delivery',
    glyph: 'D',
    tone: 'tone-delivery',
    title: 'Your package is out for delivery',
    body: 'Order #48213 arrives today between 2 and 4 PM. Driver: Luis.'
  }
]

// Five different shapes for the burst: short, long, unicode, a sender-style
// title and an all-body one, so the board's layout gets a real workout.
const BURST: string[][] = [
  ['Sam', 'lol yes'],
  ['Team standup', 'Moved to 9:45 today because the build machine is being rebooted for the kernel update.'],
  ['Ana Lima', 'Obrigada! Até amanhã ☀️'],
  ['Bank', 'Card ending 4417 was used for EUR 12.40 at Bakery Kastanie.'],
  ['Weather', 'Rain starts in 20 minutes. Take an umbrella.']
]

const DELAYS = [0, 5, 30]
const LOG_LIMIT = 30

function pad(value: number): string {
  return value < 10 ? '0' + value : '' + value
}

function clockLabel(): string {
  const now = new Date()
  return pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds())
}

export class SenderStore extends Store {
  permission = 'undetermined'
  delayIndex = 0
  draftTitle = ''
  draftBody = ''
  log: LogEntry[] = []
  sentCount = 0
  bursting = false
  toast = ''
  nextKey = 1
  lastPoll = 0
  toastUntil = 0

  init() {
    this.permission = LocalNotifications.permission()
  }

  // Called every frame: keep the permission state current (it changes when the
  // user answers the prompt or flips the switch in Settings) and expire toasts.
  tick(timestampMs: number) {
    if (timestampMs - this.lastPoll >= 400) {
      this.lastPoll = timestampMs
      const current = LocalNotifications.permission()
      if (current != this.permission) this.permission = current
    }
    if (this.toast != '' && this.toastUntil == 0) this.toastUntil = timestampMs + 3200
    if (this.toast != '' && timestampMs >= this.toastUntil) this.toast = ''
  }

  requestPermission() {
    LocalNotifications.requestPermission()
  }

  setDelay(index: number) {
    this.delayIndex = index
  }

  delaySeconds(): number {
    return DELAYS[this.delayIndex]
  }

  updateTitle(value: string) {
    this.draftTitle = value
  }

  updateBody(value: string) {
    this.draftBody = value
  }

  sendPreset(index: number) {
    const preset = PRESETS[index]
    this.send(preset.title, preset.body, this.delaySeconds())
  }

  sendCustom() {
    if (this.draftTitle == '' && this.draftBody == '') {
      this.showToast('Type a title or a message first')
      return
    }
    this.send(this.draftTitle, this.draftBody, this.delaySeconds())
  }

  // Five notifications 2 s apart, all scheduled up front so they keep arriving
  // with the phone locked. The chosen delay shifts the whole burst.
  burst() {
    const base = this.delaySeconds()
    for (let i = 0; i < BURST.length; i++) {
      this.send(BURST[i][0], BURST[i][1], base + i * 2)
    }
    this.bursting = true
    setTimeout(() => {
      this.bursting = false
    }, (base + BURST.length * 2) * 1000)
  }

  send(title: string, body: string, delay: number) {
    const id = LocalNotifications.post(title, body, delay)
    const ok = id > 0
    const status = ok ? (delay > 0 ? 'in ' + delay + ' s' : 'sent') : 'failed'
    this.log.unshift({
      key: this.nextKey,
      id: id,
      title: title == '' ? '(no title)' : title,
      body: body,
      when: clockLabel(),
      status: status,
      ok: ok
    })
    this.nextKey = this.nextKey + 1
    if (this.log.length > LOG_LIMIT) this.log.pop()
    if (ok) {
      this.sentCount = this.sentCount + 1
      this.showToast(delay > 0 ? 'Scheduled #' + id + ' - lock your phone now' : 'Sent #' + id)
    } else {
      this.showToast(this.permission == 'granted' ? 'Could not schedule' : 'Allow notifications first')
    }
  }

  cancelAll() {
    LocalNotifications.cancelAll()
    this.showToast('Cleared pending and delivered notifications')
  }

  clearLog() {
    this.log.splice(0, this.log.length)
    this.sentCount = 0
  }

  showToast(text: string) {
    this.toast = text
    this.toastUntil = 0
  }
}

export const sender = new SenderStore()
