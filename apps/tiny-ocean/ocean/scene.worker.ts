import { Accelerometer, type DedicatedWorkerGlobalScope, type MessageEvent } from '@geastack/core'
import { Boat, Picture, boatWords } from './boat'
import { Face, glyphRows, glyphTop, size } from './face'
import { Hours } from './hours'
import { changedAt, minuteAt, momentAt, nameAt, pictures, pixelsAt } from './lens'
import { Ear } from './listen'
import { Noise } from './noise'
import { Shade } from './shade'
import { Water, boatAt, frameWords, sunBytes, taps } from './water'

// The sea for a display that the picture has to be fitted to: this side does all
// of it but that, water and painting, and passes whole pictures round.

const scope: DedicatedWorkerGlobalScope = self

const water = new Water(4)
const boat = new Boat(new Picture(new Int32Array(boatWords), 0), water.sums)
const noise = new Noise()

noise.fill()
const ear = new Ear()
const face = new Face()
const hours = new Hours(face)
const shade = new Shade(face)

shade.noise = noise.texels
// What the water hands to the painter.
const frame = new Int32Array(frameWords)
const bytes = new Uint8Array(frame.buffer)
// How many rows are painted at once: about what the data cache holds.
const strip: i32 = 24
// The rows that each picture has missed above the water since its last turn, as
// Shade's pairs. Below, it may keep an older row that rests.
const missed = new Int32Array(pictures * 8)
// Seconds the water has moved for.
let time = 0

// The first words carry the same input as those of a frame in water.worker.ts.
scope.onmessage = (event: MessageEvent) => {
  const data = event.data

  if (typeof data === 'string' || data === null) {
    return
  }

  const picture = new Int32Array(data)
  const moment: i32 = picture[momentAt]

  // A new minute: the numerals the water breaks against, and the light they let
  // through.
  if (hours.tell(picture[minuteAt] * 60000 + moment)) {
    water.wall = face.shown.glyph.slice(glyphTop * 256, (glyphTop + glyphRows) * 256)
    water.sun = face.shown.sun.slice(0, sunBytes)
  }

  const started = performance.now()
  const strikes: i32 = Math.min(taps, picture[0])

  for (let i: i32 = 0; i < strikes; i++) {
    water.strike(picture[3 + i * 3], picture[4 + i * 3], picture[5 + i * 3] / 256)
  }

  const pace = picture[27] / 256
  const tilt = picture[1] / 65536 - Accelerometer.accelerationY / 9.80665
  const native: boolean = picture[28] !== 0

  water.native = native
  boat.brush.native = native
  shade.native = native
  time += pace / 60
  water.step(Math.max(-1, Math.min(1, tilt)), picture[2] / 65536, pace)
  const solved = performance.now()

  water.optics(frame, bytes)
  boat.draw(new Picture(frame, boatAt), water.boatX, water.boatY, water.roll, time)
  ear.listen(water, picture)
  const lit = performance.now()

  paint(picture, moment)
  picture[10] = ((solved - started) * 1000) | 0
  picture[11] = ((lit - solved) * 1000) | 0
  picture[12] = ((performance.now() - lit) * 1000) | 0
  scope.postMessage(picture.buffer, [picture.buffer])
}

function paint(picture: Int32Array, moment: i32) {
  face.drawSecond((moment / 1000) | 0, shade.native ? 'ASM' : 'TS')
  shade.begin(frame, moment / 1000)
  const changed = shade.changed

  for (let n: i32 = 0; n < 8; n++) {
    picture[changedAt + n] = changed[n]
  }

  for (let other: i32 = 0; other < pictures; other++) {
    for (let n: i32 = 0; n < 8; n += 2) {
      miss(other * 8 + n, changed[n], changed[n + 1])
    }
  }

  const own: i32 = picture[nameAt] * 8
  const top: i32 = missed[own]

  // Fitting the picture looks at two rows next to those that changed.
  rows(picture, top - 2, changed[1] + 2)
  rows(picture, Math.max(changed[1] + 2, changed[2] - 2), changed[3])
  rows(picture, missed[own + 4] - 2, Math.min(missed[own + 5] + 2, top - 2))
  rows(picture, missed[own + 6] - 2, Math.min(missed[own + 7] + 2, top - 2))
  for (let n: i32 = 0; n < 8; n++) {
    missed[own + n] = 0
  }
}

function miss(at: i32, from: i32, to: i32) {
  if (from >= to) {
    return
  }

  const none: boolean = missed[at] >= missed[at + 1]

  missed[at] = none ? from : Math.min(missed[at], from)
  missed[at + 1] = none ? to : Math.max(missed[at + 1], to)
}

function rows(picture: Int32Array, first: i32, last: i32) {
  const pixels = new Uint16Array(picture.buffer, pixelsAt * 4)
  const end: i32 = Math.min(size, last)

  for (let y: i32 = Math.max(0, first); y < end; y += strip) {
    const count: i32 = Math.min(strip, end - y)
    const from: i32 = y * size
    const to: i32 = from + count * size

    shade.paint(
      pixels.subarray(from, to),
      picture.subarray(pixelsAt + (from >> 1), pixelsAt + (to >> 1)),
      y,
      count,
    )
  }
}
