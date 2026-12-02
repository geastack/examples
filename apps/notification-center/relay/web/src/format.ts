export function ago(time: number, now = Date.now()): string {
  if (!time) return 'never'
  const s = Math.max(0, Math.round((now - time) / 1000))
  if (s < 45) return 'now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m}m`
  const h = Math.round(m / 60)
  if (h < 24) return `${h}h`
  const d = Math.round(h / 24)
  if (d < 7) return `${d}d`
  return new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function seen(time: number, now = Date.now()): string {
  const short = ago(time, now)
  if (short === 'never' || short === 'now') return short === 'now' ? 'just now' : 'never'
  return /\d$/.test(short) ? short : `${short} ago`
}

export function clock(time: number): string {
  return new Date(time).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}

export function uptime(ms: number): string {
  const m = Math.floor(ms / 60000)
  const h = Math.floor(m / 60)
  const d = Math.floor(h / 24)
  if (d > 0) return `${d}d ${h % 24}h`
  if (h > 0) return `${h}h ${m % 60}m`
  return `${m}m`
}

// A stable hue per app, so the same app always wears the same tile.
export function hue(appId: string): number {
  let h = 2166136261
  for (let i = 0; i < appId.length; i++) {
    h ^= appId.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return Math.abs(h) % 360
}

export function initial(name: string): string {
  const trimmed = name.trim()
  return trimmed ? trimmed[0].toUpperCase() : '•'
}

export function tileStyle(appId: string): { background: string } {
  return { background: `oklch(var(--tile-l) var(--tile-c) ${hue(appId)})` }
}

export function signalBars(rssi: number): number {
  if (!rssi) return 0
  if (rssi >= -55) return 4
  if (rssi >= -65) return 3
  if (rssi >= -75) return 2
  return 1
}

// PhoneLink.state(): "unsupported", "off", "advertising", "pairing",
// "connected" (link up, not yet streaming) or "ready".
export function phoneLabel(state: string): string {
  switch (state) {
    case 'ready':
      return 'Linked'
    case 'connected':
      return 'Connecting'
    case 'advertising':
      return 'Waiting for phone'
    case 'pairing':
      return 'Pairing'
    case 'off':
      return 'Bluetooth off'
    case 'unsupported':
      return 'No Bluetooth'
    case '':
      return 'No phone'
    default:
      return state.charAt(0).toUpperCase() + state.slice(1)
  }
}

export function isLinked(state: string): boolean {
  return state === 'ready' || state === 'connected'
}
