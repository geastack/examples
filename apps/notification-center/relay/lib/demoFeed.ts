import { FLAG_IMPORTANT, FLAG_NEGATIVE, FLAG_POSITIVE, SOURCE_TEST } from '../shared/types'
import { localNow } from './clock'
import type { IncomingNotification } from './pipeline'

// Sample notifications for running without a phone: the simulator (where
// PhoneLink is "unsupported") feeds one every DEMO_INTERVAL_MS, and POST
// /api/test builds its notification here too. Every one goes through the same
// pipeline as a real phone event.

export const DEMO_INTERVAL_MS = 30000
export const DEMO_FIRST_MS = 2500

interface Sample {
  appId: string
  appName: string
  title: string
  subtitle: string
  message: string
  category: number
  positive: string
  negative: string
}

const SAMPLES: Sample[] = [
  {
    appId: 'com.apple.MobileSMS', appName: 'Messages', title: 'Maya Chen', subtitle: '',
    message: 'Landing at 6:40. Want to grab dinner near the station?', category: 4, positive: 'Reply', negative: 'Clear'
  },
  {
    appId: 'com.apple.mobilecal', appName: 'Calendar', title: 'Design review', subtitle: 'In 10 minutes',
    message: 'Room 4B · with Jonas, Priya and Leo', category: 5, positive: 'Snooze', negative: 'Clear'
  },
  {
    appId: 'net.whatsapp.WhatsApp', appName: 'WhatsApp', title: 'Climbing crew', subtitle: 'Tomás',
    message: 'Bouldering tonight at 8? I booked the wall for two hours.', category: 4, positive: 'Reply', negative: 'Mark read'
  },
  {
    appId: 'com.google.Gmail', appName: 'Gmail', title: 'Invoice #20419 paid', subtitle: 'Northwind Studio',
    message: 'Thanks! Payment of €1,240.00 was received for the November retainer.', category: 6, positive: 'Archive', negative: 'Clear'
  },
  {
    appId: 'com.tinyspeck.chatlyio', appName: 'Slack', title: '#firmware', subtitle: 'Ana Ruiz',
    message: 'Build 214 is green on all boards. Merging the BLE fix after lunch.', category: 4, positive: '', negative: 'Clear'
  },
  {
    appId: 'com.ubercab.UberClient', appName: 'Uber', title: 'Your driver is arriving', subtitle: '',
    message: 'Ahmed is 2 minutes away in a grey Toyota Prius · 34-KLM-7', category: 10, positive: '', negative: 'Clear'
  },
  {
    appId: 'com.apple.reminders', appName: 'Reminders', title: 'Water the plants', subtitle: '',
    message: 'Balcony and the fern in the hallway', category: 5, positive: 'Done', negative: 'Clear'
  },
  {
    appId: 'com.strava.stravaride', appName: 'Strava', title: 'New personal record', subtitle: '',
    message: 'You ran 5 km in 23:41, your fastest this year. Nice work!', category: 8, positive: '', negative: 'Clear'
  }
]

let nextSample = 0
let nextUid = 1000

function fromSample(sample: Sample): IncomingNotification {
  let flags = FLAG_NEGATIVE
  if (sample.positive.length > 0) flags = flags | FLAG_POSITIVE
  if (sample.category == 5) flags = flags | FLAG_IMPORTANT
  nextUid++
  return {
    kind: 'added',
    uid: nextUid,
    source: SOURCE_TEST,
    appId: sample.appId,
    appName: sample.appName,
    title: sample.title,
    subtitle: sample.subtitle,
    message: sample.message,
    time: localNow(),
    category: sample.category,
    flags,
    positiveLabel: sample.positive,
    negativeLabel: sample.negative
  }
}

export function nextDemoNotification(): IncomingNotification {
  const sample = SAMPLES[nextSample % SAMPLES.length]
  nextSample++
  return fromSample(sample)
}

// POST /api/test: uid 0 per API.md, the given title/message or defaults.
export function testNotification(title: string, message: string): IncomingNotification {
  return {
    kind: 'added',
    uid: 0,
    source: SOURCE_TEST,
    appId: 'relay.test',
    appName: 'Relay',
    title: title.length > 0 ? title : 'Test notification',
    subtitle: '',
    message: message.length > 0 ? message : 'If you can read this, Relay is working.',
    time: localNow(),
    category: 0,
    flags: FLAG_NEGATIVE,
    positiveLabel: '',
    negativeLabel: 'Dismiss'
  }
}

// A "removed on phone" event for a demo notification shown earlier, so the
// simulator exercises that path too.
export function demoRemoval(uid: number): IncomingNotification {
  const ev = testNotification('', '')
  ev.kind = 'removed'
  ev.uid = uid
  return ev
}
