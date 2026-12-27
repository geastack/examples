// Draws the boat with native/ocean_boat.S at several angles and compares it to
// what boat.ts makes of it. The assembly keeps places in whole numbers, so a
// pixel at an edge may differ by a step of its opacity.
//
//   node scripts/boat-asm.mjs [--profile] [--knob=<serial number>]
//
// With the serial number of its debugger, a connected DesKnob draws the first two
// again.
import { readFileSync } from 'node:fs'
import module from 'node:module'

import { Machine, parseAssembly } from '../../../../compiler/scripts/xtensa-cycles.mjs'
import { Cache, CodeCache, preprocess } from './board-cycles.mjs'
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

const { Boat, Picture, boatHeight, boatWidth, boatWords } = await import('../ocean/boat.ts')
const header = readFileSync(new URL('../native/ocean_boat.h', import.meta.url), 'utf8')
const at = Object.fromEntries(
  [...header.matchAll(/^#define B_(\w+) (\d+)$/gm)].map(([, name, offset]) => [
    name.toLowerCase(),
    Number(offset),
  ]),
)
const cache = new Cache()
const code = new CodeCache()
const machine = new Machine(parseAssembly(preprocess('native/ocean_boat.S')), {
  bytes: 1 << 20,
  penalty: (address, size, store) => {
    cache.touch(address, store)

    return 0
  },
})
const { view } = machine
const memory = new Uint8Array(view.buffer)

machine.fetch = (line) => code.touch(line)
cache.ways = 4
code.ways = 4

const stack = 0xf000
const call = 0x10000
let top = call + 256
const place = (bytes) => {
  const from = (top + 15) & ~15

  top = from + bytes

  return from
}

// The brush of the TypeScript works on the memory of the machine.
const cells = new Int32Array(view.buffer, place(8192 * 4), 8192)
const frame = new Int32Array(view.buffer, place(boatWords * 4), boatWords)
const points = place(4096)
const ends = place(256)
const near = new Int32Array(view.buffer, place(512), 128).fill(boatWidth + 2)
const far = new Int32Array(view.buffer, place(512), 128)
const shares = new Int32Array(view.buffer, place(256), 64)
const past = top
const put = (name, value) => view.setInt32(call + at[name], value, true)
const run = (name) => {
  machine.call(name, [call], stack)
}

const picture = new Picture(frame, 0)
const mine = new Boat(picture, cells)
const theirs = new Boat(new Picture(new Int32Array(boatWords), 0), new Int32Array(8192).fill(12345))

cells.fill(54321)
shares.set(mine.brush.shares)
put('cells', cells.byteOffset)
put('near', near.byteOffset)
put('far', far.byteOffset)
put('shares', shares.byteOffset)
put('color', picture.color.byteOffset)
put('cover', picture.cover.byteOffset)
put('lefts', picture.lefts.byteOffset)
put('rights', picture.rights.byteOffset)
put('points', points)
put('ends', ends)
put('y0', boatHeight)
put('y1', 0)

mine.wipe = () => {}

mine.brush.clear = () => run('ocean_boat_wipe')
mine.brush.add = (shape, a, b, e, f) => {
  new Float32Array(view.buffer, points).set(shape.points)
  new Int32Array(view.buffer, ends).set(shape.ends)
  put('contours', shape.ends.length)
  for (const [name, value] of Object.entries({ a, b, e, f })) {
    view.setFloat32(call + at[name], value, true)
  }

  run('ocean_boat_outline')
}

mine.brush.fill = (_, ink) => {
  put('ink', ink)
  run('ocean_boat_fill')
}

const serial = process.argv.find((text) => text.startsWith('--knob='))?.slice(7)
let failed = false
let pictures = 0
let differ = 0
let most = 0
const angles = 40
const pointers = [
  'cells',
  'near',
  'far',
  'shares',
  'color',
  'cover',
  'lefts',
  'rights',
  'points',
  'ends',
]
const noted =
  serial &&
  noteCalls(
    machine,
    call,
    () => past,
    pointers.map((name) => call + at[name]),
    () => pictures < 2,
  )

for (let n = 0; n < angles; n++) {
  const [x, y] = [355 + n * 0.37, 325 - n * 1.13]
  const roll = ((n - angles / 2) / angles) * 1.2
  const time = n * 0.31

  mine.draw(picture, x, y, roll, time)
  theirs.draw(theirs.picture, x, y, roll, time)
  pictures++
  for (let i = 0; i < boatWidth * boatHeight; i++) {
    const [a, b] = [picture.cover[i], theirs.picture.cover[i]]
    const [c, d] = [picture.color[i], theirs.picture.color[i]]
    // Of the colour there is as much as it covers, of 32.
    const parts = [
      [11, 31],
      [5, 63],
      [0, 31],
    ]
    const off = Math.max(
      Math.abs(a - b),
      ...parts.map(([by, mask]) => Math.abs(((c >> by) & mask) * a - ((d >> by) & mask) * b) / 32),
    )

    differ += off > 0
    most = Math.max(most, off)
  }

  for (let i = 0; i < boatHeight; i++) {
    if (
      picture.lefts[i] !== theirs.picture.lefts[i] ||
      picture.rights[i] !== theirs.picture.rights[i]
    ) {
      failed = true
      console.log(
        `  row ${i} at ${roll.toFixed(2)}: ${picture.lefts[i]}..${picture.rights[i]}`,
        `for ${theirs.picture.lefts[i]}..${theirs.picture.rights[i]}`,
      )
    }
  }

  if (cells.subarray(0, 86 * 84).some((cell) => cell !== 0)) {
    failed = true
    console.log(`  cells left over at ${roll.toFixed(2)}`)
  }
}

if (memory.subarray(past).some((byte) => byte !== 0)) {
  failed = true
  console.log('  wrote past the end')
}

failed ||= most > 2
if (serial) {
  failed ||= (await repeatCalls(serial, ['native/ocean_boat.S'], noted)) > 0
}

console.log(
  `a picture: ${Math.round(machine.cycles / pictures)} cycles;`,
  `${differ} of ${pictures * boatWidth * boatHeight} pixels differ, by ${most.toFixed(1)} at the most`,
)

if (process.argv.includes('--profile')) {
  for (const { name, calls, cycles } of machine.profile()) {
    console.log(`${Math.round(cycles / pictures)}`.padStart(8), `${calls / pictures} ${name}`)
  }
}

process.exitCode = failed ? 1 : 0
