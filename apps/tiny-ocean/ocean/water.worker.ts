import { Accelerometer, type DedicatedWorkerGlobalScope, type MessageEvent } from '@geastack/core'
import { Boat, Picture, boatWords } from './boat'
import { Ear } from './listen'
import { Noise } from './noise'
import { Water, boatAt, frameWords, laidAt, sunBytes, taps } from './water'

// Shades the first rows of the picture, as many as the frame asks for, once the
// water is done with the chip's memory. Returns how many. By hand, in
// native/ocean_paint.S, for the hand-written painter.
declare function oceanLayBy(water: Water, frame: Int32Array, at: i32): i32

const scope: DedicatedWorkerGlobalScope = self

const water = new Water(4)
const boat = new Boat(new Picture(new Int32Array(boatWords), 0), water.sums)
const ear = new Ear()
// Seconds the water has moved for.
let time = 0

// The face needs its ripples before the first picture.
sendRipples()

// The face lends a frame buffer and gets it back with the next picture in it.
// On the way here its first words carry the input: how many strikes, the tilt a
// finger adds and the upright pull of gravity in 1/65536, then x, y and
// strength / 256 of each strike, in word 27 how many 1/256 of a tick have
// passed, in word 28 whether the hand-written passes take over, and from word 29
// on how many rows they shade ahead and with which tables.
scope.onmessage = (event: MessageEvent) => {
  const data = event.data

  if (typeof data === 'string' || data === null) {
    return
  }

  const frame = new Int32Array(data)

  // A new minute: the numerals the water breaks against, then the light they let
  // through.
  if (frame.length !== frameWords) {
    if (frame.length === sunBytes >> 2) {
      water.sun = new Uint8Array(data)
    } else {
      water.wall = new Uint8Array(data)
    }

    return
  }

  const started = performance.now()
  const strikes: i32 = Math.min(taps, frame[0])

  for (let i: i32 = 0; i < strikes; i++) {
    water.strike(frame[3 + i * 3], frame[4 + i * 3], frame[5 + i * 3] / 256)
  }

  const pace = frame[27] / 256
  // A sensor at rest feels the push that holds it up, and the water the pull.
  const tilt = frame[1] / 65536 - Accelerometer.accelerationY / 9.80665

  water.native = frame[28] !== 0
  boat.brush.native = water.native
  time += pace / 60
  water.step(Math.max(-1, Math.min(1, tilt)), frame[2] / 65536, pace)
  const solved = performance.now()

  water.optics(frame, new Uint8Array(data))
  boat.draw(new Picture(frame, boatAt), water.boatX, water.boatY, water.roll, time)
  ear.listen(water, frame)
  const lit = performance.now()

  frame[29] = water.native ? oceanLayBy(water, frame, laidAt) : 0
  frame[10] = ((solved - started) * 1000) | 0
  frame[11] = ((lit - solved) * 1000) | 0
  frame[12] = ((performance.now() - lit) * 1000) | 0
  scope.postMessage(frame.buffer, [frame.buffer])
}

function sendRipples() {
  const noise = new Noise()

  noise.fill()
  scope.postMessage(noise.texels.buffer, [noise.texels.buffer])
}
