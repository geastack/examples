import {
  Accelerometer,
  Clock,
  Profiler,
  type CanvasRenderingContext2D,
  type MessageEvent,
  type Worker,
} from '@geastack/core'
import { Face, glyphRows, glyphTop, size } from './face'
import { Hours } from './hours'
import { Lens, minuteAt, momentAt, nameAt, pictureWords, pictures } from './lens'
import { Shade } from './shade'
import { Speaker } from './speaker'
import { frameWords, maxLaid, sunBytes, taps } from './water'

// Lends the worker the tables that rows of the picture are shaded with, and asks
// it for `rows` of them with this frame. `oceanReclaim` ends that: once it
// returns, the worker has let go of them. By hand, in native/ocean_native.h.
declare function oceanLend(shade: Shade, frame: Int32Array, rows: i32): i32
declare function oceanReclaim(): i32
// Whether the processor is the one that the hand-written passes are for.
declare function oceanReady(): i32

class Ocean {
  ctx: CanvasRenderingContext2D
  worker: Worker
  // What paints here, unless the worker does.
  hours: Hours | null = null
  shade: Shade | null = null
  // Fits the pictures of the worker to a display of another width.
  lens: Lens | null = window.innerWidth === size ? null : new Lens(window.innerWidth)
  speaker = new Speaker()
  // Three frames go round: one on show, the others with the worker or waiting.
  shown: Int32Array<ArrayBuffer> | null = null
  // The picture before the one on show, where the worker paints.
  older: Int32Array<ArrayBuffer> | null = null
  waiting: Int32Array<ArrayBuffer>[] = []
  strikes = new Int32Array(taps * 3)
  struck: i32 = 0
  held = false
  // When the finger that rests on the glass came down. Once it has rested for
  // long enough the water changes over to its other engine. The face says which
  // one that is.
  resting = 0
  native = false
  // How many rows of the picture the worker shades ahead, so that neither core
  // waits for the other: how much longer this one takes over a picture, smoothed,
  // and for how many pictures to leave the number as it is.
  ahead: i32 = 0
  behind = 0
  settle: i32 = 0
  lean = 0
  // What is left of the last turns of a rotary: it pushes as a tilt does.
  push = 0
  lastX = 0
  lastY = 0
  drawn = 0
  // How long a frame takes, smoothed, in microseconds.
  span = 33333
  started = 0
  frames = 0
  solveUs = 0
  opticsUs = 0
  aheadUs = 0
  paintUs = 0
  presentUs = 0

  constructor(ctx: CanvasRenderingContext2D) {
    this.ctx = ctx
    const worker =
      this.lens === null
        ? new Worker(new URL('./water.worker.ts', import.meta.url), {
            type: 'module',
            name: 'ocean',
          })
        : new Worker(new URL('./scene.worker.ts', import.meta.url), {
            type: 'module',
            name: 'ocean',
          })

    this.worker = worker
    worker.onmessage = (event: MessageEvent) => this.accept(event)
    worker.onerror = (e) => console.log('Ocean worker ' + e.message)
    if (this.lens === null) {
      const hours = new Hours(new Face())

      this.hours = hours
      this.tell(hours, Clock.epochMs())
    }

    for (let i: i32 = 0; i < (this.lens === null ? 3 : pictures); i++) {
      const frame = new Int32Array(this.lens === null ? frameWords : pictureWords)

      if (this.lens !== null) {
        frame[nameAt] = i
      }

      this.send(frame)
    }
  }

  // Brings the numerals up to date.
  tell(hours: Hours, now: number) {
    if (hours.tell(now)) {
      const shown = hours.face.shown
      const wall = shown.glyph.slice(glyphTop * 256, (glyphTop + glyphRows) * 256)
      const sun = shown.sun.slice(0, sunBytes)

      this.worker.postMessage(wall.buffer, [wall.buffer])
      this.worker.postMessage(sun.buffer, [sun.buffer])
    }
  }

  send(frame: Int32Array<ArrayBuffer>) {
    frame[0] = this.struck
    // The worker adds how the watch is held: asking the sensor takes a while.
    frame[1] = (this.lean + this.push) * 65536
    this.push *= Math.exp(this.span * -0.0000025)
    frame[2] = 65536
    for (let i: i32 = 0; i < this.struck * 3; i++) {
      frame[3 + i] = this.strikes[i]
    }

    this.struck = 0
    // The water moves as far as the clock does, within what it stays calm at.
    frame[27] = Math.max(1, Math.min(3, this.span * 0.00006)) * 256
    frame[28] = this.native ? 1 : 0
    frame[29] = 0
    if (this.native && this.shade !== null) {
      oceanLend(this.shade, frame, this.ahead)
    }

    if (this.lens !== null) {
      const now = Clock.epochMs()

      frame[minuteAt] = Math.floor(now / 60000)
      frame[momentAt] = Math.floor(now % 60000)
    }

    this.worker.postMessage(frame.buffer, [frame.buffer])
  }

  // `mine` and `theirs` are how long either core took over a picture, in
  // microseconds. A row takes about 250 on either side, and a few pictures go by
  // before a change shows.
  balance(mine: number, theirs: number) {
    this.behind += (mine - theirs - this.behind) * 0.2
    if (this.settle > 0) {
      this.settle--
    } else if (this.behind > 400 && this.ahead < maxLaid) {
      this.ahead++
      this.settle = 6
    } else if (this.behind < -400 && this.ahead > 0) {
      this.ahead--
      this.settle = 6
    }
  }

  accept(event: MessageEvent) {
    const data = event.data

    if (typeof data !== 'string' && data !== null) {
      // The ripples come first, once. By now the water has the memory on the
      // chip that it needs in one piece, and the painter can have the rest.
      if (this.hours !== null && this.shade === null) {
        const shade = new Shade(this.hours.face)

        shade.noise = new Int16Array(data)
        this.shade = shade
      } else {
        this.waiting.push(new Int32Array(data))
      }
    }
  }

  // `x` and `y` are pixels; the water is laid out on a 600-unit dial.
  touch(x: number, y: number, moved: boolean) {
    const middle = size / 2
    let dx = x - middle
    let dy = y - middle
    const inside = Math.min(1, (middle - 2.33) / Math.max(1, Math.sqrt(dx * dx + dy * dy)))

    dx *= inside
    dy *= inside
    if (moved) {
      if (!this.held) {
        return
      }

      this.lean = dx / middle
      const along = dx - this.lastX
      const down = dy - this.lastY

      if (along * along + down * down <= 473) {
        return
      }

      this.resting = 0
    } else {
      this.resting = Profiler.nowUs()
    }

    this.held = true
    this.lastX = dx
    this.lastY = dy
    if (this.struck < taps) {
      const at: i32 = this.struck * 3

      this.strikes[at] = ((dx + middle) * 600) / size
      this.strikes[at + 1] = ((dy + middle) * 600) / size
      this.strikes[at + 2] = moved ? 128 : 397
      this.speaker.strike(this.strikes[at + 2])
      this.struck++
    }
  }

  // One click adds about a quarter of what leaning the watch all the way does,
  // and most of it is gone after a second. Clockwise runs the water to the left.
  turn(clicks: number) {
    this.push = Math.max(-1, Math.min(1, this.push - clicks * 0.6))
  }

  release() {
    this.held = false
    this.resting = 0
    this.lean = 0
  }

  draw() {
    const ctx = this.ctx
    const lens = this.lens
    const shade = this.shade

    if (this.waiting.length === 0) {
      return
    }

    const frame = this.waiting.shift()!
    const now = Profiler.nowUs()
    const clock = Clock.epochMs()

    if (this.drawn > 0) {
      const passed = Math.min(100000, now - this.drawn)

      this.span += (passed - this.span) * 0.1
    }

    // The water and the painter have the memory on the chip that they need.
    if (this.frames === 1 && this.speaker.context === null) {
      this.speaker.open()
    }

    this.speaker.hear(frame)
    this.drawn = now
    const shown = this.shown

    this.shown = frame
    this.solveUs += frame[10]
    this.opticsUs += frame[11]
    this.aheadUs += frame[12]
    if (this.resting > 0 && now - this.resting > 700000) {
      this.resting = 0
      this.native = !this.native && oceanReady() !== 0
      this.ahead = 0
      this.behind = 0
    }

    if (this.hours !== null && shade !== null) {
      const seconds = (clock % 60000) / 1000

      this.tell(this.hours, clock)
      this.hours.face.drawSecond(Math.floor(seconds), this.native ? 'ASM' : 'TS')
      shade.native = this.native
      shade.begin(frame, seconds)
    } else if (lens !== null) {
      lens.native = this.native
      lens.follow(frame)
    }

    // Nothing reads the last frame any more, so the water can have it back.
    if (lens === null) {
      if (shown !== null) {
        this.send(shown)
      }
    } else {
      if (this.older !== null) {
        this.send(this.older)
      }

      this.older = shown
    }

    ctx.beginBatch()
    if (shade !== null) {
      ctx.drawRows(paint, shade.changed)
    } else if (lens !== null) {
      ctx.drawRows(paint, lens.changed)
    }

    ctx.endBatch()
    const took = Profiler.nowUs() - now

    this.presentUs += took
    // Another millisecond goes by between two pictures.
    this.balance(took + 1000, frame[10] + frame[11] + frame[12])
    this.frames++
    if (now - this.started >= 2000000) {
      this.report(now)
    }
  }

  report(now: number) {
    if (this.started > 0) {
      const frames = this.frames

      console.log(
        'Ocean frames=' +
          frames +
          ' us=' +
          (now - this.started) +
          ' solve=' +
          Math.round(this.solveUs / frames) +
          ' optics=' +
          Math.round(this.opticsUs / frames) +
          ' ahead=' +
          Math.round(this.aheadUs / frames) +
          ' paint=' +
          Math.round(this.paintUs / frames) +
          ' present=' +
          Math.round(this.presentUs / frames) +
          (this.native ? ' asm' : ' ts'),
      )
    }

    this.started = now
    this.frames = 0
    this.solveUs = 0
    this.opticsUs = 0
    this.aheadUs = 0
    this.paintUs = 0
    this.presentUs = 0
  }
}

let ocean: Ocean | null = null

// The display keeps the painter of the frame on show, so this one holds on to
// nothing and an ocean that was closed can go.
function paint(pixels: Uint16Array, y: i32, rows: i32) {
  if (ocean === null) {
    return
  }

  const started = Profiler.nowUs()

  if (ocean.shade !== null) {
    const words = new Int32Array(pixels.buffer, pixels.byteOffset, pixels.length >> 1)

    ocean.shade.paint(pixels, words, y, rows)
  } else if (ocean.lens !== null && ocean.shown !== null) {
    ocean.lens.paint(ocean.shown, ocean.older ?? ocean.shown, pixels, y, rows)
  }

  ocean.paintUs += Profiler.nowUs() - started
}

export function openOcean(ctx: CanvasRenderingContext2D) {
  Accelerometer.start()
  ocean = new Ocean(ctx)
}

export function closeOcean() {
  if (ocean !== null) {
    ocean.speaker.close()
    ocean.worker.terminate()
    oceanReclaim()
  }

  ocean = null
  Accelerometer.close()
}

export function touchOcean(x: number, y: number, moved: boolean) {
  if (ocean !== null) {
    const zoom = size / window.innerWidth

    ocean.touch(x * zoom, y * zoom, moved)
  }
}

export function turnOcean(clicks: number) {
  if (ocean !== null) {
    ocean.turn(clicks)
  }
}

export function releaseOcean() {
  if (ocean !== null) {
    ocean.release()
  }
}

export function drawOcean() {
  if (ocean !== null) {
    ocean.draw()
  }
}
