// Runs native/ocean_water.S and native/ocean_light.S in the emulator, pass
// by pass, on a rough sea,
// and compares all it leaves behind with what water.ts does.
//
//   node scripts/water-asm.mjs [--steps=133] [--pace=2] [--only=scatter]
//     [--annotate=ocean_faces] [--profile] [--knob=<serial number>]
//     [--display=410x502:70]
//
// With the serial number of its debugger, a connected DesKnob runs them instead.
import { readFileSync } from 'node:fs'
import module from 'node:module'

import { Machine, parseAssembly } from '../../../../compiler/scripts/xtensa-cycles.mjs'
import { CodeCache, TimedCache, preprocess, printWaits } from './board-cycles.mjs'
import { Knob, KnobMachine, assembleForKnob } from './knob-chip.mjs'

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
const { Bezel } = await import('../ocean/bezel.ts')
const option = (name) =>
  process.argv.find((text) => text.startsWith(`--${name}=`))?.slice(name.length + 3)
const pace = Number(option('pace') ?? 2)
const steps = Number(option('steps') ?? 133)
const tilt = Number(option('tilt') ?? 1)
// A display's width and height, then the radius of its corners or -1 if round.
const bezel = new Bezel(...(option('display') ?? '466x466:-1').split(/[x:]/).map(Number))
const scene = new Scene('1548', 'TUE, DEC 22', 24, pace, bezel)
const { water } = scene
const { across, cells, down } = water
const { dropsAt, pearlsAt } = water.layout

for (let n = 0; n < steps; n++) {
  if (n === steps - 10) {
    water.strike(300, 340, 1.55)
  }

  scene.step(Math.floor((n * pace) / 110) % 2 ? tilt : -tilt)
}

// Where each word of the block is, by the name water.ts has for it.
const offsets = new Map()
const header = readFileSync(new URL('../native/ocean_water.h', import.meta.url), 'utf8')

for (const [, name, at] of header.matchAll(/^#define O_(\w+) (\d+)$/gm)) {
  offsets.set(
    name.toLowerCase().replace(/_(\w)/g, (_, letter) => letter.toUpperCase()),
    Number(at),
  )
}

const words = offsets.get('words')
// The numbers that are fractions.
const fractions = ['perRadius', 'pearlBoxX', 'pearlBoxY', 'pearlReach']
// Node carries the bubbles along in double precision: a place is then a little
// off, and may be a 96th of a cell further in the picture.
const alike = (field, i, a, b) =>
  field.startsWith('pearl')
    ? Math.abs(a - b) < 1e-4
    : a === b ||
      (field === 'frame' &&
        i >= pearlsAt &&
        (a & 31) === (b & 31) &&
        Math.abs((a >> 18) - (b >> 18)) < 2 &&
        Math.abs(((a >> 5) & 8191) - ((b >> 5) & 8191)) < 2)

offsets.delete('words')
const sources = ['native/ocean_water.S', 'native/ocean_light.S', 'native/ocean_drops.S']
// All of them use what the first one has.
const programs = sources.map((path, n) =>
  parseAssembly((n > 0 ? [sources[0], path] : [path]).map(preprocess).join('\n')),
)
const knob = option('knob') && (await Knob.open(option('knob')))

await knob?.load(assembleForKnob(sources, { trace: process.argv.includes('--profile') }))

const cache = new TimedCache()
const code = new CodeCache()

cache.ways = 4
code.ways = 4

let failed = false

// The knob goes back to its app, whatever goes wrong.
process.on('uncaughtException', async (error) => {
  console.error(error)
  await knob?.close()
  process.exit(1)
})

// Runs `passes`, a list of functions, on the water as it is, and `reference` on
// the real one. Then compares the arrays and the numbers in `changed`.
async function check(name, source, passes, numbers, reference, changed) {
  const machine = knob
    ? new KnobMachine(knob, 1 << 20)
    : new Machine(programs[source], {
        bytes: 1 << 20,
        penalty: (address, size, store) => cache.wait(address, store, machine.cycles),
        device: cache,
      })
  const memory = new Uint8Array(machine.view.buffer)
  const places = new Map()
  const buffers = new Map()
  const call = 0x10000
  let top = call + words * 4
  const place = (array) => {
    if (!buffers.has(array.buffer)) {
      const at = (top + 63) & ~63

      memory.set(new Uint8Array(array.buffer), at)
      buffers.set(array.buffer, at)
      top = at + array.buffer.byteLength
    }

    return buffers.get(array.buffer) + array.byteOffset
  }

  const frame = scene.frame
  const address = (at) => (knob ? machine.address(at) : at)

  machine.fetch = (line) => code.touch(line)
  if (knob) {
    const { buffer, byteLength } = water.chip

    place(water.chip)
    machine.keep(call, call + words * 4)
    machine.keep(buffers.get(buffer), buffers.get(buffer) + byteLength)
  }

  for (const [field, at] of offsets) {
    const value = field === 'frame' ? frame : (numbers[field] ?? water[field])

    if (ArrayBuffer.isView(value)) {
      places.set(field, place(value))
      machine.view.setInt32(call + at, address(places.get(field)), true)
    } else if (fractions.includes(field)) {
      machine.view.setFloat32(call + at, value, true)
    } else if (typeof value === 'number' && field !== 'words') {
      machine.view.setInt32(call + at, value, true)
    }
  }

  const chip = places.get('chip')

  // Whatever an earlier pass left there.
  memory.fill(0x5a, chip, chip + water.chip.byteLength)
  cache.internal = [[chip, chip + water.chip.byteLength]]
  cache.clear()
  cache.waited = 0
  cache.starts = 0
  cache.ahead = 0
  code.lines = 0
  // Nothing else may be written to, nor what lies between the arrays.
  const own = new Uint8Array(memory.length)
  const before = memory.slice()
  const mark = (from, end) => own.fill(1, from, end)

  mark(chip, chip + water.chip.byteLength)
  mark(call, call + words * 4)
  mark(0x400, 0xf000)
  for (const [field] of changed) {
    const array = field === 'frame' ? frame : water[field]

    if (ArrayBuffer.isView(array)) {
      mark(places.get(field), places.get(field) + array.byteLength)
    }
  }

  const each = []

  await machine.send?.(call, top)
  for (const pass of passes) {
    const since = machine.cycles

    await machine.call(pass, [address(call)], 0xf000)
    each.push(`${pass} ${machine.cycles - since}`)
  }

  await machine.receive?.(call, top)
  let differ = 0
  let values = 0

  for (let at = 0; at < memory.length; at++) {
    if (!own[at] && memory[at] !== before[at] && differ++ < 5) {
      const near = [...places].filter(([, place]) => place <= at).sort((a, b) => b[1] - a[1])[0]

      console.log(`  wrote to ${at.toString(16)}, ${at - (near?.[1] ?? 0)} bytes into ${near?.[0]}`)
    }
  }

  reference()

  for (const [field, from = 0, end = Infinity] of changed) {
    const to = typeof end === 'function' ? end() : end

    if (typeof water[field] === 'number') {
      const found = machine.view.getInt32(call + offsets.get(field), true)

      values++
      if (found !== water[field]) {
        differ++
        console.log(`  ${field}: ${found} for ${water[field]}`)
      }

      continue
    }

    const array = field === 'frame' ? frame : water[field]
    const found = new array.constructor(memory.buffer, places.get(field), array.length)
    let wrong = 0
    // --all lists every value that differs rather than the first five.
    const shown = process.argv.includes('--all') ? Infinity : 5

    for (let i = from; i < Math.min(to, array.length); i++) {
      values++
      if (!alike(field, i, found[i], array[i])) {
        differ++
        if (wrong++ < shown) {
          console.log(
            `  ${field}[${i}] (row ${Math.floor(i / across)}, ${i % across}): ${found[i]} for ${array[i]}`,
          )
        }
      }
    }
  }

  failed ||= differ > 0
  console.log(
    knob
      ? `${name}: ${each.join(', ')} cycles;`
      : `${name}: ${machine.cycles} cycles, ${Math.round(cache.waited)} of them for memory, ${cache.lines} lines, ${cache.ahead} of them ahead of time in ${cache.starts} goes;`,
    `${values} values, ${differ} differ`,
  )
  if (process.argv.includes('--profile')) {
    for (const { name: symbol, calls, cycles } of machine.profile()) {
      console.log(String(cycles).padStart(10), String(calls).padStart(7), symbol)
    }
  }

  if (knob) {
    return
  }

  // Where the time goes that is not work: `--waits=20` for the twenty worst.
  printWaits(machine, programs[source], Number(option('waits') ?? 0))

  const annotate = option('annotate')

  if (annotate && machine.profile().some(({ name: symbol }) => symbol === annotate)) {
    console.log(machine.annotate(annotate, 1, Number(option('least') ?? 0)))
  }
}

const only = option('only')
const wanted = (name) => !only || only.split(',').includes(name)
// The step as water.ts takes it, up to the pass in question.
const first = () => Math.max(1, water.top - 1) * across

water.tick++
water.force()
if (wanted('scatter')) {
  const from = first()

  await check('scatter', 0, ['ocean_scatter'], {}, () => water.scatter(), [
    ['faceU', from, cells],
    ['faceV', from, cells],
    ['baseU', from, cells],
    ['baseV', from, cells],
    ['grid', from, cells],
    ['air'],
    ['foamy', 0, down],
  ])
} else {
  water.scatter()
}

const single = Math.fround
const sweeps = Math.min(13, single(4.5 + single(pace * pace)) | 0)
const ticks = single(pace * 256) | 0
const lasting = single(pace * single(single(1.3) - single(single(0.3) * pace)))
const fading = single(lasting * 256) | 0
const calm = single(single(1 - single(Math.exp(single(pace * single(-0.1278334))))) * 256) | 0

// Node works in double precision. The processor, and the assembly, do not.
const { fade } = water

water.fade = (n, count) => fade.call(water, n, count, fading)
water.turn = function (n, some, marked, flights) {
  const { coreX, coreY, radius, centerX, centerY, across } = this
  const perRadius = single(this.perRadius)

  for (let m = 0; m < marked; m++) {
    const i = this.picked[m]

    if (i >= some) {
      continue
    }

    const at = n + i
    const d = this.lanes[768 + i]
    // The nearest place in the box that the corners are drawn around.
    const boxX = Math.max(-coreX, Math.min(coreX, this.x[at]))
    const boxY = Math.max(-coreY, Math.min(coreY, this.y[at]))
    const [px, py] = [this.x[at] - boxX, this.y[at] - boxY]
    const squared = px * px + py * py

    if (squared > radius * radius) {
      const [du, dv] = [this.u[at], this.v[at]]
      const wide = single(squared)
      const guess = single(single(single(wide * perRadius) * 0.5) + single(radius * 0.5))
      const rough = single(perRadius * single(2 - single(guess * perRadius)))
      const off = single(single(wide * rough) * rough)
      const each = single(rough * single(1.5 - single(off * 0.5)))
      const far = single(wide * each)
      const nx = single(px * each)
      const ny = single(py * each)
      const push = single(single(du * nx) + single(dv * ny))
      const outward = push < 0 ? 0 : push
      const over = single(single(0.32) * single(far - radius))
      const inset = single(radius - (over > 307 ? 307 : over))
      const back = single(single(1.22) * outward)

      this.x[at] = single(single(nx * inset) + boxX) | 0
      this.y[at] = single(single(ny * inset) + boxY) | 0
      this.u[at] = single(du - single(back * nx)) | 0
      this.v[at] = single(dv - single(back * ny)) | 0
      if (d < 1657) {
        this.foam[at] = Math.max(this.foam[at], Math.min(1023, single(outward * single(2.2)) | 0))
      }
    }

    if (d < 1100 && flights < 256) {
      const column = (this.x[at] + centerX) >> 9
      const row = this.y[at]

      if (
        row < this.skin[column & 127] &&
        this.grid[(((row + centerY) >> 9) * across + column) & 8191] < 93
      ) {
        this.flying[flights++] = at
      }
    }
  }

  return flights
}

if (wanted('move')) {
  const from = first()

  await check(
    'move',
    0,
    ['ocean_solve', 'ocean_skim', 'ocean_advect'],
    { sweeps, ticks, fading, calm },
    () => {
      water.solve(sweeps)
      water.skim()
      water.advect()
    },
    [
      ['faceU', from, cells],
      ['faceV', from, cells],
      ['grid'],
      ['surface'],
      ['skin'],
      ['x'],
      ['y'],
      ['u'],
      ['v'],
      ['foam'],
      ['top'],
      ['flights'],
      ['flying', 0, () => water.flights],
    ],
  )
}

if (wanted('optics')) {
  if (!wanted('move')) {
    water.solve(sweeps)
    water.skim()
    water.advect()
  }

  const reach = single(single(pace * 16) + 8) | 0
  const ease = single(pace * 8) | 0

  const again = single(single(pace * single(pace - 1)) * 128) | 0
  const pull = -(single(pace * 21) | 0)
  const fade = single(single(Math.exp(single(pace * single(-0.3566749)))) * 256) | 0
  const { tick, top } = water
  const mirrored = (tick & 1) * 8 + (tick & 2) * 2 + ((tick & 4) >> 1) + ((tick & 8) >> 3)
  const planes = 256 / 4
  const bytes = new Uint8Array(scene.frame.buffer, scene.frame.byteOffset)
  const numbers = { reach, ease, ticks, again, pull, fade, odds: mirrored * 256 + 128 }

  water.turnOver()
  await check(
    'optics',
    1,
    ['ocean_densities', 'ocean_distances', 'ocean_fields', 'ocean_light'],
    numbers,
    () => {
      water.densities()
      water.distances()
      water.fields(scene.frame, bytes)
      water.light(bytes)
    },
    [
      ['grid', 8320, 8320 + 2 * cells],
      ['gas'],
      ['gassy'],
      ['tracks'],
      ['rays'],
      ...Array.from({ length: 10 }, (_, n) => [
        'frame',
        planes + (n * cells + (top - 2) * across) / 4,
        planes + ((n + 1) * cells) / 4,
      ]),
      ['frame', planes + (10 * cells + (top - 2) * 3 * across) / 4, planes + (13 * cells) / 4],
    ],
  )
}

if (wanted('drops')) {
  if (!wanted('optics')) {
    if (!wanted('move')) {
      water.solve(sweeps)
      water.skim()
      water.advect()
    }

    water.turnOver()
    water.densities()
    water.distances()
    water.fields(scene.frame, new Uint8Array(scene.frame.buffer))
  }

  const bits = new Int32Array(new Float32Array([pace]).buffer)[0]

  await check(
    'drops',
    2,
    ['ocean_spray', 'ocean_bubbles'],
    { pace: bits, between: single(488 / pace) | 0 },
    () => {
      water.spray(scene.frame)
      water.bubbles(scene.frame)
    },
    [
      ['drops'],
      ['pearls'],
      ['sift'],
      ['frame', dropsAt, () => dropsAt + water.drops],
      ['frame', pearlsAt, () => pearlsAt + water.pearls],
      ['pearlX', 0, () => water.pearls],
      ['pearlY', 0, () => water.pearls],
      ['pearlR', 0, () => water.pearls],
      ['pearlAge', 0, () => water.pearls],
    ],
  )
}

await knob?.close()
process.exitCode = failed ? 1 : 0
