import {
  type NotificationItem,
  type Settings,
  FLAG_PRE_EXISTING,
  FLAG_SILENT,
  RULE_MUTE,
  RULE_SHOW
} from '../shared/types'
import { minuteOfDay, oneLine, parseClock } from '../shared/text'
import { localNow } from './clock'
import { relay } from './model'

// The single path every notification takes, whether it came from the phone
// (PhoneLink), the simulator's demo feed or POST /api/test: count the app,
// apply its rule and quiet hours, store it, and ask the screen to wake.

export interface IncomingNotification {
  kind: string // 'added' | 'modified' | 'removed'
  uid: number
  source: string
  appId: string
  appName: string
  title: string
  subtitle: string
  message: string
  time: number
  category: number
  flags: number
  positiveLabel: string
  negativeLabel: string
}

export const OUTCOME_DROPPED = 0
export const OUTCOME_STORED = 1
export const OUTCOME_WAKE = 2
export const OUTCOME_UPDATED = 3
export const OUTCOME_REMOVED = 4

// Wake request for the controller: the item to show and whether to chime.
// Plain number cells, read and cleared by the app tick.
export const wake = { id: 0, chime: 0, vibrate: 0, pending: 0 }

// The id the last ingest stored or updated (0 when none).
export const lastIngest = { id: 0 }

export function inQuietHours(settings: Settings, localMs: number): boolean {
  if (!settings.quietHours.enabled) return false
  const start = parseClock(settings.quietHours.start)
  const end = parseClock(settings.quietHours.end)
  if (start < 0 || end < 0 || start == end) return false
  const now = minuteOfDay(localMs)
  // A window that wraps midnight (22:00-07:00) is "after start OR before end".
  if (start < end) return now >= start && now < end
  return now >= start || now < end
}

function itemFrom(ev: IncomingNotification, receivedAt: number): NotificationItem {
  return {
    id: 0,
    uid: ev.uid,
    source: ev.source,
    appId: ev.appId,
    appName: ev.appName.length > 0 ? oneLine(ev.appName) : ev.appId,
    title: ev.title,
    subtitle: ev.subtitle,
    message: ev.message,
    time: ev.time > 0 ? ev.time : localNow(),
    receivedAt,
    category: ev.category,
    flags: ev.flags,
    positiveLabel: ev.positiveLabel,
    negativeLabel: ev.negativeLabel,
    read: false,
    removedOnPhone: false
  }
}

function update(index: number, ev: IncomingNotification) {
  const old = relay.history[index]
  const item = itemFrom(ev, old.receivedAt)
  item.id = old.id
  item.read = old.read
  item.time = ev.time > 0 ? ev.time : old.time
  relay.replaceAt(index, item)
  lastIngest.id = item.id
}

export function ingest(ev: IncomingNotification): number {
  lastIngest.id = 0
  if (ev.kind == 'removed') {
    const at = relay.indexOfUid(ev.source, ev.uid)
    if (at < 0) return OUTCOME_DROPPED
    relay.markRemovedOnPhone(at)
    lastIngest.id = relay.history[at].id
    return OUTCOME_REMOVED
  }

  if (ev.kind == 'modified') {
    const at = relay.indexOfUid(ev.source, ev.uid)
    if (at >= 0) {
      update(at, ev)
      return OUTCOME_UPDATED
    }
  }

  // A replay of something already in history refreshes it instead of
  // duplicating it, and never wakes the screen.
  const preExisting = (ev.flags & FLAG_PRE_EXISTING) != 0
  if (preExisting) {
    const same = relay.indexOfSame(ev.appId, ev.title, ev.message, ev.time)
    if (same >= 0) {
      const old = relay.history[same]
      const item = itemFrom(ev, old.receivedAt)
      item.id = old.id
      item.read = old.read
      relay.replaceAt(same, item)
      lastIngest.id = item.id
      return OUTCOME_UPDATED
    }
  }

  const nowMs = Date.now()
  const rule = relay.noteApp(ev.appId, oneLine(ev.appName), nowMs)
  if (rule.mode == RULE_MUTE) return OUTCOME_DROPPED

  const item = itemFrom(ev, nowMs)
  relay.add(item)
  lastIngest.id = item.id

  if (rule.mode != RULE_SHOW || preExisting) return OUTCOME_STORED
  if (inQuietHours(relay.settings, localNow()) && !rule.priority) return OUTCOME_STORED

  wake.id = item.id
  wake.chime = relay.settings.chime && (ev.flags & FLAG_SILENT) == 0 ? 1 : 0
  wake.vibrate = relay.settings.vibrate && (ev.flags & FLAG_SILENT) == 0 ? 1 : 0
  wake.pending = 1
  return OUTCOME_WAKE
}
