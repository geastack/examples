import { Store, type VirtualListElement } from '@geastack/core'
import { ITEM_COUNT, ITEM_HEIGHT, LIST_H } from '../constants'

export class VirtualScrollStore extends Store {
  mixed = false

  toggleView() {
    this.mixed = !this.mixed
    this.init()
    if (!this.mixed) this.track()
  }

  scrollTop = 0
  velocityPxPerSecond = 0
  speedText = '0 px/s'
  scrollText = '0 px'
  windowText = '1-4 / 5000'
  directionText = 'idle'
  progressText = '0%'
  // Plain string (set in refreshLabels) so the compiler types it as a string
  // field with a reader and the template fast-path can bind it — a template
  // literal initializer here would type it as gea_cpp_value and break lowering.
  scaleText = ''

  private lastFrameMs = 0
  private lastHudUpdateMs = 0
  private nativeList: VirtualListElement | null = null
  private tracking = false
  // Only the HUD and pixel label need this measurement. Native layout owns recycling.
  rowHeight = ITEM_HEIGHT

  init() {
    this.scrollTop = 0
    this.velocityPxPerSecond = 0
    this.lastFrameMs = 0
    this.lastHudUpdateMs = 0
    this.nativeList = null
    this.tracking = false
    this.refreshLabels()
  }

  track() {
    if (this.tracking) return
    this.tracking = true
    requestAnimationFrame((timestampMs) => this.trackFrame(timestampMs))
  }

  private trackFrame(timestampMs: number) {
    if (!this.tracking) return
    if (this.tick(timestampMs)) {
      requestAnimationFrame((nextTimestampMs) => this.trackFrame(nextTimestampMs))
    } else {
      this.tracking = false
    }
  }

  tick(timestampMs: number): boolean {
    if (this.lastFrameMs === 0) {
      this.lastFrameMs = timestampMs
      this.readNativeScroll()
      this.refreshLabels()
      this.lastHudUpdateMs = timestampMs
      return true
    }

    let dt = timestampMs - this.lastFrameMs
    if (dt < 0) dt = 0
    if (dt > 100) dt = 100
    this.lastFrameMs = timestampMs

    const previousScrollTop = this.scrollTop
    const wasMoving = this.velocityPxPerSecond !== 0
    this.readNativeScroll()

    let measuredVelocity = 0
    if (dt > 0) {
      measuredVelocity = ((this.scrollTop - previousScrollTop) * 1000) / dt
    }

    if (measuredVelocity > 0 || measuredVelocity < 0) {
      this.velocityPxPerSecond = this.velocityPxPerSecond * 0.72 + measuredVelocity * 0.28
    } else {
      this.velocityPxPerSecond = this.velocityPxPerSecond * 0.92
    }
    if (this.velocityPxPerSecond < 8 && this.velocityPxPerSecond > -8) {
      this.velocityPxPerSecond = 0
    }

    const isMoving = this.velocityPxPerSecond !== 0
    const scrollChanged = this.scrollTop !== previousScrollTop
    const hudUpdateDue = timestampMs - this.lastHudUpdateMs >= 100
    // Throttle the HUD label refresh to ~10 Hz while moving (hudUpdateDue) plus
    // a final update on settle. The speed/scrolled readouts change digit count
    // every frame, and re-laying-out that variable-width text fails
    // layoutUnchanged() — refreshing it per-frame would force a full layout each
    // frame and drop the scroll to ~20 fps.
    if (wasMoving !== isMoving || hudUpdateDue || (scrollChanged && !isMoving)) {
      this.refreshLabels()
      this.lastHudUpdateMs = timestampMs
    }
    return isMoving || scrollChanged
  }

  private readNativeScroll() {
    if (!this.nativeList) {
      this.nativeList = document.getElementById('native-virtual-list') as VirtualListElement | null
    }
    if (!this.nativeList) return

    // Take the row height the element actually rendered (its first slot's CSS
    // layout height). Falls back to ITEM_HEIGHT only until the first layout.
    const measured = this.nativeList.rowHeight
    if (measured > 0) this.rowHeight = measured
    let maxScroll = ITEM_COUNT * this.rowHeight - LIST_H
    if (maxScroll < 0) maxScroll = 0

    let next = this.nativeList.scrollTop
    if (next < 0) next = 0
    if (next > maxScroll) next = maxScroll
    this.scrollTop = next
  }

  private refreshLabels() {
    const signedVelocity = Math.floor(this.velocityPxPerSecond)
    const rowH = this.rowHeight
    let maxScroll = ITEM_COUNT * rowH - LIST_H
    if (maxScroll < 1) maxScroll = 1
    // ceil(LIST_H / rowH) without Math.ceil (integer ceiling via floor).
    let visibleRows = Math.floor((LIST_H + rowH - 1) / rowH)
    if (visibleRows < 1) visibleRows = 1
    const firstItem = Math.floor(this.scrollTop / rowH) + 1
    let lastItem = firstItem + visibleRows - 1
    if (lastItem > ITEM_COUNT) lastItem = ITEM_COUNT
    const progress = Math.floor((this.scrollTop * 100) / maxScroll)
    const scrolled = Math.floor(this.scrollTop)
    const totalItems = '5000'

    const speedText = `${signedVelocity} px/s`
    const scrollText = `${scrolled} px`
    const windowText = `${firstItem}-${lastItem} / ${totalItems}`
    const progressText = `${progress}%`
    let directionText = 'idle'
    if (signedVelocity > 0) directionText = 'down'
    else if (signedVelocity < 0) directionText = 'up'

    const scaleText = `${ITEM_COUNT} rows x ${rowH} px = ${ITEM_COUNT * rowH} px`

    if (this.speedText !== speedText) this.speedText = speedText
    if (this.scrollText !== scrollText) this.scrollText = scrollText
    if (this.windowText !== windowText) this.windowText = windowText
    if (this.progressText !== progressText) this.progressText = progressText
    if (this.directionText !== directionText) this.directionText = directionText
    if (this.scaleText !== scaleText) this.scaleText = scaleText
  }
}

export const scrollProbe = new VirtualScrollStore()
