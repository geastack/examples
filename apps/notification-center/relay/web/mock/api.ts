// In-memory implementation of examples/apps/notification-center/relay/API.md for developing the
// dashboard without hardware. Mounted as Vite middleware for `vite` and
// `vite preview`. PIN: 123456. Set RELAY_MOCK_SETUP=1 to start in setup mode
// (or POST /__mock/setup at runtime); RELAY_MOCK_FEED=0 stops the fake feed.
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'

type Rule = { mode: 'show' | 'silent' | 'mute'; priority: boolean }

interface Item {
  id: number
  uid: number
  source: 'ios' | 'android' | 'test'
  appId: string
  appName: string
  title: string
  subtitle: string
  message: string
  time: number
  receivedAt: number
  category: number
  flags: number
  positiveLabel: string
  negativeLabel: string
  read: boolean
  removedOnPhone: boolean
}

const PIN = '123456'

const SAMPLES: Array<Omit<Item, 'id' | 'uid' | 'time' | 'receivedAt' | 'read' | 'removedOnPhone' | 'source' | 'flags'>> = [
  { appId: 'net.whatsapp.WhatsApp', appName: 'WhatsApp', title: 'Mira', subtitle: '', message: 'Are we still on for climbing at 7? I booked the wall.', category: 4, positiveLabel: 'Reply', negativeLabel: 'Clear' },
  { appId: 'com.apple.MobileSMS', appName: 'Messages', title: 'Dad', subtitle: '', message: 'Landed. Taking the train, home by 9.', category: 4, positiveLabel: '', negativeLabel: 'Clear' },
  { appId: 'com.apple.mobilecal', appName: 'Calendar', title: 'Design review', subtitle: 'in 10 minutes · Room 4', message: 'Relay dashboard v1, bring the wrist prototype.', category: 5, positiveLabel: 'Snooze', negativeLabel: 'Dismiss' },
  { appId: 'com.tinyspeck.chatlyio', appName: 'Slack', title: '#firmware', subtitle: 'Deniz', message: 'OTA build is green on all three boards. Merging after lunch.', category: 6, positiveLabel: '', negativeLabel: '' },
  { appId: 'com.google.Gmail', appName: 'Gmail', title: 'Your order has shipped', subtitle: 'Kestrel Outdoor', message: 'Chalk bag (olive) is on its way. Track your parcel.', category: 6, positiveLabel: 'Archive', negativeLabel: '' },
  { appId: 'com.strava.stravaride', appName: 'Strava', title: 'Ece gave you kudos', subtitle: '', message: 'Morning ride · 34.2 km', category: 9, positiveLabel: '', negativeLabel: '' },
  { appId: 'com.apple.mobilephone', appName: 'Phone', title: 'Missed call', subtitle: '', message: 'Unknown · +49 30 1234 5678', category: 2, positiveLabel: 'Call back', negativeLabel: 'Clear' },
  { appId: 'com.spotify.client', appName: 'Spotify', title: 'New release', subtitle: '', message: 'Floating Points just dropped a new album.', category: 0, positiveLabel: '', negativeLabel: '' },
  { appId: 'ch.threema.iapp', appName: 'Threema', title: 'Ali', subtitle: '', message: 'Sent you a voice message (0:42)', category: 4, positiveLabel: 'Reply', negativeLabel: '' },
  { appId: 'com.ubercab.UberEats', appName: 'Uber Eats', title: 'Your courier is nearby', subtitle: '', message: 'Ahmet is 2 minutes away with your order.', category: 9, positiveLabel: '', negativeLabel: '' }
]

function createState() {
  let seq = 1
  let nextId = 1
  const items: Array<Item & { changed: number }> = []
  const deletedLog: Array<{ id: number; seq: number }> = []
  const rules = new Map<string, Rule>()
  const apps = new Map<string, { appId: string; appName: string; count: number; lastTime: number }>()
  const tokens = new Set<string>()
  let pin = PIN
  let wrong = 0
  let lockedUntil = 0
  let scanStarted = 0
  let setupMode = process.env.RELAY_MOCK_SETUP === '1'
  let peer = { state: 'ready', platform: 'ios' as 'ios' | 'android' | '', peerName: "Mira's iPhone", passkey: '' }
  const settings = {
    deviceName: 'Relay',
    screenTimeoutSec: 8,
    brightness: 70,
    chime: true,
    vibrate: true,
    quietHours: { enabled: true, start: '23:00', end: '07:00' },
    wifiMode: 'always' as 'always' | 'onDemand',
    wifiTimeoutMin: 10,
    historyLimit: 200,
    defaultRule: { mode: 'show', priority: false } as Rule
  }
  const boot = Date.now()

  function add(sample: (typeof SAMPLES)[number], at: number, source: Item['source'] = 'ios'): Item {
    const rule = rules.get(sample.appId) ?? settings.defaultRule
    const id = nextId++
    const item = {
      ...sample,
      id,
      uid: source === 'test' ? 0 : 1000 + id,
      source,
      time: at,
      receivedAt: at,
      flags: 0,
      read: false,
      removedOnPhone: false,
      changed: ++seq
    }
    const app = apps.get(sample.appId) ?? { appId: sample.appId, appName: sample.appName, count: 0, lastTime: 0 }
    app.count++
    app.lastTime = at
    apps.set(sample.appId, app)
    if (rule.mode !== 'mute') {
      items.unshift(item)
      while (items.length > settings.historyLimit) {
        const gone = items.pop()!
        deletedLog.push({ id: gone.id, seq: ++seq })
      }
    }
    return item
  }

  const now = Date.now()
  for (let i = SAMPLES.length - 1; i >= 0; i--) add(SAMPLES[i], now - (i * 17 + 3) * 60_000)
  items.slice(5).forEach((item) => (item.read = true))
  rules.set('com.spotify.client', { mode: 'silent', priority: false })
  rules.set('com.apple.mobilephone', { mode: 'show', priority: true })

  function touch(item: Item & { changed: number }) {
    item.changed = ++seq
  }

  return {
    get seq() {
      return seq
    },
    items,
    deletedLog,
    rules,
    apps,
    tokens,
    settings,
    boot,
    add,
    touch,
    bump: () => ++seq,
    pin: () => pin,
    rotate() {
      pin = String(Math.floor(100000 + Math.random() * 900000))
      tokens.clear()
      console.log(`[relay-mock] new PIN ${pin}`)
    },
    wrong: () => wrong,
    setWrong: (n: number) => (wrong = n),
    lockedUntil: () => lockedUntil,
    lock: () => (lockedUntil = Date.now() + 60_000),
    scanStarted: () => scanStarted,
    startScan: () => (scanStarted = Date.now()),
    setupMode: () => setupMode,
    leaveSetup: () => (setupMode = false),
    enterSetup: () => (setupMode = true),
    peer: () => peer,
    setPeer: (next: typeof peer) => (peer = next)
  }
}

type State = ReturnType<typeof createState>

function send(res: ServerResponse, status: number, body?: unknown) {
  res.statusCode = status
  res.setHeader('Cache-Control', 'no-store')
  if (body === undefined) {
    res.end()
    return
  }
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(body))
}

function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    let raw = ''
    req.on('data', (chunk) => (raw += chunk))
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {})
      } catch {
        resolve({})
      }
    })
  })
}

function clamp(value: unknown, lo: number, hi: number, fallback: number): number {
  const n = Number(value)
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : fallback
}

function appList(state: State) {
  return [...state.apps.values()]
    .sort((a, b) => b.lastTime - a.lastTime)
    .map((app) => ({ ...app, rule: state.rules.get(app.appId) ?? state.settings.defaultRule }))
}

function strip(item: Item & { changed?: number }): Item {
  const { changed: _changed, ...rest } = item
  void _changed
  return rest
}

async function handle(state: State, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://relay.local')
  const path = url.pathname
  const method = req.method ?? 'GET'
  // A device on Wi-Fi answers in a few ms; keep a little latency so loading
  // states are visible.
  await new Promise((r) => setTimeout(r, 40 + Math.random() * 80))

  if (path === '/api/setup' && method === 'GET') {
    if (state.setupMode()) {
      const token = Math.random().toString(36).slice(2)
      state.tokens.add(token)
      return send(res, 200, { setupMode: true, deviceName: state.settings.deviceName, token })
    }
    return send(res, 200, { setupMode: false, deviceName: state.settings.deviceName })
  }
  if (path === '/api/login' && method === 'POST') {
    if (Date.now() < state.lockedUntil()) return send(res, 429, { error: 'Too many tries, wait a minute' })
    const body = await readBody(req)
    if (body.pin !== state.pin()) {
      state.setWrong(state.wrong() + 1)
      if (state.wrong() >= 5) {
        state.setWrong(0)
        state.lock()
        return send(res, 429, { error: 'Too many tries, wait a minute' })
      }
      return send(res, 401, { error: 'Wrong PIN' })
    }
    state.setWrong(0)
    const token = Math.random().toString(36).slice(2) + Date.now().toString(36)
    state.tokens.add(token)
    return send(res, 200, { token })
  }

  const auth = req.headers.authorization ?? ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''
  if (!state.tokens.has(token)) return send(res, 401, { error: 'Sign in again' })

  if (path === '/api/logout' && method === 'POST') {
    state.tokens.delete(token)
    return send(res, 204)
  }
  if (path === '/api/status' && method === 'GET') {
    const peer = state.peer()
    const unread = state.items.filter((item) => !item.read).length
    return send(res, 200, {
      deviceName: state.settings.deviceName,
      firmware: '0.1.0-mock',
      battery: 76,
      charging: false,
      uptimeMs: Date.now() - state.boot + 3 * 3600_000,
      wifi: state.setupMode()
        ? { ssid: 'Relay-4F2A', ip: '192.168.4.1', rssi: 0, mode: 'ap' }
        : { ssid: 'Moonbase', ip: '192.168.1.48', rssi: -58, mode: 'sta' },
      phone: { state: peer.state, platform: peer.platform, peerName: peer.peerName },
      unread,
      total: state.items.length,
      seq: state.seq
    })
  }
  if (path === '/api/notifications' && method === 'GET') {
    const since = Number(url.searchParams.get('since') ?? '')
    const limit = clamp(url.searchParams.get('limit'), 1, 500, 500)
    if (Number.isFinite(since) && url.searchParams.has('since')) {
      const items = state.items.filter((item) => item.changed > since).map(strip)
      const deleted = state.deletedLog.filter((entry) => entry.seq > since).map((entry) => entry.id)
      return send(res, 200, { seq: state.seq, items, deleted })
    }
    return send(res, 200, { seq: state.seq, items: state.items.slice(0, limit).map(strip) })
  }
  if (path === '/api/notifications/read-all' && method === 'POST') {
    for (const item of state.items) if (!item.read) {
      item.read = true
      state.touch(item)
    }
    return send(res, 204)
  }
  if (path === '/api/notifications' && method === 'DELETE') {
    for (const item of state.items) state.deletedLog.push({ id: item.id, seq: state.bump() })
    state.items.length = 0
    return send(res, 204)
  }
  const one = path.match(/^\/api\/notifications\/(\d+)(?:\/(read|action))?$/)
  if (one) {
    const id = Number(one[1])
    const index = state.items.findIndex((item) => item.id === id)
    if (index < 0) return send(res, 404, { error: 'No such notification' })
    const item = state.items[index]
    if (one[2] === 'read' && method === 'POST') {
      item.read = true
      state.touch(item)
      return send(res, 204)
    }
    if (one[2] === 'action' && method === 'POST') {
      if (state.peer().state !== 'ready') return send(res, 409, { error: 'Phone is not connected' })
      const body = await readBody(req)
      console.log(`[relay-mock] action ${body.positive ? 'positive' : 'negative'} on #${id}`)
      item.read = true
      state.touch(item)
      return send(res, 204)
    }
    if (!one[2] && method === 'DELETE') {
      state.items.splice(index, 1)
      state.deletedLog.push({ id, seq: state.bump() })
      return send(res, 204)
    }
  }
  if (path === '/api/apps' && method === 'GET') return send(res, 200, appList(state))
  const appMatch = path.match(/^\/api\/apps\/(.+)$/)
  if (appMatch && method === 'PUT') {
    const appId = decodeURIComponent(appMatch[1])
    const body = await readBody(req)
    const mode = body.mode === 'silent' || body.mode === 'mute' ? body.mode : 'show'
    state.rules.set(appId, { mode, priority: Boolean(body.priority) })
    const info = appList(state).find((app) => app.appId === appId)
    return info ? send(res, 200, info) : send(res, 404, { error: 'Unknown app' })
  }
  if (path === '/api/settings' && method === 'GET') return send(res, 200, state.settings)
  if (path === '/api/settings' && method === 'PUT') {
    const body = await readBody(req)
    const s = state.settings
    if (typeof body.deviceName === 'string' && body.deviceName.trim()) s.deviceName = body.deviceName.trim().slice(0, 20)
    if ('screenTimeoutSec' in body) s.screenTimeoutSec = clamp(body.screenTimeoutSec, 3, 60, s.screenTimeoutSec)
    if ('brightness' in body) s.brightness = clamp(body.brightness, 10, 100, s.brightness)
    if ('chime' in body) s.chime = Boolean(body.chime)
    if ('vibrate' in body) s.vibrate = Boolean(body.vibrate)
    if (body.quietHours && typeof body.quietHours === 'object') Object.assign(s.quietHours, body.quietHours)
    if (body.wifiMode === 'always' || body.wifiMode === 'onDemand') s.wifiMode = body.wifiMode
    if ('wifiTimeoutMin' in body) s.wifiTimeoutMin = clamp(body.wifiTimeoutMin, 1, 60, s.wifiTimeoutMin)
    if ('historyLimit' in body) s.historyLimit = clamp(body.historyLimit, 50, 500, s.historyLimit)
    if (body.defaultRule && typeof body.defaultRule === 'object') Object.assign(s.defaultRule, body.defaultRule)
    return send(res, 200, s)
  }
  if (path === '/api/phone' && method === 'GET') return send(res, 200, state.peer())
  if (path === '/api/phone/forget' && method === 'POST') {
    state.setPeer({ state: 'advertising', platform: '', peerName: '', passkey: '' })
    // A phone shows up to pair again a little later.
    setTimeout(() => state.setPeer({ state: 'pairing', platform: 'ios', peerName: '', passkey: '482913' }), 6000)
    setTimeout(() => state.setPeer({ state: 'ready', platform: 'ios', peerName: "Mira's iPhone", passkey: '' }), 16000)
    return send(res, 204)
  }
  if (path === '/api/wifi/scan' && method === 'GET') {
    if (!state.scanStarted() || Date.now() - state.scanStarted() > 15000) state.startScan()
    const scanning = Date.now() - state.scanStarted() < 2500
    return send(res, 200, {
      scanning,
      networks: scanning
        ? [{ ssid: 'Moonbase', rssi: -52, secured: true }]
        : [
            { ssid: 'Moonbase', rssi: -52, secured: true },
            { ssid: 'Moonbase-5G', rssi: -61, secured: true },
            { ssid: 'FRITZ!Box 7590 KQ', rssi: -70, secured: true },
            { ssid: 'Café Kanal', rssi: -78, secured: false },
            { ssid: 'DIRECT-7C-HP OfficeJet', rssi: -84, secured: true }
          ]
    })
  }
  if (path === '/api/wifi' && method === 'POST') {
    const body = await readBody(req)
    if (typeof body.ssid !== 'string' || !body.ssid) return send(res, 400, { error: 'Pick a network' })
    setTimeout(() => state.leaveSetup(), 3000)
    return send(res, 202)
  }
  if (path === '/api/test' && method === 'POST') {
    const body = await readBody(req)
    const item = state.add(
      {
        appId: 'relay.test',
        appName: 'Relay',
        title: typeof body.title === 'string' && body.title ? body.title : 'Test notification',
        subtitle: '',
        message: typeof body.message === 'string' ? body.message : '',
        category: 0,
        positiveLabel: '',
        negativeLabel: ''
      },
      Date.now(),
      'test'
    )
    return send(res, 200, strip(item))
  }
  if (path === '/api/pin/rotate' && method === 'POST') {
    state.rotate()
    return send(res, 204)
  }
  return send(res, 404, { error: 'Not found' })
}

export function relayMockApi(): Plugin {
  const state = createState()
  let feeder: NodeJS.Timeout | undefined
  const mount = (middlewares: { use: (fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void }) => {
    middlewares.use((req, res, next) => {
      // Dev switch: POST /__mock/setup puts the mock back into first-boot setup.
      if (req.url === '/__mock/setup' && req.method === 'POST') {
        state.enterSetup()
        return send(res, 204)
      }
      if (!req.url?.startsWith('/api/')) return next()
      handle(state, req, res).catch((error: unknown) => send(res, 500, { error: String(error) }))
    })
    // A fresh notification every 9-16 s keeps the live feed alive.
    if (!feeder && process.env.RELAY_MOCK_FEED !== '0') {
      const tick = () => {
        state.add(SAMPLES[Math.floor(Math.random() * SAMPLES.length)], Date.now())
        feeder = setTimeout(tick, 9000 + Math.random() * 7000)
      }
      feeder = setTimeout(tick, 9000)
    }
    console.log(`[relay-mock] API mounted, PIN ${state.pin()}${state.setupMode() ? ' (setup mode)' : ''}`)
  }
  return {
    name: 'relay-mock-api',
    configureServer(server) {
      mount(server.middlewares)
    },
    configurePreviewServer(server) {
      mount(server.middlewares)
    }
  }
}
