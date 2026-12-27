// Cycle counts for the ocean's water, pass by pass, from the code the board
// would run. Every pass is checked against water.ts to the last bit where it
// works in integers.
//
//   node scripts/cycles.mjs [--reuse | --assemble] [--profile] [--annotate=solve] [--frames=3] [--opening] [-f...]
//     [--pace=1] [--ways=4] [--traffic] [--chip=lanes,press]
//
// `--ways` is the worker's share of the 8 ways of the data cache, `--traffic`
// tells which arrays the lines belong to, and `--chip` puts more of them in the
// chip's own memory.
import module from 'node:module'
import { Board, compileWorker } from './board-cycles.mjs'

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

if (process.argv.includes('--paint')) {
  const { paintCycles } = await import('./paint-cycles.mjs')

  paintCycles(Scene, process.argv.slice(2))
  process.exit()
}

const options = process.argv.slice(2)
const annotate = options.find((o) => o.startsWith('--annotate='))?.slice(11)
const frames = Number(options.find((o) => o.startsWith('--frames='))?.slice(9) ?? 3)
const board = new Board(
  compileWorker({
    folder: 'ocean',
    sources: [
      'bezel.ts',
      'boat.ts',
      'listen.ts',
      'noise.ts',
      'shape.ts',
      'water.ts',
      'water.worker.ts',
    ],
    entry: 'water.worker.ts',
    plugins: ['native/plugin.mjs'],
    // Built without the storage a worker keeps apart from the app's, which the
    // emulator does not know. It costs about 100 cycles for each `Simd` call.
    apart: false,
    // A pass that is called once would disappear into its caller.
    options: [...options, '-fno-inline-functions-called-once'],
  }),
  {
    calls: {
      // Clearing a typed array is not worth emulating vector stores for.
      fillAll: (a) => {
        const at = board.view.getInt32(a[2] + 12, true)

        new Uint8Array(board.view.buffer).fill(0, at, at + board.view.getInt32(a[2] + 20, true) * 4)
      },
    },
  },
)

// A method that calls the others in a known order names them all.
function callees(...markers) {
  const starts = [...board.source.matchAll(/^[\w:<>]+ (gea_body_fn_decl_\w+)\([^\n]*\{$/gm)]
  const bodies = starts.map((m, n) =>
    board.source.slice(m.index + m[0].length, starts[n + 1]?.index),
  )
  const body = bodies.find((text) => markers.every((marker) => text.includes(marker)))
  const seen = []

  for (const [, name] of body.matchAll(/\b(gea_body_fn_decl_\w+?)(?:_stable_borrow)?\(gea_this/g)) {
    if (!seen.includes(name)) {
      seen.push(name)
    }
  }

  return seen
}

const find = (name) => {
  const labels = [...board.program.labels.keys()].filter((label) =>
    new RegExp(`${name}(_stable_borrow)?ERK`).test(label),
  )

  if (labels.length !== 1) {
    throw new Error(`${name}: ${labels.length} functions`)
  }

  return labels[0]
}

// What the worker does before the first picture: one kind of ripple of three.
if (options.includes('--opening')) {
  const { Noise } = await import('../ocean/noise.ts')
  const [lay] = callees('(4912)', '(8231)', '(1777)')
  const noise = new Noise()
  const kind = [10, 11, 8231, 16, 31, 0]
  const image = board.image(noise)

  board.measure('ripples', find(lay), [board.handle(image.at), ...kind])
  noise.lay(...kind)
  const { data } = image.seen.get(noise.texels)
  const texels = new Int16Array(board.view.buffer, data, noise.texels.length)

  board.report()
  if (options.includes('--profile')) {
    for (const { name, cycles, within, calls } of board.machine.profile().slice(0, 8)) {
      console.log([within, cycles, calls].map((n) => String(n).padStart(9)).join(' '), name)
    }
  }

  if (annotate) {
    const symbol = [...board.program.labels.keys()].find((label) => label.includes(annotate))

    console.log(board.machine.annotate(symbol, 1, 100))
  }

  console.log(`${texels.filter((texel, i) => texel !== noise.texels[i]).length} texels differ`)
  process.exit()
}

const step = callees('gea_this->lift = ', 'gea_this->tick = ')
const optics = callees('gea_this->offset0', 'gea_this->roll', 'gea_this->drops')
const names = {
  force: step[0],
  scatter: step[1],
  solve: step[2],
  skim: step[3],
  advect: step[4],
  // The first one turns the patterns over, which is next to nothing.
  densities: optics[1],
  distances: optics[2],
  fields: optics[3],
  light: optics[4],
  spray: optics[5],
  bubbles: optics[6],
  sail: optics[7],
}

if (options.includes('--names')) {
  console.log(step.length, optics.length, names)
}

// Sixtieths of a second that a step covers: 1 is 60 pictures a second.
const pace = Number(options.find((o) => o.startsWith('--pace='))?.slice(7) ?? 1)
// A display's width and height, then the radius of its corners or -1 if round.
const { Bezel } = await import('../ocean/bezel.ts')
const display = options.find((o) => o.startsWith('--display='))?.slice(10) ?? '466x466:-1'
const scene = new Scene(
  '1548',
  'TUE, DEC 22',
  24,
  pace,
  new Bezel(...display.split(/[x:]/).map(Number)),
)
const water = scene.water
const withFrame = ['fields', 'spray', 'bubbles']
const withBytes = ['fields', 'light']
const withSweeps = Math.floor(4.5 + pace * pace)
let worst = 0

function pass(name, sampled) {
  // What it takes besides the water.
  const extra = name === 'solve' ? [withSweeps] : []
  let seen = null

  if (sampled) {
    board.reset()
    const image = board.image(water)
    const args = [board.handle(image.at), ...extra]

    const frame = board.typedArray(scene.frame)

    if (withFrame.includes(name)) {
      image.seen.set(scene.frame, frame)
      args.push(board.handle(frame.at))
    }

    if (withBytes.includes(name)) {
      // The same memory, seen as bytes.
      const bytes = board.typedArray(scene.bytes)

      board.view.setInt32(bytes.at + 12, frame.data, true)
      image.seen.set(scene.bytes, { ...bytes, data: frame.data })
      args.push(board.handle(bytes.at))
    }

    board.cache.traffic.clear()
    board.cache.internal = lent
      .filter((field) => image.seen.has(water[field]))
      .map((field) => {
        const { data } = image.seen.get(water[field])

        return [data, data + water[field].byteLength]
      })
    board.measure(name, find(names[name]), args)
    seen = image.seen
    note(name, seen)
  }

  water[name](
    ...extra,
    ...(withFrame.includes(name) ? [scene.frame] : []),
    ...(withBytes.includes(name) ? [scene.bytes] : []),
  )

  for (const [value, record] of seen ?? []) {
    if (!ArrayBuffer.isView(value)) {
      continue
    }

    const got = new value.constructor(board.view.buffer, record.data, value.length)

    for (let k = 0; k < value.length; k++) {
      board.checked++
      if (got[k] !== value[k]) {
        const off = Math.abs(got[k] - value[k])

        worst = Math.max(worst, off)
        if (
          value instanceof Float32Array ? off > 1e-3 * Math.max(1, Math.abs(value[k])) : off > 2
        ) {
          mismatches.set(
            name,
            `${name}: ${value.constructor.name}(${value.length})[${k}] ${got[k]} != ${value[k]}`,
          )
        }
      }
    }
  }
}

const mismatches = new Map()
const traffic = new Map()
const lent =
  options
    .find((o) => o.startsWith('--chip='))
    ?.slice(7)
    .split(',') ?? []

board.cache.ways = Number(options.find((o) => o.startsWith('--ways='))?.slice(7) ?? 4)

// Adds up the lines of a pass by the arrays they belong to.
function note(name, seen) {
  const arrays = [...seen].filter(([item]) => ArrayBuffer.isView(item))

  for (const [kilobyte, lines] of board.cache.traffic) {
    const middle = kilobyte * 1024 + 512
    // The smallest view of the memory, where there are several.
    const [owner] = arrays
      .filter(([item, { data }]) => middle >= data - 511 && middle <= data + item.byteLength + 511)
      .map(([item]) => item)
      .sort((a, b) => a.byteLength - b.byteLength)
    const field = owner && Object.keys(water).find((key) => water[key] === owner)
    const key = `${name.padEnd(10)} ${field ?? (owner?.buffer === scene.frame.buffer ? 'frame' : 'other')}`

    traffic.set(key, (traffic.get(key) ?? 0) + lines / frames)
  }
}

// How the watch is held, and for how many steps before the first one measured.
const tilt = Number(options.find((o) => o.startsWith('--tilt='))?.slice(7) ?? 0)
const steps = Number(options.find((o) => o.startsWith('--steps='))?.slice(8) ?? 133)

for (let i = 0; i < steps - 13; i++) {
  if (i === steps - 33) {
    water.strike(300, 340, 1.55)
  }

  scene.step(tilt)
}

for (let n = 0; n < frames; n++) {
  for (let i = 0; i < 13; i++) {
    scene.step(tilt)
  }

  water.tick++
  for (const name of Object.keys(names)) {
    pass(name, true)
  }
}

// The boat is drawn into the same frame, outline by outline.
function drawBoat() {
  const { boat } = scene

  board.reset()
  const { at, seen } = board.image(boat)
  const self = board.handle(at)

  for (const shape of outlines) {
    const outline = board.view.getInt32(self, true) + seen.get(boat).fields[shape].offset

    board.measure(
      'boat',
      board.method('gea_arg_0, v0, v0);', '= ((0));'),
      [self, outline, 0x0dc41207],
      1,
    )
  }
}

const outlines = [
  'mast',
  'flag',
  'flag',
  'sailEdge',
  'sail',
  'hem',
  'jibEdge',
  'jib',
  'luff',
  'hullEdge',
  'hull',
  'band',
  'rail',
]

for (let n = 0; n < frames; n++) {
  drawBoat()
}

// The report counts one outline, and there are as many as this.
const boat = board.totals.get('boat')
const sum = board.report() + ((outlines.length - 1) * boat.cycles) / boat.runs
const lines = [...board.totals].reduce(
  (all, [name, { lines, runs }]) => all + (lines / runs) * (name === 'boat' ? outlines.length : 1),
  0,
)

if (options.includes('--traffic')) {
  for (const [key, count] of [...traffic].sort((a, b) => b[1] - a[1]).slice(0, 40)) {
    console.log(`${String(Math.round(count)).padStart(8)} lines  ${key}`)
  }
}

// A line costs about a microsecond while the other core is busy too: the watch
// takes 56 ms for what computes in 23 ms and moves 35,000 lines.
console.log(
  `${Math.round(lines).toLocaleString('en-US')} lines, so some ${(sum / 240000 + lines * 0.001).toFixed(0)} ms on the watch`,
)

console.log(
  `total     ${(sum / 240000).toFixed(3)} ms with ${withSweeps} sweeps  particles=${water.count} rims=${water.wetRims.reduce((sum, wet) => sum + wet)}  ${board.checked.toLocaleString('en-US')} values checked, largest difference ${worst}`,
)
for (const text of mismatches.values()) {
  console.log(`differs  ${text}`)
}

if (options.includes('--profile')) {
  const passes = new Map(
    Object.entries(names)
      .filter(([, method]) => method)
      .map(([name, method]) => [find(method), name]),
  )

  const top = Number(options.find((o) => o.startsWith('--top='))?.slice(6) ?? 24)

  console.log('   within       own    vector     calls')
  for (const { name, cycles, vector, within, calls } of board.machine.profile().slice(0, top)) {
    console.log(
      [within, cycles, vector, calls].map((n) => String(n).padStart(9)).join(' '),
      passes.get(name) ?? name,
    )
  }
}

if (annotate) {
  // A pass, or part of the name of any function `--profile` lists.
  const symbol = names[annotate]
    ? find(names[annotate])
    : [...board.program.labels.keys()].find((label) => label.includes(annotate))

  console.log(board.machine.annotate(symbol, frames, 100))
}
