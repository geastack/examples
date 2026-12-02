import { Files } from '@geastack/core'
import type { NotificationItem, RelayConfig } from '../shared/types'
import { utf8Decode, utf8DecodeRange, utf8Encode } from '../shared/text'
import { monoNow } from '../shared/time'

// Persistence on the board's `storage` SPIFFS partition (mounted at /storage).
//
//  - relay-config.json: settings, app rules, PIN, Wi-Fi credentials. Small;
//    rewritten whole (tmp + rename) when it changes.
//  - relay-history.log: the notification history as an append-only log, one
//    record per line, so a new notification or a read flag costs one short
//    append instead of rewriting the whole history:
//        {...}      an item (adds it, or replaces the item with that id)
//        r <id>     marked read
//        x <id>     removed on the phone
//        d <id>     deleted from the device
//        c          history cleared
//    The log is compacted (rewritten from memory) once it carries much more
//    than the live history.
//
// SPIFFS has no directories; the names are flat. Other targets (the web
// simulator's in-memory filesystem) get the directory created on first use.

const BASE = '/storage'
const CONFIG_PATH = BASE + '/relay-config.json'
const CONFIG_TMP = BASE + '/relay-config.tmp'
const LOG_PATH = BASE + '/relay-history.log'
const LOG_TMP = BASE + '/relay-history.tmp'
const READ_CHUNK = 16384

let prepared = 0
let logLines = 0
// Log lines not yet on flash. Each Files.append opens, writes and closes the
// file; a phone replaying hundreds of notifications on connect cost one of
// those per item and stalled the frame for seconds. Lines are written in one
// append per app tick instead (flushLog).
let pendingLog = ''
let pendingLogAt = 0

function prepare() {
  if (prepared) return
  prepared = 1
  if (!Files.exists(BASE)) Files.makeDirectory(BASE)
}

function readAll(path: string): Uint8Array {
  const size = Files.size(path)
  if (!(size > 0)) return new Uint8Array(0)
  return Files.read(path, 0, size)
}

function replaceFile(tmp: string, path: string, bytes: Uint8Array): boolean {
  Files.remove(tmp)
  let ok = true
  // Append in slices: SPIFFS and the internal-stack file shim both prefer
  // bounded writes over one multi-hundred-KB call.
  let offset = 0
  while (offset < bytes.length && ok) {
    const end = offset + READ_CHUNK < bytes.length ? offset + READ_CHUNK : bytes.length
    ok = Files.append(tmp, bytes.subarray(offset, end))
    offset = end
  }
  if (bytes.length == 0) ok = Files.writeAt(tmp, 0, bytes)
  if (!ok) {
    Files.remove(tmp)
    return false
  }
  // SPIFFS rename refuses an existing destination.
  Files.remove(path)
  return Files.rename(tmp, path)
}

export function loadConfigText(): string {
  prepare()
  const bytes = readAll(CONFIG_PATH)
  if (bytes.length == 0) return ''
  return utf8Decode(bytes)
}

export function saveConfig(config: RelayConfig): boolean {
  prepare()
  return replaceFile(CONFIG_TMP, CONFIG_PATH, utf8Encode(JSON.stringify(config)))
}

function findIndex(items: NotificationItem[], id: number): number {
  for (let i = items.length - 1; i >= 0; i--) {
    if (items[i].id == id) return i
  }
  return -1
}

function opId(line: string): number {
  return Number(line.substring(2))
}

function applyLine(items: NotificationItem[], line: string) {
  if (line.length == 0) return
  const c = line.charAt(0)
  if (c == '{') {
    try {
      const item = JSON.parse(line) as NotificationItem
      const at = findIndex(items, item.id)
      if (at >= 0) items[at] = item
      else items.push(item)
    } catch {
      // A torn final line (power lost mid-append) is skipped.
    }
    return
  }
  if (c == 'c') {
    items.splice(0, items.length)
    return
  }
  const at = findIndex(items, opId(line))
  if (at < 0) return
  if (c == 'r') items[at].read = true
  else if (c == 'x') items[at].removedOnPhone = true
  else if (c == 'd') items.splice(at, 1)
}

// History in arrival order (oldest first).
export function loadHistory(): NotificationItem[] {
  prepare()
  const items: NotificationItem[] = []
  const bytes = readAll(LOG_PATH)
  let start = 0
  logLines = 0
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] == 10) {
      applyLine(items, utf8DecodeRange(bytes, start, i))
      logLines++
      start = i + 1
    }
  }
  return items
}

export function logLineCount(): number {
  return logLines
}

function appendLine(line: string): boolean {
  logLines++
  if (pendingLog.length == 0) pendingLogAt = monoNow()
  pendingLog += line + '\n'
  return true
}

// Writes the buffered log lines. Called once per app tick.
export function flushLog(): boolean {
  if (pendingLog.length == 0) return true
  prepare()
  const ok = Files.append(LOG_PATH, utf8Encode(pendingLog))
  pendingLog = ''
  pendingLogAt = 0
  return ok
}

// When the oldest buffered log line was written, or 0 with nothing pending.
export function pendingLogSince(): number {
  return pendingLogAt
}

export function logItem(item: NotificationItem): boolean {
  return appendLine(JSON.stringify(item))
}

export function logRead(id: number): boolean {
  return appendLine('r ' + id)
}

export function logRemovedOnPhone(id: number): boolean {
  return appendLine('x ' + id)
}

export function logDelete(id: number): boolean {
  return appendLine('d ' + id)
}

export function logClear(): boolean {
  return appendLine('c')
}

// Rewrites the log as exactly the live items.
export function compactHistory(items: NotificationItem[]): boolean {
  prepare()
  let text = ''
  for (let i = 0; i < items.length; i++) text += JSON.stringify(items[i]) + '\n'
  const ok = replaceFile(LOG_TMP, LOG_PATH, utf8Encode(text))
  // The rewrite holds every live item, so buffered lines are already in it.
  if (ok) {
    logLines = items.length
    pendingLog = ''
    pendingLogAt = 0
  }
  return ok
}
