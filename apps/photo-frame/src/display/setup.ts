import { Display, type CanvasRenderingContext2D } from '@geastack/core'
import { encodeQr, qrRuns } from '../../../notification-center/relay/lib/qr'
import { frame } from '../stores/FrameStore'
function label(ctx: CanvasRenderingContext2D, text: string, y: number, size: number) {
  ctx.font = size + 'px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, Display.width / 2, y)
}

export function drawCode(ctx: CanvasRenderingContext2D) {
  const { network, password, ready, problem } = frame
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, Display.width, Display.height)
  ctx.fillStyle = '#000000'
  const center = Display.width / 2
  const y = Display.height / 2
  const size = Math.min(Display.width, Display.height)
  const side = Math.floor(Math.min(Display.width * 0.375, Display.height * 0.4))
  const offset = Math.floor(Display.width * 0.225)
  const scale = Math.max(0.5, size / 400)
  if (problem) {
    label(ctx, problem, y, Math.round(21 * scale))
    return
  }
  label(ctx, network, y * 0.26, Math.round(23 * scale))
  ctx.font = Math.round(17 * scale) + 'px sans-serif'
  ctx.fillText('1. Wi-Fi', center - offset, y * 0.485)
  ctx.fillText('2. Photos', center + offset, y * 0.485)
  qr(ctx, 'WIFI:T:WPA;S:' + network + ';P:' + password + ';;', center - offset, side)
  qr(ctx, 'http://192.168.4.1/', center + offset, side)
  label(ctx, ready ? '192.168.4.1' : 'No microSD', y * 1.55, Math.round(21 * scale))
  label(ctx, password, y * 1.725, Math.round(16 * scale))
}

function qr(ctx: CanvasRenderingContext2D, payload: string, center: number, side: number) {
  const bytes = new Uint8Array(payload.length)
  for (let n = 0; n < payload.length; n++) bytes[n] = payload.charCodeAt(n)
  const matrix = encodeQr(bytes)
  const scale = Math.max(1, Math.floor(side / matrix.size))
  const left = center - Math.floor((matrix.size * scale) / 2)
  const top = Display.height / 2 - Math.floor((matrix.size * scale) / 2)
  for (const run of qrRuns(matrix))
    ctx.fillRect(left + run.x * scale, top + run.y * scale, run.w * scale, scale)
}
