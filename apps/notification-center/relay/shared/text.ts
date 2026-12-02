// String, byte and time helpers shared by the store, the HTTP layer and the
// screens. Plain functions over plain values so they lower to native code.

export function utf8Encode(text: string): Uint8Array {
  let size = 0
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    if (c < 0x80) size += 1
    else if (c < 0x800) size += 2
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length) {
      size += 4
      i++
    } else size += 3
  }
  const out = new Uint8Array(size)
  let o = 0
  for (let i = 0; i < text.length; i++) {
    let c = text.charCodeAt(i)
    if (c < 0x80) {
      out[o++] = c
    } else if (c < 0x800) {
      out[o++] = 0xc0 | (c >> 6)
      out[o++] = 0x80 | (c & 63)
    } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length) {
      const low = text.charCodeAt(i + 1)
      i++
      c = 0x10000 + ((c - 0xd800) << 10) + (low - 0xdc00)
      out[o++] = 0xf0 | (c >> 18)
      out[o++] = 0x80 | ((c >> 12) & 63)
      out[o++] = 0x80 | ((c >> 6) & 63)
      out[o++] = 0x80 | (c & 63)
    } else {
      out[o++] = 0xe0 | (c >> 12)
      out[o++] = 0x80 | ((c >> 6) & 63)
      out[o++] = 0x80 | (c & 63)
    }
  }
  return out
}

// Decodes bytes[start, end) as UTF-8. Malformed sequences become U+FFFD.
export function utf8DecodeRange(bytes: Uint8Array, start: number, end: number): string {
  let out = ''
  let i = start
  while (i < end) {
    const b0: number = bytes[i]
    if (b0 < 0x80) {
      out += String.fromCharCode(b0)
      i += 1
      continue
    }
    let need = 0
    let cp = 0
    if (b0 >= 0xc2 && b0 <= 0xdf) {
      need = 1
      cp = b0 & 31
    } else if (b0 >= 0xe0 && b0 <= 0xef) {
      need = 2
      cp = b0 & 15
    } else if (b0 >= 0xf0 && b0 <= 0xf4) {
      need = 3
      cp = b0 & 7
    } else {
      out += '�'
      i += 1
      continue
    }
    if (i + need >= end) {
      out += '�'
      i += 1
      continue
    }
    let ok = true
    for (let k = 1; k <= need; k++) {
      const b: number = bytes[i + k]
      if ((b & 0xc0) != 0x80) {
        ok = false
        break
      }
      cp = (cp << 6) | (b & 63)
    }
    if (!ok) {
      out += '�'
      i += 1
      continue
    }
    i += need + 1
    if (cp >= 0x10000) {
      const v = cp - 0x10000
      out += String.fromCharCode(0xd800 + (v >> 10), 0xdc00 + (v & 1023))
    } else {
      out += String.fromCharCode(cp)
    }
  }
  return out
}

export function utf8Decode(bytes: Uint8Array): string {
  return utf8DecodeRange(bytes, 0, bytes.length)
}

export function clamp(value: number, low: number, high: number): number {
  if (!(value >= low)) return low
  if (value > high) return high
  return value
}

export function pad2(value: number): string {
  return value < 10 ? '0' + value : '' + value
}

// "HH:MM" -> minutes after midnight, or -1 when malformed.
export function parseClock(text: string): number {
  if (text.length != 5 || text.charAt(2) != ':') return -1
  const h = digitsValue(text.substring(0, 2))
  const m = digitsValue(text.substring(3, 5))
  if (h < 0 || m < 0 || h > 23 || m > 59) return -1
  return h * 60 + m
}

// Non-negative integer from a string of ASCII digits, -1 otherwise.
export function digitsValue(text: string): number {
  if (text.length == 0) return -1
  let value = 0
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    if (c < 48 || c > 57) return -1
    value = value * 10 + (c - 48)
  }
  return value
}

// Minutes after midnight of an epoch-ms wall-clock value (taken as local time).
export function minuteOfDay(localMs: number): number {
  const minutes = Math.floor(localMs / 60000)
  const day = minutes % 1440
  return day < 0 ? day + 1440 : day
}

export function clockText(localMs: number): string {
  const m = minuteOfDay(localMs)
  return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60)
}

export function relativeTime(thenMs: number, nowMs: number): string {
  if (!(thenMs > 0)) return ''
  const delta = Math.floor((nowMs - thenMs) / 1000)
  if (delta < 45) return 'now'
  const minutes = Math.floor((delta + 30) / 60)
  if (minutes < 60) return minutes + 'm'
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return hours + 'h'
  const days = Math.floor(hours / 24)
  return days + 'd'
}

// FNV-1a over the UTF-16 code units: stable across boots and platforms.
// `^` yields a signed 32-bit value, so every step is brought back to unsigned
// with `>>> 0`; without it the hash went negative and avatarColor indexed the
// palette with a negative number, which aborts on the board. Math.imul keeps
// the multiply exact (a plain product passes 2^53).
export function hashString(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h = (h ^ text.charCodeAt(i)) >>> 0
    h = Math.imul(h, 16777619) >>> 0
  }
  return h
}

const AVATAR_COLORS: string[] = [
  '#ef4444', '#f97316', '#f59e0b', '#84cc16', '#22c55e', '#14b8a6',
  '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6', '#d946ef', '#ec4899'
]

export function avatarColor(appId: string): string {
  return AVATAR_COLORS[hashString(appId) % AVATAR_COLORS.length]
}

export function initialOf(name: string): string {
  for (let i = 0; i < name.length; i++) {
    const ch = name.charAt(i)
    if (ch != ' ') return ch.toUpperCase()
  }
  return '?'
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text
  return text.substring(0, max - 1) + '…'
}

// Characters the screen has no glyph for: invisible direction and joiner
// marks (WhatsApp prefixes its name with one), variation selectors, emoji
// (UTF-16 surrogate pairs or whole code points) and the symbol/dingbat blocks
// emoji also live in (U+2764 heart); each would draw as `?`.
function undrawable(code: number): boolean {
  return (
    (code >= 0x200b && code <= 0x200f) ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069) ||
    code == 0xfeff ||
    code == 0xfe0e ||
    code == 0xfe0f ||
    code == 0x200d ||
    (code >= 0x2600 && code <= 0x27bf) ||
    (code >= 0x2b00 && code <= 0x2bff) ||
    (code >= 0x2300 && code <= 0x23ff) ||
    (code >= 0xd800 && code <= 0xdfff) ||
    code > 0xffff
  )
}

// Text as the screen can draw it; line breaks kept.
export function drawable(text: string): string {
  let out = ''
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    if (undrawable(code)) continue
    // iOS puts no-break spaces in times ("6:30 PM"); the fonts have none.
    out += code == 0xa0 || code == 0x202f ? ' ' : text.charAt(i)
  }
  return out.trim()
}

// Drawable text on one line.
export function oneLine(text: string): string {
  const clean = drawable(text)
  let out = ''
  for (let i = 0; i < clean.length; i++) {
    const ch = clean.charAt(i)
    out += ch == '\n' || ch == '\r' || ch == '\t' ? ' ' : ch
  }
  return out
}

export function escapeHtml(value: string): string {
  let out = ''
  for (let i = 0; i < value.length; i++) {
    const ch = value.charAt(i)
    if (ch == '&') out += '&amp;'
    else if (ch == '<') out += '&lt;'
    else if (ch == '>') out += '&gt;'
    else if (ch == '"') out += '&quot;'
    else out += ch
  }
  return out
}

// Value of `key` in an "a=1&b=2" query, '' when absent.
export function queryValue(query: string, key: string): string {
  const parts = query.split('&')
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    const eq = part.indexOf('=')
    const name = eq < 0 ? part : part.substring(0, eq)
    if (name == key) return eq < 0 ? '' : decodeURIComponent(part.substring(eq + 1))
  }
  return ''
}

const HEX = '0123456789abcdef'

export function hexOf(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i++) {
    const b: number = bytes[i]
    out += HEX.charAt(b >> 4) + HEX.charAt(b & 15)
  }
  return out
}
