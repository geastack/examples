import {
  Cryptography,
  Display,
  Files,
  http,
  readCacheFile,
  WiFi,
  writeCacheFile,
  type HttpReply,
  type IncomingMessage,
} from '@geastack/core'
import { indexed, minutes, nextPhoto, photoPath, slots, validFrame } from './album'
import { frame } from '../stores/FrameStore'
import page from '../portal.generated.html?raw'
function credentials() {
  const path = '/storage/photo-frame.key'
  if (!Files.exists(path)) Files.rename('/storage/er2-frame.key', path)
  let bytes = readCacheFile(path)
  if (bytes.length !== 12) {
    bytes = Cryptography.randomBytes(12)
    if (bytes.length !== 12) return
    writeCacheFile(path, bytes)
  }
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  for (let i = 0; i < bytes.length; i++) frame.password += alphabet.charAt(bytes[i] % 32)
  frame.network = 'Frame-' + WiFi.accessPointMac().replaceAll(':', '').slice(-4)
}

function slotOf(path: string): number {
  for (let i = 0; i < slots; i++) if (path === '/photo/' + i) return i
  return -1
}

export function reply(req: IncomingMessage): HttpReply {
  const { current, setup, ready, network } = frame
  const i = slotOf(req.path)
  if (req.method === 'GET') {
    if (req.path === '/') return { contentType: 'text/html; charset=utf-8', body: page }
    if (req.path === '/album') {
      return {
        contentType: 'application/json',
        body: JSON.stringify({
          minutes,
          current,
          setup,
          ready,
          network,
          width: Display.width,
          height: Display.height,
          cornerRadius: Display.cornerRadius,
          refreshTime: Display.refreshTime,
          palette: Display.palette,
        }),
      }
    }
    if (i >= 0) {
      if (!minutes[i]) return { status: 404, body: 'Empty slot' }
      return { contentType: indexed ? 'image/png' : 'image/jpeg', file: photoPath(i) }
    }
    return { status: 404, body: 'Not found' }
  }
  if (!ready) return { status: 503, body: 'Insert a writable microSD card and restart.' }
  if (req.method === 'POST' && req.path === '/play') {
    const first = nextPhoto(-1)
    if (first < 0) return { status: 400, body: 'Add a photo first.' }
    frame.start(first)
  } else if (req.method === 'POST' && req.path === '/setup') {
    frame.showCode()
  } else if (i >= 0 && req.method === 'POST') {
    const duration = Number(req.query)
    if (
      !(duration >= 1 && duration <= 15 && duration === Math.floor(duration)) ||
      !validFrame(req.body)
    )
      return { status: 400, body: 'Invalid photo or duration.' }

    if (!frame.save(i, req.body, duration))
      return { status: 500, body: 'Could not save photo to microSD.' }
  } else if (i >= 0 && req.method === 'DELETE') {
    if (!frame.remove(i)) return { status: 409, body: 'Could not remove photo.' }
  } else return { status: 404, body: 'Unknown action.' }
  return { body: 'OK' }
}

export function startServer() {
  credentials()
  if (!frame.password || !WiFi.startAccessPoint(frame.network, frame.password))
    frame.problem = 'Wi-Fi unavailable'
  else {
    const server = http.createServer(reply)
    if (!server.listen(80)) frame.problem = 'Server unavailable'
    else console.log('Frame HTTP ' + server.id())
  }
}
