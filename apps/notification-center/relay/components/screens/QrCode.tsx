import { Component, type GeaCanvasElement } from '@geastack/core'
import type { QrRun } from '../../lib/qr'

export const QR_QUIET = 4

// Whole pixels per module, so every module edge lands on a pixel and phones
// scan it cleanly; never below 3 px.
function modulePx(size: number, fit: number): number {
  return Math.max(3, Math.floor(fit / (size + QR_QUIET * 2)))
}

type QrProps = { runs: QrRun[]; size: number; fit: number }

// A QR code painted onto one canvas, scaled to the largest whole module size
// that fits in `fit` pixels. One element, not one per dark run: a Wi-Fi QR is a
// couple of hundred runs, which as elements filled the node pool and left the
// next screen undrawn.
export class QrCode extends Component<GeaCanvasElement, QrProps> {
  drawnRuns: QrRun[] | null = null
  drawnPx = 0
  runs: QrRun[] = []
  px = 3
  side = 0

  template({ runs, size, fit }: QrProps) {
    this.runs = runs
    this.px = modulePx(size, fit)
    const side = (size + QR_QUIET * 2) * this.px
    this.side = side
    return <canvas class="qr" width={side} height={side} style={{ width: side, height: side }} />
  }

  onAfterRender() {
    const el = this.el
    if (!el) return
    const runs = this.runs
    const px = this.px
    if (this.drawnRuns === runs && this.drawnPx === px) return
    this.drawnRuns = runs
    this.drawnPx = px
    const side = this.side
    const ctx = el.getContext('2d')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, side, side)
    ctx.fillStyle = '#000000'
    for (const run of runs) {
      ctx.fillRect((run.x + QR_QUIET) * px, (run.y + QR_QUIET) * px, run.w * px, px)
    }
  }
}
