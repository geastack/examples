import { Profiler, Store } from '@geastack/core'
import { elapsedText } from '../../lib/model'
import { FactorySpring } from '../app_watch_face/view/animation'

class ButtonMotion {
  private spring = new FactorySpring(0.3, 0.5)
  private returning = false

  reset(now: number) {
    this.returning = false
    this.spring.teleport(0, now)
  }

  press(pressed: boolean, now: number) {
    // Both edges can arrive before a single frame is drawn. Only defer
    // the visual return, never the action associated with the release.
    if (pressed) {
      this.returning = false
      this.spring.move(1, now)
    } else if (this.spring.target === 1) {
      if (this.spring.value >= 0.8) {
        this.spring.move(0, now)
      } else {
        this.returning = true
      }
    }
  }

  update(now: number) {
    const value = this.spring.update(now)

    if (this.returning && value >= 0.8) {
      this.returning = false
      this.spring.move(0, now)
    }

    return value
  }
}

const swLeftPress = new ButtonMotion()
const swRightPress = new ButtonMotion()

export class StopwatchStore extends Store {
  swLeftX = 0
  swLeftY = 0
  swRightX = 0
  swRightY = 0
  swState = 0
  swStart = 0
  swAccumulated = 0
  elapsed = 'OO:OO:OO.OO'
  laps: { id: number; text: string }[] = []

  // Alternate two six-row blocks. Each is taller than the viewport, so
  // crossing a block boundary recycles only the offscreen block.
  lapLabels = ''
  lapTimes = ''
  lapTop = 16
  oddLapLabels = ''
  oddLapTimes = ''
  oddLapTop = 304
  lapHeight = 0
  emptyLabel = '-.-'
  private firstBlock = 0

  showLaps(scrollTop: number) {
    const first = Math.max(0, Math.floor((scrollTop - 16) / 288))

    if (first !== this.firstBlock) {
      this.firstBlock = first
      this.refreshLaps()
    }
  }

  private refreshLaps() {
    this.lapHeight = this.laps.length * 48
    this.emptyLabel = this.laps.length === 0 ? '-.-' : ''
    this.fillBlock(this.firstBlock)
    this.fillBlock(this.firstBlock + 1)
  }

  private fillBlock(block: number) {
    const first = block * 6
    const top = 16 + first * 48
    let labels = ''
    let times = ''
    const end = Math.min(first + 6, this.laps.length)

    for (let i = first; i < end; i++) {
      const lap = this.laps[i]
      const separator = i === first ? '' : '\n'

      labels += separator + 'LAP ' + lap.id
      times += separator + lap.text
    }

    if (block % 2 === 0) {
      this.lapTop = top
      this.lapLabels = labels
      this.lapTimes = times
    } else {
      this.oddLapTop = top
      this.oddLapLabels = labels
      this.oddLapTimes = times
    }
  }

  right() {
    const timestamp = Profiler.nowUs() / 1000

    if (this.swState === 1) {
      this.swAccumulated += timestamp - this.swStart
      this.swState = 2
      this.elapsed = elapsedText(this.swAccumulated)
    } else {
      this.swStart = timestamp
      this.swState = 1
    }
  }

  left() {
    if (this.swState === 1) {
      this.laps.unshift({
        id: this.laps.length + 1,
        text: elapsedText(this.swAccumulated + Profiler.nowUs() / 1000 - this.swStart),
      })
      this.refreshLaps()
    } else if (this.swState === 2) {
      this.reset()
    }
  }

  enter(timestamp: number) {
    this.firstBlock = 0
    this.refreshLaps()
    swLeftPress.reset(timestamp)
    swRightPress.reset(timestamp)
    this.swLeftX = 0
    this.swLeftY = 0
    this.swRightX = 0
    this.swRightY = 0
  }

  reset() {
    this.swState = 0
    this.swAccumulated = 0
    this.laps = []
    this.firstBlock = 0
    this.refreshLaps()
    this.elapsed = 'OO:OO:OO.OO'
  }

  press(code: number, pressed: boolean, timestamp: number) {
    if (code === 37) {
      swLeftPress.press(pressed, timestamp)
    } else {
      swRightPress.press(pressed, timestamp)
    }
  }

  tick(timestamp: number, active: boolean) {
    if (active) {
      const left = swLeftPress.update(timestamp)

      const right = swRightPress.update(timestamp)

      this.swLeftX = left * 8

      this.swLeftY = left * 8

      this.swRightX = right * -8

      this.swRightY = right * 8
    }

    if (this.swState === 1) {
      this.elapsed = elapsedText(this.swAccumulated + Profiler.nowUs() / 1000 - this.swStart)
    }
  }
}

export const stopwatch = new StopwatchStore()
