// Runs native/ocean_motion.S in the emulator next to `step` and `optics` of
// water.ts, on the way through a rough sea, and compares what pushes the water
// and what the boat does. Node works in double precision and the processor does
// not, so whole numbers may be one off and fractions by a hair.
//
//   node scripts/motion-asm.mjs [--steps=300] [--pace=2] [--profile]
//     [--knob=<serial number>]
//
// With the serial number of its debugger, a connected DesKnob does every eighth
// step again.
import { readFileSync } from 'node:fs'
import module from 'node:module'

import { Machine, parseAssembly } from '../../../../compiler/scripts/xtensa-cycles.mjs'
import { preprocess } from './board-cycles.mjs'
import { noteCalls, repeatCalls } from './knob-chip.mjs'

module.registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@geastack/core') {
      return next('@geastack/core/scripts/simd-reference.mjs', context)
    }

    const bare = specifier.startsWith('.') && !/\.\w+$/.test(specifier)

    return next(bare ? `${specifier}.ts` : specifier, context)
  },
})

const { Scene } = await import('./scene.mjs')
const option = (name, or) =>
  Number(process.argv.find((text) => text.startsWith(`--${name}=`))?.slice(name.length + 3) ?? or)
const steps = option('steps', 300)
const pace = option('pace', 2)

// Offsets in a block by the names its header has for them.
function layout(file, letter) {
  const text = readFileSync(new URL(`../native/${file}`, import.meta.url), 'utf8')
  const found = text.matchAll(new RegExp(`^#define ${letter}_(\\w+) (\\d+)$`, 'gm'))

  return Object.fromEntries([...found].map(([, name, at]) => [name, Number(at)]))
}

const O = layout('ocean_water.h', 'O')
const M = layout('ocean_motion.h', 'M')
// A display's width and height, then the radius of its corners or -1 if round.
const display = process.argv.find((text) => text.startsWith('--display='))?.slice(10)
const { Bezel } = await import('../ocean/bezel.ts')
const scene = new Scene(
  '1548',
  'TUE, DEC 22',
  24,
  pace,
  new Bezel(...(display ?? '466x466:-1').split(/[x:]/).map(Number)),
)
const { water } = scene
const machine = new Machine(parseAssembly(preprocess('native/ocean_motion.S')), {
  bytes: 1 << 20,
})
const { view } = machine
const memory = new Uint8Array(view.buffer)
const call = 0x10000
const motion = 0x10400
const arrays = 0x11000
const fractions = {
  PACE: 'pace',
  TILT: 'tilt',
  LIFT: 'lift',
  SWING: 'swing',
  SWELL: 'swell',
  CYCLE: 'cycle',
  BOAT_X: 'boatX',
  BOAT_VX: 'boatVx',
  BOAT_Y: 'boatY',
  BOAT_VY: 'boatVy',
  ROLL: 'roll',
  SPIN: 'spin',
  HOME: 'home',
  PORT: 'port',
  STARBOARD: 'starboard',
}
const farthest = new Map()
const places = new Map()
let top = arrays
let values = 0
let differ = 0

const serial = process.argv.find((text) => text.startsWith('--knob='))?.slice(7)
const pointers = [
  ...['SWAY', 'PUSH', 'PULL'].flatMap((name) => [0, 4, 8].map((n) => motion + M[name] + n)),
  ...['WIND', 'TRACKS', 'GRID', 'SURFACE', 'BOTTOM', 'FRAME'].map((name) => call + O[name]),
]
const noted =
  serial &&
  noteCalls(
    machine,
    call,
    () => top,
    pointers,
    (n) => Math.floor(n / 3) % 8 === 7,
  )

function place(array) {
  if (!places.has(array)) {
    places.set(array, top)
    top += (array.byteLength + 63) & ~63
  }

  const at = places.get(array)

  memory.set(new Uint8Array(array.buffer, array.byteOffset, array.byteLength), at)

  return at
}

// Lays the state of the water out as ocean_native.h does.
function fill() {
  for (const [name, field] of Object.entries(fractions)) {
    view.setFloat32(motion + M[name], water[field], true)
  }

  view.setInt32(motion + M.SEED, water.seed, true)
  view.setInt32(motion + M.OFFSET_0, water.offset0, true)
  view.setInt32(motion + M.OFFSET_1, water.offset1, true)
  for (const [at, wander] of [
    [M.SWAY, water.sway],
    [M.PUSH, water.push],
    [M.PULL, water.pull],
  ]) {
    view.setInt32(motion + at, place(wander.from), true)
    view.setInt32(motion + at + 4, place(wander.to), true)
    view.setInt32(motion + at + 8, place(wander.at), true)
  }

  for (const [name, array] of [
    ['WIND', water.wind],
    ['TRACKS', water.tracks],
    ['GRID', water.grid],
    ['SURFACE', water.surface],
    ['BOTTOM', water.bottom],
    ['FRAME', scene.frame],
  ]) {
    view.setInt32(call + O[name], place(array), true)
  }

  for (const [name, field] of [
    ['ACROSS', 'across'],
    ['DOWN', 'down'],
    ['CELLS', 'cells'],
    ['CENTER_X', 'centerX'],
    ['CENTER_Y', 'centerY'],
  ]) {
    view.setInt32(call + O[name], water[field], true)
  }

  view.setInt32(call + O.TICK, water.tick, true)
  view.setInt32(call + O.TOP, water.top, true)
  view.setInt32(call + O.DROPS, water.drops, true)
  view.setInt32(call + O.PEARLS, water.pearls, true)
}

function compare(name, found, wanted, within) {
  const off = Math.abs(found - wanted)

  values++
  farthest.set(name, Math.max(farthest.get(name) ?? 0, off))
  if (!(off <= within) && differ++ < 20) {
    console.log(`  step ${scene.steps}: ${name} is ${found} for ${wanted}`)
  }
}

function state(names) {
  for (const name of names) {
    const wanted = water[fractions[name]]
    // The boat goes by heights of a few hundred pixels, which single precision
    // has in steps of 3e-5.
    const size = name.startsWith('BOAT')
      ? 330
      : name === 'CYCLE'
        ? 44
        : Math.max(1, Math.abs(wanted))

    compare(name, view.getFloat32(motion + M[name], true), wanted, 5e-7 * size)
  }

  compare('SEED', view.getInt32(motion + M.SEED, true), water.seed, 0)
}

function cells(name, array, within) {
  const found = new array.constructor(memory.buffer, places.get(array), array.length)

  for (let i = 0; i < array.length; i++) {
    compare(name, found[i], array[i], within)
  }
}

const number = (name) => view.getInt32(call + O[name], true)
const real = Math.fround
const { force, optics, sail, turnOver } = water

water.step = function (tilt, lift, ticks) {
  this.pace = real(ticks)
  fill()
  view.setFloat32(motion + M.TO_TILT, tilt, true)
  view.setFloat32(motion + M.TO_LIFT, lift, true)
  machine.call('ocean_sway', [motion, call], 0xf000)
  Object.getPrototypeOf(this).step.call(this, tilt, lift, ticks)
}

water.force = function () {
  force.call(this)
  state(['TILT', 'LIFT', 'SWING', 'SWELL'])
  for (const wander of [this.sway, this.push, this.pull]) {
    cells('wander', wander.from, 1e-6)
    cells('wander', wander.to, 1e-6)
    cells('wander', wander.at, 1e-6)
  }

  cells('WIND', this.wind, 1)
  compare('FORCE_U', number('FORCE_U'), this.forceU, 1)
  compare('FORCE_V', number('FORCE_V'), this.forceV, 1)
  compare('KEEP', number('KEEP'), this.keep, 1)
  compare('CROWD', number('CROWD'), this.crowd, 1)
  compare('FULL', number('FULL'), this.full, 0)
  compare('SWEEPS', number('SWEEPS'), Math.min(13, Math.trunc(4.5 + this.pace ** 2)), 0)
  compare('CALM', number('CALM'), Math.trunc((1 - Math.exp(this.pace * -0.1278334)) * 256), 0)
  compare('TICKS', number('TICKS'), Math.trunc(this.pace * 256), 0)
  compare('FADING', number('FADING'), Math.trunc(this.pace * (1.3 - 0.3 * this.pace) * 256), 1)
}

water.turnOver = function () {
  fill()
  machine.call('ocean_turn_over', [motion, call], 0xf000)
  turnOver.call(this)
  state(['CYCLE'])
  cells('TRACKS', this.tracks, 0)
  compare('OFFSET_0', view.getInt32(motion + M.OFFSET_0, true), this.offset0, 0)
  compare('OFFSET_1', view.getInt32(motion + M.OFFSET_1, true), this.offset1, 0)
  const ticks = this.pace
  const { tick } = this
  const odds = (tick & 1) * 8 + (tick & 2) * 2 + ((tick & 4) >> 1) + ((tick & 8) >> 3)

  compare('AGAIN', number('AGAIN'), Math.trunc(ticks * (ticks - 1) * 128), 1)
  compare('PULL', number('PULL'), -Math.trunc(ticks * 21), 1)
  compare('REACH', number('REACH'), Math.trunc(ticks * 16 + 8), 0)
  compare('EASE', number('EASE'), Math.trunc(ticks * 8), 0)
  compare('FADE', number('FADE'), Math.trunc(Math.exp(ticks * -0.3566749) * 256), 0)
  compare('BETWEEN', number('BETWEEN'), Math.trunc(488 / ticks), 1)
  compare('ODDS', number('ODDS'), odds * 256 + 128, 0)
}

water.sail = function () {
  fill()
  machine.call('ocean_sail', [motion, call], 0xf000)
  sail.call(this)
  state(['BOAT_X', 'BOAT_VX', 'BOAT_Y', 'BOAT_VY', 'ROLL', 'SPIN'])
}

water.optics = function (frame, bytes) {
  optics.call(this, frame, bytes)
  const found = new Int32Array(memory.buffer, places.get(frame), 10)

  for (let i = 0; i < 10; i++) {
    compare(`head ${i}`, found[i], frame[i], i > 3 && i < 7 ? 1 : i === 1 ? 1 : 0)
  }
}

for (let n = 0; n < steps; n++) {
  if (n % 70 === 40) {
    water.strike(300, 340, 1.55)
  }

  scene.step(Math.floor((n * pace) / 110) % 2 ? 1 : -1)
}

console.log(`${values} values over ${steps} steps, ${differ} differ`)
console.log(
  'at the most by',
  [...farthest]
    .filter(([, off]) => off > 0)
    .map(([name, off]) => `${name} ${off.toPrecision(2)}`)
    .join(', '),
)
for (const { name, calls, cycles } of machine.profile()) {
  if (process.argv.includes('--profile')) {
    console.log(String(cycles).padStart(10), String(calls).padStart(7), name)
  }
}

if (serial) {
  differ += await repeatCalls(serial, ['native/ocean_motion.S'], noted)
}

process.exitCode = differ > 0 ? 1 : 0
