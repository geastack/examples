// The other half of `cycles.mjs`: what it costs to paint one frame, in
// the strips the display asks for. Every pixel is compared with shade.ts.
import { readFileSync } from 'node:fs'
import { Board, compileWorker } from './board-cycles.mjs'

// Reaches every method the face calls, so that the compiler keeps them.
const bench = `import type { DedicatedWorkerGlobalScope, MessageEvent } from '@geastack/core'
import { Face } from './face'
import { Shade } from './shade'

const scope: DedicatedWorkerGlobalScope = self
const face = new Face()
const shade = new Shade(face)

scope.onmessage = (event: MessageEvent) => {
  const data = event.data

  if (typeof data === 'string' || data === null) {
    return
  }

  const out = new Uint16Array(data)
  const frame = new Int32Array(data)

  if (out[0] === 1) {
    face.show('1200', 'MON, JAN 1')
  }

  face.prepare('1201', out[1])
  face.drawSecond(out[2], out[3] === 1 ? 'ASM' : 'TS')
  shade.begin(frame, out[1])
  shade.paint(out, frame, out[1], out[2])
}
`

// Gives the generated methods of the face's classes their names back: they keep
// their order, and what sets up the fields comes before them.
function methodNames(source) {
  const names = new Map()
  const classes = new Map()

  for (const [, symbol, at, owner] of source.matchAll(
    /(gea_body_fn_decl_f\d+_(\d+))\(const gea::Ref<(gea_class_decl_\w+)>& gea_this/g,
  )) {
    classes.set(owner, (classes.get(owner) ?? new Map()).set(Number(at), symbol))
  }

  for (const name of ['face.ts', 'shade.ts', 'shape.ts']) {
    const text = readFileSync(new URL(`../ocean/${name}`, import.meta.url), 'utf8')

    for (const [, body] of text.matchAll(/^(?:export )?class \w+ \{$(.*?)^\}$/gms)) {
      const methods = [...body.matchAll(/^ {2}(?!constructor)(\w+)\([^{]*\{$/gm)]
      const fields = [...body.matchAll(/^ {2}(\w+)(?::[^=(\n]+)?(?: =.*)?$/gm)].slice(0, 6)
      const owner = [...classes.keys()].find((key) => {
        const [, struct] = new RegExp(`struct ${key} [^{;]*\\{(.*?)\\n\\};`, 's').exec(source) ?? []

        return struct && fields.every(([, field]) => new RegExp(`\\b${field}\\b`).test(struct))
      })

      if (owner && methods.length > 0) {
        const order = [...classes.get(owner)].sort((a, b) => a[0] - b[0]).slice(-methods.length)

        order.forEach(([, symbol], i) => names.set(symbol, `${name} ${methods[i][1]}`))
      }
    }
  }

  return names
}

// What the face draws once: the dial, and the picture for each new minute.
function openingCycles(board, face, options) {
  const symbols = new Map([...methodNames(board.source)].map(([symbol, name]) => [name, symbol]))
  const find = (name) => {
    const symbol = new RegExp(`${symbols.get(name)}(_stable_borrow)?E`)

    return [...board.program.labels.keys()].find((label) => symbol.test(label))
  }

  const row = 240
  const label = face.drawLabel('TUE, DEC 22')
  const levels = new Int32Array(256)
  const ramp = new Int32Array(4096).fill(3000)
  const { spare } = face

  face.ground.fill(0)
  face.prepare('1549', 5)
  board.reset()
  const { at, seen } = board.image(face)
  const self = board.handle(at)
  const lists = [label, levels, ramp].map((list) => board.handle(board.typedArray(list).at))

  // One row of each kind, from the middle of its range.
  board.measure('dial', find('face.ts groundRow'), [self, row, ...lists])
  board.measure('blur', find('face.ts blurRow'), [self, 60])
  for (const kind of ['picture', 'sample', 'light']) {
    board.measure(kind, find(`face.ts ${kind}Row`), [self, board.handle(seen.get(spare).at), 40])
  }

  face.groundRow(row, label, levels, ramp)
  const ground = new Uint16Array(board.view.buffer, seen.get(face.ground).data, face.ground.length)

  board.report()
  console.log(`${ground.filter((color, k) => color !== face.ground[k]).length} pixels differ`)
  if (options.includes('--profile')) {
    for (const { name, cycles, calls } of board.machine.profile().slice(0, 12)) {
      console.log(String(cycles).padStart(10), String(calls).padStart(7), name.slice(0, 80))
    }
  }
}

export function paintCycles(Scene, options) {
  const annotate = options.find((o) => o.startsWith('--annotate='))?.slice(11)
  const board = new Board(
    compileWorker({
      folder: 'ocean',
      sources: ['bezel.ts', 'boat.ts', 'face.ts', 'glyphs.ts', 'shade.ts', 'shape.ts', 'water.ts'],
      entry: 'paint.bench.ts',
      extra: { 'paint.bench.ts': bench },
      // A method that is called once would disappear into its caller.
      // Nor may it be cloned for the one caller here: the clone takes other
      // arguments than the method.
      options: [...options, '-fno-inline-functions-called-once', '-fno-ipa-sra', '-fno-ipa-cp'],
      worker: false,
    }),
    { bytes: 1 << 23 },
  )
  // How high the display's strips are depends on what the chip has to spare.
  const rows = Number(options.find((o) => o.startsWith('--rows='))?.slice(7) ?? 12)
  const read = (name, fallback) =>
    Number(options.find((o) => o.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback)
  const scene = new Scene('1548', 'TUE, DEC 22', rows, read('pace', 1))
  const steps = read('steps', 251)

  for (let i = 0; i < steps; i++) {
    if (i === steps - 10) {
      scene.water.strike(300, 340, 1.55)
    }

    scene.step(read('tilt', 0))
  }

  // The first picture finds no other below it, the ones after that do.
  scene.draw()
  scene.draw()
  const { frame, pixels, shade } = scene
  const expected = pixels.slice()
  const strip = new Uint16Array(466 * rows)
  const words = new Int32Array(strip.buffer)

  board.reset()
  shade.begin(frame, 12)
  const { at, seen } = board.image(shade)
  const out = board.typedArray(strip)
  const pairs = board.typedArray(words)
  const self = board.handle(at)
  const args = [board.handle(out.at), board.handle(pairs.at)]

  // The display hands out strips of its on-chip transfer buffer.
  board.cache.internal.push([out.data, out.data + strip.byteLength])
  // So do the two blocks the painter borrows, unless --external=lanes,tones
  // says that there was no room for one of them.
  const external = options.find((o) => o.startsWith('--external='))?.slice(11) ?? ''

  for (const name of ['lanes', 'tones']) {
    if (!external.split(',').includes(name)) {
      const { data } = seen.get(shade[name])

      board.cache.internal.push([data, data + shade[name].byteLength])
    }
  }

  board.cache.ways = Number(options.find((o) => o.startsWith('--ways='))?.slice(7) ?? 8)
  // Half of the code cache too; --code-chip=<pattern> puts functions on the chip.
  board.code.ways = Number(options.find((o) => o.startsWith('--code-ways='))?.slice(12) ?? 4)
  const kept = options.find((o) => o.startsWith('--code-chip='))?.slice(12)

  board.code.internal = kept ? new RegExp(kept) : null
  const paint = board.method('->follow', '->marked')

  // Calls to `Simd` never read it, but they check that it exists.
  const [, record] =
    /struct (gea_record_type_\d+) final \{\n(?:[^\n}]*;\n)*?[^\n]* sumWindowsU8;/.exec(board.source)
  const [, simd] = new RegExp(`gea::Ref<${record}> (gea_global_decl_\\w+);`).exec(board.source)

  board.global(simd, board.allocate(1024))
  if (options.includes('--opening')) {
    return openingCycles(board, scene.shade.face, options)
  }

  let differ = 0
  // Which pixels are wrong, by blocks of 16.
  const places = new Map()

  // What comes before the first strip.
  board.measure('sort', board.method('->first', '->next', '!->glass'), [self])
  board.measure('stir', board.method('->picture', '->rest0', '->rest1'), [self])
  for (let y = 0; y < 466; y += rows) {
    const count = Math.min(rows, 466 - y)

    // No origin: the optional argument is two words, both zero.
    board.measure(`y=${String(y).padStart(3)}`, paint, [self, ...args, y, count, 0, 0, 0])
    // One strip follows the other.
    board.cache.warm = true
    const got = new Uint16Array(board.view.buffer, out.data, 466 * count)

    for (let k = 0; k < got.length; k++) {
      const wanted = expected[y * 466 + k]

      // Nobody sees what is past the edge of the glass.
      const dx = (k % 466) - 232.5
      const dy = y + Math.floor(k / 466) - 232.5

      if (got[k] !== wanted && dx * dx + dy * dy <= 233 * 233) {
        const place = `x=${(k % 466) & ~15} y=${(y + Math.floor(k / 466)) & ~15}`

        differ++
        if (!places.has(place)) {
          places.set(place, { count: 0, got: got[k].toString(16), wanted: wanted.toString(16) })
        }

        places.get(place).count++
      }
    }
  }

  board.cache.warm = false
  const cycles = board.report()

  console.log(`frame     ${(cycles / 240000).toFixed(3)} ms, ${differ} pixels differ on the glass`)
  for (const [place, { count, got, wanted }] of [...places].slice(0, 24)) {
    console.log(`  ${place}: ${count}, the first ${got} instead of ${wanted}`)
  }

  if (options.includes('--code')) {
    const known = methodNames(board.source)
    const sizes = new Map()

    for (const { owner, op } of board.program.code) {
      sizes.set(owner, (sizes.get(owner) ?? 0) + (op.endsWith('.n') ? 2 : 3))
    }

    const rows = [...board.code.traffic].sort((a, b) => b[1] - a[1])

    console.log(`${rows.reduce((sum, [, lines]) => sum + lines, 0)} lines of code fetched`)
    for (const [owner, lines] of rows.slice(0, 60)) {
      const short = /gea_body_fn_decl_f\d+_\d+/.exec(owner)?.[0] ?? owner

      console.log(
        `${String(lines).padStart(8)} lines ${String(sizes.get(owner)).padStart(6)} bytes  ${(known.get(short) ?? short).slice(0, 80)}`,
      )
    }
  }

  if (options.includes('--traffic')) {
    const total = new Map()
    const owners = [...seen].filter(([item]) => ArrayBuffer.isView(item))
    const named = (item) => {
      for (const holder of [shade, shade.face, shade.boat, shade.face.shown, shade.face.spare]) {
        const name = Object.keys(holder).find((key) => holder[key]?.buffer === item.buffer)

        if (name) {
          return `${holder.constructor.name}.${name}`
        }
      }

      return '?'
    }

    for (const [kilobyte, lines] of board.cache.traffic) {
      const middle = kilobyte * 1024 + 512
      const owner = owners.find(
        ([item, { data }]) =>
          middle >= data - item.byteOffset - 511 &&
          middle <= data - item.byteOffset + item.buffer.byteLength + 511,
      )
      let name = owner ? named(owner[0]) : 'other'

      if (name === 'Shade.lanes') {
        const lane = (middle - owner[1].data) >> 1

        // Fourteen slots of 360 lanes come first (shade.ts).
        name += lane < 5040 ? ` s${(lane / 360) | 0}` : ' tables'
      }

      total.set(name, (total.get(name) ?? 0) + lines)
    }

    for (const [name, lines] of [...total].sort((a, b) => b[1] - a[1]).slice(0, 34)) {
      console.log(`${String(lines).padStart(8)} lines  ${name}`)
    }
  }

  if (options.includes('--profile')) {
    const known = methodNames(board.source)

    console.log('   within       own    vector  calls')
    for (const { name, calls, cycles: own, vector, within } of board.machine
      .profile()
      .sort((a, b) => b.within - a.within)
      .slice(0, 70)) {
      const short = /gea_body_fn_decl_f\d+_\d+/.exec(name)?.[0] ?? name
      const counts = [within, own, vector].map((n) => String(Math.round(n)).padStart(9))

      console.log(
        `${counts.join(' ')} ${String(calls).padStart(6)}  ${(known.get(short) ?? short).slice(0, 90)}`,
      )
    }
  }

  if (annotate) {
    const { labels } = board.machine.program
    const symbol = [...labels.keys()].find((name) => name.includes(annotate))

    console.log(
      board.machine.annotate(
        symbol ?? board.method(annotate),
        1,
        Number(options.find((o) => o.startsWith('--least='))?.slice(8) ?? 2000),
      ),
    )
  }
}
