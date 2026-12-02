import { Battery, PhoneLink, WiFi, http, type HttpReply, type IncomingMessage } from '@geastack/core'
import {
  type AppInfo,
  type AppRule,
  type NotificationItem,
  type Settings,
  FIRMWARE_VERSION,
  RULE_MUTE,
  RULE_SHOW,
  RULE_SILENT,
  SOURCE_TEST,
  WIFI_ALWAYS,
  WIFI_ON_DEMAND,
  copyRule,
  copySettings
} from '../shared/types'
import { clamp, parseClock, queryValue, utf8Decode } from '../shared/text'
import { serveDashboard } from './dashboard'
import { testNotification } from './demoFeed'
import { relay } from './model'
import { HTTP_PORT, SETUP_ADDRESS, net } from './netState'
import { ingest, lastIngest } from './pipeline'
import { monoNow } from '../shared/time'

// The device HTTP API (examples/apps/notification-center/relay/API.md) and the dashboard's static
// files, on one server. Each request is one handler call on the frame task that
// returns a plain reply; every body is built from typed records with
// JSON.stringify and parsed with `JSON.parse(text) as T`.

const LOGIN_MAX_FAILURES = 5
const LOGIN_LOCK_MS = 60000
const DEFAULT_LIST_LIMIT = 200
const MAX_LIST_LIMIT = 500
const SCAN_STALE_MS = 20000

const login = { failures: 0, lockedUntil: 0 }
const scan = { startedAt: 0 }

// Set when a request changed settings the controller has to apply (brightness,
// Wi-Fi mode, device name); the controller compares and clears it.
export const apiEffects = { settingsVersion: 1, phoneVersion: 1 }

// ---- request / reply records ------------------------------------------------

interface LoginBody {
  pin: string
}

interface TokenReply {
  token: string
}

interface SetupReply {
  setupMode: boolean
  deviceName: string
  token: string
}

interface ErrorReply {
  error: string
}

interface ActionBody {
  positive: boolean
}

interface WifiBody {
  ssid: string
  password: string
}

interface TestBody {
  title?: string
  message?: string
}

interface RulePatch {
  mode?: string
  priority?: boolean
}

interface QuietHoursPatch {
  enabled?: boolean
  start?: string
  end?: string
}

interface SettingsPatch {
  deviceName?: string
  screenTimeoutSec?: number
  brightness?: number
  chime?: boolean
  vibrate?: boolean
  quietHours?: QuietHoursPatch
  wifiMode?: string
  wifiTimeoutMin?: number
  historyLimit?: number
  defaultRule?: RulePatch
}

interface NotificationsReply {
  seq: number
  items: NotificationItem[]
  deleted: number[]
  reset: boolean
}

interface WifiStatus {
  ssid: string
  ip: string
  rssi: number
  mode: string
}

interface PhoneStatus {
  state: string
  platform: string
  peerName: string
}

interface StatusReply {
  deviceName: string
  firmware: string
  battery: number
  charging: boolean
  uptimeMs: number
  wifi: WifiStatus
  phone: PhoneStatus
  unread: number
  total: number
  seq: number
}

interface PhoneReply {
  state: string
  platform: string
  peerName: string
  passkey: string
}

interface ScanNetwork {
  ssid: string
  rssi: number
  secured: boolean
}

interface ScanReply {
  scanning: boolean
  networks: ScanNetwork[]
}

// ---- helpers ---------------------------------------------------------------

const bootMs = monoNow()

// HttpReply['headers'] element (the compiler's view of @geastack/core does not
// export HttpHeader by name).
interface ReplyHeader {
  name: string
  value: string
}

function noStore(): ReplyHeader[] {
  return [{ name: 'Cache-Control', value: 'no-store' }]
}

function json(status: number, body: string): HttpReply {
  return { status, contentType: 'application/json', body, headers: noStore() }
}

function fail(status: number, message: string): HttpReply {
  const reply: ErrorReply = { error: message }
  return json(status, JSON.stringify(reply))
}

function noContent(): HttpReply {
  return { status: 204, contentType: 'application/json', body: '', headers: noStore() }
}

function header(req: IncomingMessage, name: string): string {
  const wanted = name.toLowerCase()
  const headers = req.headers
  for (let i = 0; i < headers.length; i++) {
    if (headers[i].name.toLowerCase() == wanted) return headers[i].value
  }
  return ''
}

function bearer(req: IncomingMessage): string {
  const value = header(req, 'Authorization')
  if (value.indexOf('Bearer ') == 0) return value.substring(7)
  return ''
}

function bodyText(req: IncomingMessage): string {
  return utf8Decode(req.body)
}

function idSegment(text: string): number {
  if (text.length == 0) return -1
  const value = Number(text)
  if (!(value >= 0) || Math.floor(value) != value) return -1
  return value
}

export function deviceAddress(): string {
  if (net.setupMode) return SETUP_ADDRESS
  const ip = WiFi.connected() ? WiFi.ip() : ''
  return ip
}

export function phonePlatform(): string {
  const platform = PhoneLink.platform()
  return platform == 'ios' || platform == 'android' ? platform : ''
}

function validRuleMode(mode: string): boolean {
  return mode == RULE_SHOW || mode == RULE_SILENT || mode == RULE_MUTE
}

// ---- endpoints -------------------------------------------------------------

function lockedOut(nowMs: number): HttpReply {
  const reply = fail(429, 'Too many attempts. Try again in a minute.')
  const seconds = Math.max(1, Math.ceil((login.lockedUntil - nowMs) / 1000))
  reply.headers = [
    { name: 'Cache-Control', value: 'no-store' },
    { name: 'Retry-After', value: '' + seconds }
  ]
  return reply
}

function handleLogin(req: IncomingMessage, nowMs: number): HttpReply {
  if (nowMs < login.lockedUntil) return lockedOut(nowMs)
  let pin = ''
  try {
    const body = JSON.parse(bodyText(req)) as LoginBody
    pin = body.pin
  } catch {
    return fail(400, 'Expected {"pin":"123456"}')
  }
  if (pin != relay.pin) {
    login.failures++
    if (login.failures >= LOGIN_MAX_FAILURES) {
      login.failures = 0
      login.lockedUntil = nowMs + LOGIN_LOCK_MS
      return lockedOut(nowMs)
    }
    return fail(401, 'Wrong PIN')
  }
  login.failures = 0
  const reply: TokenReply = { token: relay.issueToken() }
  return json(200, JSON.stringify(reply))
}

function handleSetup(): HttpReply {
  const reply: SetupReply = {
    setupMode: net.setupMode == 1,
    deviceName: relay.settings.deviceName,
    token: net.setupMode ? relay.issueToken() : ''
  }
  return json(200, JSON.stringify(reply))
}

export function statusRecord(): StatusReply {
  const battery: number = Battery.level()
  return {
    deviceName: relay.settings.deviceName,
    firmware: FIRMWARE_VERSION,
    battery: battery >= 0 ? clamp(battery, 0, 100) : 0,
    charging: Battery.charging(),
    uptimeMs: monoNow() - bootMs,
    wifi: {
      ssid: net.setupMode ? net.apSsid : WiFi.connected() ? WiFi.ssid() : '',
      ip: deviceAddress(),
      rssi: !net.setupMode && WiFi.connected() ? WiFi.rssi() : 0,
      mode: net.setupMode ? 'ap' : 'sta'
    },
    phone: { state: PhoneLink.state(), platform: phonePlatform(), peerName: PhoneLink.peerName() },
    unread: relay.unreadCount(),
    total: relay.history.length,
    seq: relay.seq
  }
}

function handleList(query: string): HttpReply {
  const sinceText = queryValue(query, 'since')
  const limitText = queryValue(query, 'limit')
  let limit = limitText.length > 0 ? Number(limitText) : DEFAULT_LIST_LIMIT
  if (!(limit >= 1)) limit = DEFAULT_LIST_LIMIT
  limit = Math.floor(clamp(limit, 1, MAX_LIST_LIMIT))

  let since = sinceText.length > 0 ? Number(sinceText) : -1
  if (!(since >= 0)) since = -1
  // A cursor from before the oldest kept tombstone, or from a previous boot
  // (seq restarts), cannot be answered as a delta: send the whole list.
  const full = since < 0 || since > relay.seq || since < relay.tombstoneFloor

  // `reset` asks the client to replace its list; a first fetch (no cursor) is
  // a full list too but nothing to reset.
  const reply: NotificationsReply = { seq: relay.seq, items: [], deleted: [], reset: full && since >= 0 }
  for (let i = relay.history.length - 1; i >= 0 && reply.items.length < limit; i--) {
    if (full || relay.changed[i] > since) reply.items.push(relay.history[i])
  }
  if (!full) {
    for (let i = 0; i < relay.tombstones.length; i++) {
      if (relay.tombstones[i].seq > since) reply.deleted.push(relay.tombstones[i].id)
    }
  }
  return json(200, JSON.stringify(reply))
}

function handleAction(req: IncomingMessage, id: number): HttpReply {
  const at = relay.indexOfId(id)
  if (at < 0) return fail(404, 'No such notification')
  let positive = false
  try {
    const body = JSON.parse(bodyText(req)) as ActionBody
    positive = body.positive == true
  } catch {
    return fail(400, 'Expected {"positive":true|false}')
  }
  if (!runAction(id, positive)) return fail(409, 'The phone is not connected')
  return noContent()
}

// Runs a notification's action on the phone (shared with the on-device
// buttons). Test notifications have no phone side: the action just settles
// them. False when the phone is needed and not connected.
export function runAction(id: number, positive: boolean): boolean {
  const at = relay.indexOfId(id)
  if (at < 0) return false
  const item = relay.history[at]
  if (item.source != SOURCE_TEST) {
    const state = PhoneLink.state()
    if (state != 'ready' && state != 'connected') return false
    PhoneLink.performAction(item.uid, positive)
  }
  relay.markRead(id)
  return true
}

function handleRule(req: IncomingMessage, appId: string, nowMs: number): HttpReply {
  if (appId.length == 0) return fail(400, 'Missing app id')
  let patch: RulePatch = {}
  try {
    patch = JSON.parse(bodyText(req)) as RulePatch
  } catch {
    return fail(400, 'Expected an AppRule')
  }
  const rule: AppRule = copyRule(relay.ruleFor(appId))
  if (patch.mode !== undefined) {
    if (!validRuleMode(patch.mode)) return fail(400, 'mode must be show, silent or mute')
    rule.mode = patch.mode
  }
  if (patch.priority !== undefined) rule.priority = patch.priority == true
  const info: AppInfo = relay.setRule(appId, rule, nowMs)
  return json(200, JSON.stringify(info))
}

// Validates and clamps a partial Settings onto a copy of the current ones.
export function applySettingsPatch(current: Settings, patch: SettingsPatch): Settings {
  const next = copySettings(current)
  if (patch.deviceName !== undefined) {
    let name = patch.deviceName.trim()
    if (name.length > 20) name = name.substring(0, 20)
    if (name.length > 0) next.deviceName = name
  }
  if (patch.screenTimeoutSec !== undefined) next.screenTimeoutSec = Math.round(clamp(patch.screenTimeoutSec, 3, 60))
  if (patch.brightness !== undefined) next.brightness = Math.round(clamp(patch.brightness, 10, 100))
  if (patch.chime !== undefined) next.chime = patch.chime == true
  if (patch.vibrate !== undefined) next.vibrate = patch.vibrate == true
  if (patch.quietHours !== undefined) {
    const q = patch.quietHours
    if (q.enabled !== undefined) next.quietHours.enabled = q.enabled == true
    if (q.start !== undefined && parseClock(q.start) >= 0) next.quietHours.start = q.start
    if (q.end !== undefined && parseClock(q.end) >= 0) next.quietHours.end = q.end
  }
  if (patch.wifiMode !== undefined && (patch.wifiMode == WIFI_ALWAYS || patch.wifiMode == WIFI_ON_DEMAND)) {
    next.wifiMode = patch.wifiMode
  }
  if (patch.wifiTimeoutMin !== undefined) next.wifiTimeoutMin = Math.round(clamp(patch.wifiTimeoutMin, 1, 60))
  if (patch.historyLimit !== undefined) next.historyLimit = Math.round(clamp(patch.historyLimit, 50, 500))
  if (patch.defaultRule !== undefined) {
    const r = patch.defaultRule
    if (r.mode !== undefined && validRuleMode(r.mode)) next.defaultRule.mode = r.mode
    if (r.priority !== undefined) next.defaultRule.priority = r.priority == true
  }
  return next
}

function handleSettingsPut(req: IncomingMessage, nowMs: number): HttpReply {
  let patch: SettingsPatch = {}
  try {
    patch = JSON.parse(bodyText(req)) as SettingsPatch
  } catch {
    return fail(400, 'Expected a partial Settings object')
  }
  relay.settings = applySettingsPatch(relay.settings, patch)
  relay.trimHistory()
  relay.version++
  relay.markConfigDirty(nowMs)
  apiEffects.settingsVersion++
  return json(200, JSON.stringify(relay.settings))
}

function handlePhone(): HttpReply {
  const reply: PhoneReply = {
    state: PhoneLink.state(),
    platform: phonePlatform(),
    peerName: PhoneLink.peerName(),
    passkey: PhoneLink.passkey()
  }
  return json(200, JSON.stringify(reply))
}

function handleScan(nowMs: number): HttpReply {
  const reply: ScanReply = { scanning: false, networks: [] }
  if (WiFi.scanning()) {
    reply.scanning = true
    return json(200, JSON.stringify(reply))
  }
  if (scan.startedAt == 0 || nowMs - scan.startedAt > SCAN_STALE_MS) {
    scan.startedAt = nowMs
    WiFi.startScan()
    reply.scanning = true
    return json(200, JSON.stringify(reply))
  }
  const count = WiFi.scanCount()
  for (let i = 0; i < count; i++) {
    const ssid = WiFi.scanSsidAt(i)
    if (ssid.length == 0) continue
    const rssi = WiFi.scanRssiAt(i)
    let seen = -1
    for (let k = 0; k < reply.networks.length; k++) {
      if (reply.networks[k].ssid == ssid) seen = k
    }
    if (seen < 0) reply.networks.push({ ssid, rssi, secured: WiFi.scanSecuredAt(i) })
    else if (rssi > reply.networks[seen].rssi) reply.networks[seen].rssi = rssi
  }
  return json(200, JSON.stringify(reply))
}

function handleWifi(req: IncomingMessage, nowMs: number): HttpReply {
  let ssid = ''
  let password = ''
  try {
    const body = JSON.parse(bodyText(req)) as WifiBody
    ssid = body.ssid
    password = body.password
  } catch {
    return fail(400, 'Expected {"ssid":"...","password":"..."}')
  }
  if (ssid.length == 0 || ssid.length > 32) return fail(400, 'SSID must be 1-32 characters')
  if (password.length > 0 && (password.length < 8 || password.length > 63)) {
    return fail(400, 'Password must be 8-63 characters, or empty for an open network')
  }
  relay.wifiSsid = ssid
  relay.wifiPassword = password
  relay.saveConfigNow()
  net.joinAt = nowMs + 1500
  net.joinFromSetup = net.setupMode
  net.version++
  return json(202, '{}')
}

function handleTest(req: IncomingMessage): HttpReply {
  let title = ''
  let message = ''
  const text = bodyText(req)
  if (text.length > 0) {
    try {
      const body = JSON.parse(text) as TestBody
      if (body.title !== undefined) title = body.title
      if (body.message !== undefined) message = body.message
    } catch {
      return fail(400, 'Expected {"title"?: string, "message"?: string}')
    }
  }
  ingest(testNotification(title, message))
  const at = lastIngest.id != 0 ? relay.indexOfId(lastIngest.id) : -1
  if (at < 0) return fail(409, 'Relay test notifications are muted by their app rule')
  return json(200, JSON.stringify(relay.history[at]))
}

function handleApi(req: IncomingMessage, nowMs: number): HttpReply {
  const method = req.method
  const path = req.path
  const parts = path.split('/')
  // parts[0] == '', parts[1] == 'api'
  const resource = parts.length > 2 ? parts[2] : ''

  if (resource == 'login' && method == 'POST') return handleLogin(req, nowMs)
  if (resource == 'setup' && method == 'GET') return handleSetup()

  if (!relay.tokenValid(bearer(req))) return fail(401, 'Sign in with the PIN shown on the device')

  if (resource == 'logout' && method == 'POST') {
    relay.revokeToken(bearer(req))
    return noContent()
  }
  if (resource == 'status' && method == 'GET') return json(200, JSON.stringify(statusRecord()))

  if (resource == 'notifications') {
    const sub = parts.length > 3 ? parts[3] : ''
    if (sub.length == 0) {
      if (method == 'GET') return handleList(req.query)
      if (method == 'DELETE') {
        relay.clear()
        return noContent()
      }
      return fail(405, 'Method not allowed')
    }
    if (sub == 'read-all' && method == 'POST') {
      relay.markAllRead()
      return noContent()
    }
    const id = idSegment(sub)
    if (id < 0) return fail(404, 'No such notification')
    const verb = parts.length > 4 ? parts[4] : ''
    if (verb.length == 0 && method == 'DELETE') {
      if (!relay.remove(id)) return fail(404, 'No such notification')
      return noContent()
    }
    if (verb == 'read' && method == 'POST') {
      if (!relay.markRead(id)) return fail(404, 'No such notification')
      return noContent()
    }
    if (verb == 'action' && method == 'POST') return handleAction(req, id)
    return fail(404, 'Unknown notification call')
  }

  if (resource == 'apps') {
    if (parts.length <= 3 && method == 'GET') return json(200, JSON.stringify(relay.appInfos()))
    if (parts.length > 3 && method == 'PUT') return handleRule(req, decodeURIComponent(parts[3]), nowMs)
    return fail(405, 'Method not allowed')
  }

  if (resource == 'settings') {
    if (method == 'GET') return json(200, JSON.stringify(relay.settings))
    if (method == 'PUT') return handleSettingsPut(req, nowMs)
    return fail(405, 'Method not allowed')
  }

  if (resource == 'phone') {
    const sub = parts.length > 3 ? parts[3] : ''
    if (sub.length == 0 && method == 'GET') return handlePhone()
    if (sub == 'forget' && method == 'POST') {
      PhoneLink.forget()
      apiEffects.phoneVersion++
      return noContent()
    }
    return fail(404, 'Unknown phone call')
  }

  if (resource == 'wifi') {
    const sub = parts.length > 3 ? parts[3] : ''
    if (sub == 'scan' && method == 'GET') return handleScan(nowMs)
    if (sub.length == 0 && method == 'POST') return handleWifi(req, nowMs)
    return fail(404, 'Unknown Wi-Fi call')
  }

  if (resource == 'test' && method == 'POST') return handleTest(req)

  if (resource == 'pin' && parts.length > 3 && parts[3] == 'rotate' && method == 'POST') {
    relay.rotatePin(nowMs)
    return noContent()
  }

  return fail(404, 'Unknown API call')
}

// One request -> one reply, on the frame task.
export function handleRequest(req: IncomingMessage): HttpReply {
  const nowMs = monoNow()
  net.lastActivity = nowMs
  if (req.path == '/api' || req.path.indexOf('/api/') == 0) return handleApi(req, nowMs)
  if (req.method != 'GET' && req.method != 'HEAD') return fail(405, 'Method not allowed')
  return serveDashboard(req.path)
}

export function startServer(): boolean {
  if (net.serverListening) return true
  const server = http.createServer((req: IncomingMessage) => handleRequest(req))
  if (!server.listen(HTTP_PORT)) {
    http.close(server.id())
    net.lastError = 'Port ' + HTTP_PORT + ' unavailable'
    return false
  }
  net.serverHandle = server.id()
  net.serverListening = 1
  net.version++
  return true
}

export function stopServer() {
  if (net.serverHandle != 0) {
    http.close(net.serverHandle)
    net.serverHandle = 0
  }
  net.serverListening = 0
  net.version++
}
