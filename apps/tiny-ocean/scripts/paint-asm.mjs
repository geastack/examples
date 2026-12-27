// Runs native/ocean_paint.S in the emulator, on one frame of a rough sea,
// and compares what it paints with what shade.ts does. The rows of samples are
// compared as well, so that a wrong pixel can be traced to its tile.
//
//   node scripts/paint-asm.mjs [--steps=251] [--pace=2] [--rows=12]
//     [--shade] [--annotate=ocean_shade] [--profile] [--traffic] [--waits=20]
//     [--changed] [--ahead=12] [--chip=noise] [--knob=<serial number>]
//     [--display=410x502:70] [--second=12]
//
// `--chip=noise,frame` puts these on the chip, which shows what waiting for them
// takes. `--changed` paints only the rows that the watch would after the frame before.
// `--ahead` has the other core shade so many rows of blocks first. With the serial
// number of its debugger, a connected DesKnob does it all instead.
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
const { Shade } = await import('../ocean/shade.ts')
const { Bezel } = await import('../ocean/bezel.ts')
const read = (name, or) => {
  const found = process.argv.find((option) => option.startsWith(`--${name}=`))

  return found ? Number(found.split('=')[1]) : or
}

const annotate = process.argv.find((option) => option.startsWith('--annotate='))?.slice(11)
const rows = read('rows', 12)
const steps = read('steps', 251)
// A display's width and height, then the radius of its corners or -1 if round.
const display = process.argv.find((option) => option.startsWith('--display='))?.slice(10)
const bezel = new Bezel(...(display ?? '466x466:-1').split(/[x:]/).map(Number))
const scene = new Scene('1548', 'TUE, DEC 22', rows, read('pace', 2), bezel)
const { boatAt, dropsAt, laidAt, pearlsAt } = scene.water.layout
const size = bezel.tall

for (let i = 0; i < steps; i++) {
  if (i === steps - 10) {
    scene.water.strike(300, 340, 1.55)
  }

  scene.step(read('tilt', 0))
}

scene.second = read('second', 12)
scene.draw()
scene.draw()

// What each row of blocks looks like once it is shaded.
const shaded = new Map()
const { run } = Shade.prototype

Shade.prototype.run = function (j) {
  run.call(this, j)
  const at = (j & 7) * 768

  shaded.set(j, {
    tone: this.tone.slice(at, at + 768),
    cover: this.cover.slice(at, at + 768),
    span: this.spans[j & 7],
    clear0: this.clear0,
    clear1: this.clear1,
    extra: this.extras[j & 7],
    ink: this.face.shown.tiles[j],
  })
}

// The rows that differ from the last picture, as the painter names them.
const [from, rest0, rest1] = scene.shade.changed
const { frame, shade } = scene
const calm = shade.calm.slice()

shade.begin(frame, scene.second)
const dots = [shade.dotX, shade.dotY]
const expected = scene.draw().slice()
const { face } = shade
const { shown } = face

const program = parseAssembly(preprocess('native/ocean_paint.S'))
const cache = new TimedCache()
const code = new CodeCache()
const serial = process.argv.find((option) => option.startsWith('--knob='))?.slice(7)
const knob = serial && (await Knob.open(serial))
const machine = knob
  ? new KnobMachine(knob, 1 << 22)
  : new Machine(program, {
      bytes: 1 << 23,
      penalty: (address, size, store) => cache.wait(address, store, machine.cycles),
      device: cache,
    })
const memory = new Uint8Array(machine.view.buffer)
const names = []
let top = 0x20000

function place(array, onChip = false) {
  const at = (top + 63) & ~63

  memory.set(new Uint8Array(array.buffer, array.byteOffset, array.byteLength), at)
  top = at + array.byteLength
  if (onChip) {
    machine.keep?.(at, top)
  }

  return at
}

// The knob goes back to its app, whatever goes wrong.
process.on('uncaughtException', async (error) => {
  console.error(error)
  await knob?.close()
  process.exit(1)
})
await knob?.load(
  assembleForKnob(['native/ocean_paint.S'], { trace: process.argv.includes('--profile') }),
)

// Half of either cache; the other core uses the rest.
cache.ways = 4
code.ways = 4
cache.clear()
machine.fetch = (line) => code.touch(line)

// As many pixels to a row as the painter writes for this display, with room
// before and after that nothing may be written to.
const width = bezel.stride
const guard = 64
const strip = place(new Uint16Array(width * rows + 64 + 2 * guard)) + guard * 2
const work = place(shade.lanes, true)
const tones = place(shade.tones, true)
const pairs = new Int32Array(768)

for (let i = 0; i < 256; i++) {
  for (let n = 0; n < 3; n++) {
    pairs[n * 256 + i] = (shade.deep[i + n * 512] & 65535) | (shade.deep[i + n * 512 + 256] << 16)
  }
}

const chipped = process.argv.find((option) => option.startsWith('--chip='))?.slice(7) ?? ''
const places = {
  // Where the first column of the picture would be.
  strip: strip - bezel.shift * 2,
  y: 0,
  rows,
  fresh: 1,
  work,
  tones,
  constants: place(
    Uint8Array.from([
      ...program.data.get('ocean_paint_constants'),
      ...program.data.get('ocean_paint_words'),
    ]),
  ),
  frame: place(frame, chipped.includes('frame')),
  noise: place(shade.noise, chipped.includes('noise')),
  vignette: place(face.vignette),
  sun: place(shown.sun),
  glyph: place(shown.glyph),
  tiles: place(shown.tiles),
  ground: place(face.ground),
  picture: place(shown.picture),
  marks: place(face.marks),
  markRow: place(face.markRow),
  second: place(face.second),
  depths: place(pairs),
  seen: place(shade.seen),
  lefts: place(shade.lefts),
  rights: place(shade.rights),
  calm: place(calm),
  first: place(shade.first),
  next: place(shade.next),
  glass: place(face.glass),
  dotX: dots[0],
  dotY: dots[1],
  boat: boatAt * 4,
  drops: dropsAt * 4,
  pearls: pearlsAt * 4,
  laid: 0,
  laidFrom: 0,
  laidRows: 0,
  // Only the first watch's glass ends its rows by a circle.
  reach: bezel.first ? 219024 : 0x3fffffff,
  stride: width * 2,
  low: bezel.low,
  high: bezel.high,
  across: shade.across,
  down: shade.down,
  cells: shade.cells,
  half: face.half,
  band: face.bandTop,
  secondTop: face.secondTop,
  secondLeft: face.secondLeft,
  twiceX: bezel.twiceX,
  twiceY: bezel.twiceY,
}

places.laid = places.frame + laidAt * 4
const words = Object.entries(places).map(([name, value]) =>
  // All that the painter gets as a pointer.
  knob && value >= 0x20000 && !['boat', 'drops', 'pearls'].includes(name)
    ? machine.address(value)
    : value,
)
const call = place(Int32Array.from(words), true)
const stack = 0x1f000

names.push(...Object.keys(places))
// The memory of the water, with whatever the water left there.
const ahead = read('ahead', 0)
const lent = place(Uint8Array.from({ length: 33104 }, (_, i) => (i * 167 + 41) ^ (i >> 5)))

// What is on the chip: the stack, the strip, what the painter borrows and what
// the water works in.
cache.internal.push(
  [0, strip + width * 2 * rows],
  [work, work + 12960],
  [tones, tones + 12288],
  [lent, lent + 33104],
)
const set = (name, value) => machine.view.setInt32(call + names.indexOf(name) * 4, value, true)

// Shades the first rows of the water like the worker does, and says what it
// takes.
function layBy() {
  const from = Math.max(0, frame[0] - 2)
  const theirs = place(
    Int32Array.from({
      ...words,
      length: names.length,
    }),
  )
  const put = (name, value) => machine.view.setInt32(theirs + names.indexOf(name) * 4, value, true)

  put('work', lent)
  put('tones', lent + 12960)
  put('calm', lent + 12960 + 12288)
  machine.reset()
  const laid = machine.call(
    'ocean_lay_by',
    [theirs, from, ahead, places.laid, work + 10080, shade.awake],
    stack,
  )

  console.log(
    `${laid >>> 16} rows ahead from ${laid & 65535}, water from ${from}: ${machine.cycles} cycles, ${Math.round(cache.waited)} of them for memory`,
  )
  // The painter starts with nothing at hand, as it does without them.
  cache.clear()
  cache.waited = 0
  cache.lines = 0
  set('laidFrom', laid & 65535)
  set('laidRows', laid >>> 16)
}

function report() {
  if (process.argv.includes('--profile')) {
    for (const { name, calls, cycles } of machine.profile()) {
      console.log(String(cycles).padStart(10), String(calls).padStart(7), name)
    }
  }

  if (knob) {
    return
  }

  printWaits(machine, program, read('waits', 0))
  if (annotate) {
    console.log(machine.annotate(annotate, 1, read('least', 0)))
  }
}

if (process.argv.includes('--shade')) {
  machine.call('ocean_open', [call], stack)
  machine.reset()
  let differ = 0

  for (const [j, { tone, cover, span, clear0, clear1, extra, ink }] of shaded) {
    machine.call('ocean_shade', [call, j], stack)
    const at = tones + (j & 3) * 1536
    const tones16 = new Uint16Array(memory.buffer, at, 768)
    const covers16 = new Uint16Array(memory.buffer, at + 6144, 768)
    const wrong = new Map()

    for (let t = span & 15; t < ((span >> 4) & 15); t++) {
      for (let part = 0; part < 3; part++) {
        for (let k = 0; k < 24; k++) {
          const i = part * 256 + t * 24 + k
          const mine = tones16[i + 8]

          if (mine !== tone[i]) {
            const list = wrong.get(t) ?? []

            list.push(`tone ${part},${k}: ${mine.toString(16)} for ${tone[i].toString(16)}`)
            wrong.set(t, list)
          }

          if ((t < clear0 || t >= clear1) && covers16[i + 8] !== cover[i]) {
            const list = wrong.get(t) ?? []

            list.push(`cover ${part},${k}: ${covers16[i + 8]} for ${cover[i]}`)
            wrong.set(t, list)
          }
        }
      }
    }

    for (const [t, list] of wrong) {
      differ += list.length
      if (differ - list.length < 60) {
        const kind = [extra & 15, (extra >> 4) & 15, (extra >> 8) & 15, extra >> 12, (ink >> t) & 1]

        console.log(`j=${j} t=${t} [${kind}] ${list.length}: ${list.slice(0, 4).join(', ')}`)
      }
    }
  }

  console.log(
    `${shaded.size} rows of blocks: ${machine.cycles} cycles, ${machine.interlocks} of them waiting,`,
    `${differ} samples differ`,
  )
  process.exitCode = differ > 0 ? 1 : 0
  report()
}

if (!process.argv.includes('--shade')) {
  // Past the edge of the glass the two may differ: nothing shows there.
  const inside = (x, y) => bezel.rim(2 * x + 1 - bezel.twiceX, 2 * y + 1 - bezel.twiceY) <= 217500
  const wrong = new Map()
  let differ = 0
  let outside = 0
  let spilled = 0

  const ranges = process.argv.includes('--changed')
    ? [
        [from, rest0],
        [rest1, size],
      ]
    : [[0, size]]
  const strips = ranges.flatMap(([first, end]) =>
    Array.from({ length: Math.max(0, Math.ceil((end - first) / rows)) }, (_, n) => {
      const y = first + n * rows

      return [y, Math.min(rows, end - y), n === 0]
    }),
  )

  if (ahead > 0) {
    layBy()
  }

  machine.reset?.()
  await machine.send?.(strip, top)
  for (const [y, count, first] of strips) {
    set('y', y)
    set('rows', count)
    set('fresh', first ? 1 : 0)
    new Uint16Array(memory.buffer, strip - guard * 2, guard).fill(0x5aa5)
    new Uint16Array(memory.buffer, strip + width * count * 2, guard).fill(0x5aa5)
    await machine.send?.(call, call + names.length * 4)
    await machine.call('ocean_paint', [knob ? machine.address(call) : call], stack)
    await machine.receive?.(strip, strip + width * count * 2)
    const painted = new Uint16Array(memory.buffer, strip, width * count)
    const around = new Uint16Array(memory.buffer, strip - guard * 2, width * rows + 2 * guard)

    // Nothing before the first row, and nothing after the last.
    for (let i = 0; i < guard; i++) {
      if (around[i] !== 0x5aa5 || around[guard + width * count + i] !== 0x5aa5) {
        spilled++
      }
    }

    for (let i = 0; i < width * count; i++) {
      const at = y * width + i

      if (painted[i] === expected[at]) {
        continue
      }

      const line = y + Math.floor(i / width)
      const x = (i % width) + bezel.shift

      if (!inside(x, line)) {
        outside++
        continue
      }

      differ++
      const list = wrong.get(line) ?? []

      list.push(`${x}: ${painted[i].toString(16)} for ${expected[at].toString(16)}`)
      wrong.set(line, list)
    }
  }

  for (const [line, list] of [...wrong].slice(0, read('lines', 24))) {
    console.log(`y=${line} ${list.length}: ${list.slice(0, 5).join(', ')}`)
  }

  const painted = strips.reduce((sum, [, count]) => sum + count * width, 0)

  console.log(`${painted} pixels, ${cache.lines} lines of data and ${code.lines} of code fetched`)
  if (process.argv.includes('--traffic')) {
    const total = new Map()

    for (const [kilobyte, lines] of cache.traffic) {
      const at = kilobyte * 1024 + 512
      const [owner] = Object.entries(places)
        .filter(([, start]) => start > 0x10000 && start - 512 <= at)
        .sort((a, b) => b[1] - a[1])[0] ?? ['?']

      total.set(owner, (total.get(owner) ?? 0) + lines)
    }

    for (const [owner, lines] of [...total].sort((a, b) => b[1] - a[1])) {
      console.log(String(lines).padStart(8), owner)
    }
  }

  console.log(
    `one picture: ${machine.cycles} cycles, ${Math.round(cache.waited)} of them for memory,`,
    `${differ} pixels differ on the glass (${outside} past its edge), ${spilled} written outside the rows`,
  )
  process.exitCode = differ > 0 ? 1 : 0
  report()
}

await knob?.close()
