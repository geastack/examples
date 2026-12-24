// Compiles a worker for the board and runs its compiled functions on real
// data, offline: no firmware build and no board. Objects are mirrored into the
// emulated memory, and what a function leaves there can be compared with the
// same TypeScript running here, so a listing that is fast and wrong fails.
//
// The times leave out memory stalls. `lines` counts the cache lines a call
// would fetch or write back starting cold; on the board each costs roughly a
// microsecond of external RAM.
//
// Needs one earlier `gea build` of this app for its target flags.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  Machine,
  findFunction,
  parseAssembly,
} from '../../../../compiler/scripts/xtensa-cycles.mjs'
import { workerCompileFlags } from '../../../../targets/targets/cmake/geatsc-generated-archive-build.mjs'

const app = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const root = path.join(app, '../../..')
const build = path.join(
  root,
  'examples/.gea/build/esp32-s3-m5stack-stopwatch/app-builds/tiny-ocean',
)
const output = path.join(build, 'apps/tiny-ocean')
const HEAP = 0x10000
const STACK = 0xf000

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28 })

  if (result.status !== 0) {
    // Templates make for lines of many kilobytes: what is wrong stands at their end.
    const told = result.stderr.split('\n').filter((line) => /error|limit|constant/i.test(line))

    throw new Error(
      `${path.basename(command)} failed\n${told
        .slice(0, 12)
        .map((line) => line.slice(-300))
        .join('\n')}`,
    )
  }

  return result.stdout
}

// The commands `gea build` runs for a worker, without the firmware around it.
// `sources` are the app's modules; `extra` maps file names to their text.
// A `worker` gets the flags of one, and keeps its globals apart from the
// application's unless `apart` says otherwise. `plugins` are the app's own
// compiler plugins.
export function compileWorker({
  folder,
  sources,
  entry,
  extra = {},
  options = [],
  worker = true,
  apart = worker,
  plugins = [],
}) {
  const staged = path.join(output, 'gea-embedded-compat-src', folder)
  const unit = path.basename(entry, '.ts')
  const id = `gea_worker_${unit.replace(/\W/g, '_')}`
  const target = path.join(output, `worker-${unit.replace(/\W/g, '-')}`)
  const tag = options.find((o) => o.startsWith('--tag='))?.slice(6)
  const generated = path.join(target, `${unit}.cpp`)
  const listing = path.join(target, `${unit}${tag ? `.${tag}` : ''}.lst`)

  if (!options.includes('--reuse')) {
    if (!options.includes('--assemble')) {
      fs.mkdirSync(staged, { recursive: true })
      fs.mkdirSync(target, { recursive: true })
      for (const name of sources) {
        fs.copyFileSync(path.join(app, folder, name), path.join(staged, name))
      }

      for (const [name, text] of Object.entries(extra)) {
        fs.writeFileSync(path.join(staged, name), text)
      }

      run('node', [
        '--stack_size=8192',
        path.join(root, 'compiler/dist/cli.js'),
        'compile',
        path.join(staged, entry),
        '--out-dir',
        target,
        '--target',
        'cpp',
        '--plugin',
        path.join(root, 'core/packages/geatsc-plugin-gea/dist/index.js'),
        ...plugins.flatMap((plugin) => ['--plugin', path.join(app, plugin)]),
        '--entry-symbol',
        `${id}_top_level`,
        '--isolate-symbols',
        ...(apart ? ['--realm-storage'] : []),
        '--plugin-option',
        `gea.microtasks-namespace=gea::framework::app::generated::${id}`,
      ])
    }

    const ninja = fs.readFileSync(path.join(build, 'build.ninja'), 'utf8')
    const compiler = /-DGEA_GEATSC_CXX_COMPILER=(\S+)/.exec(ninja)[1]
    const probed = path.join(target, `${unit}.probe.cpp`)
    const source = fs.readFileSync(generated, 'utf8')

    fs.writeFileSync(probed, source + probes(source))
    run(
      compiler,
      [
        // The worker's own runtime header has to win over the application's.
        '-I',
        target,
        '@esp-idf/main/CMakeFiles/geatsc_active_archive.CXX.rsp',
        // The same choices a device build makes for a worker, or for the app.
        ...(worker ? workerCompileFlags(compiler, ['-O2']) : ['-O2']),
        ...options.filter((o) => o.startsWith('-f') || o.startsWith('--param')),
        '-g0',
        '-w',
        '-S',
        probed,
        '-o',
        listing,
      ],
      build,
    )
  }

  return { source: fs.readFileSync(generated, 'utf8'), listing: fs.readFileSync(listing, 'utf8') }
}

// An assembly file of the app as the emulator reads it: a line for each
// instruction, and sums of numbers worked out.
export function preprocess(file) {
  const tools = path.join(os.homedir(), '.espressif/tools/xtensa-esp-elf')
  const newest = fs.readdirSync(tools).sort().at(-1)
  const compiler = path.join(tools, newest, 'xtensa-esp-elf/bin/xtensa-esp32s3-elf-gcc')

  // The assembler works out what the macros leave behind, such as 16 + (3) * 4.
  const worked = (argument) =>
    /^[-+*&()\s\dxa-f]*[-+*&(][-+*&()\s\dxa-f]*$/i.test(argument) && /\d\D+\d|\(/.test(argument)
      ? String(Function(`return ${argument}`)())
      : argument

  return run(compiler, ['-E', '-P', path.join(app, file)])
    .split(/[;\n]/)
    .map((line) => {
      const [, head, rest] = /^(\s*(?:[^\s.]\S*|\.word|\.short)\s+)(.*)$/.exec(line) ?? []

      return rest ? head + rest.split(',').map(worked).join(',') : line
    })
    .join('\n')
}

// Generated classes name their fields as the TypeScript does.
function classes(source) {
  return [...source.matchAll(/^struct (gea_class_decl_\w+) final \{\n([\s\S]*?)^\}/gm)].map(
    ([, name, body]) => {
      const fields = []

      for (const line of body.split('\n')) {
        if (line.includes(' static ')) {
          // The method state may come first; everything after the fields may not.
          if (fields.length > 0) {
            break
          }

          continue
        }

        const field = /^ {2}([\w:<>, ]+?) (\w+)(?:\{.*\}| = .*)?;$/.exec(line)

        if (field) {
          fields.push({ type: field[1], name: field[2] })
        }
      }

      return { name, fields }
    },
  )
}

// Has the compiler write down where it puts every field.
function probes(source) {
  return classes(source)
    .map(({ name, fields }) => {
      const offsets = fields.map((f) => `__builtin_offsetof(${name}, ${f.name})`)

      return `\nextern "C" __attribute__((used)) const unsigned probe_${name}[] = {sizeof(${name}), ${offsets.join(', ')}};`
    })
    .join('')
}

// The data cache in front of PSRAM: 64 KiB, 8 ways, 64 byte lines, write back.
// Counts the lines fetched and returned when it starts empty, which is what
// the work on the other core leaves behind in the worst case.
export class Cache {
  tags = new Int32Array(1024)
  dirty = new Uint8Array(1024)
  used = new Float64Array(1024)
  time = 0
  lines = 0
  // How many of the 8 ways this program gets; the other core uses the rest.
  ways = 8
  // Set to go into a call with what the one before it left behind.
  warm = false
  // Memory that is on the chip, as [first, end) pairs.
  internal = []
  // Lines by the kilobyte they belong to, over all runs.
  traffic = new Map()

  clear() {
    this.lines = 0
    if (this.warm) {
      return
    }

    this.tags.fill(-1)
    this.dirty.fill(0)
  }

  touch(address, store) {
    if (address < HEAP || this.internal.some(([from, to]) => address >= from && address < to)) {
      return
    }

    const line = address >>> 6
    const set = (line & 127) * 8
    let way = set

    this.time++
    for (let k = set; k < set + this.ways; k++) {
      if (this.tags[k] === line) {
        this.used[k] = this.time
        this.dirty[k] |= store ? 1 : 0

        return
      }

      if (this.used[k] < this.used[way]) {
        way = k
      }
    }

    this.lines += 1 + this.dirty[way]
    this.traffic.set(address >>> 10, (this.traffic.get(address >>> 10) ?? 0) + 1 + this.dirty[way])
    this.tags[way] = line
    this.used[way] = this.time
    this.dirty[way] = store ? 1 : 0
  }
}

// The same cache with the time it takes, and with its engine that fetches lines
// in the background: 120 cycles a line, 100 more where a written one has to go
// first, measured on the watch with the other core at rest. One line is under
// way at a time, whoever asked for it.
export class TimedCache extends Cache {
  ready = new Float64Array(1024)
  // Until when the memory is busy.
  busy = 0
  next = 0
  left = 0
  asked = { address: 0, size: 0 }
  starts = 0
  waited = 0
  ahead = 0

  clear() {
    super.clear()
    this.ready.fill(0)
    this.busy = 0
    this.left = 0
  }

  find(line) {
    const set = (line & 127) * 8

    for (let k = set; k < set + this.ways; k++) {
      if (this.tags[k] === line) {
        return k
      }
    }

    return -1
  }

  // Puts a line in, and says when it is there.
  fetch(line, now) {
    const set = (line & 127) * 8
    let way = set

    for (let k = set; k < set + this.ways; k++) {
      if (this.used[k] < this.used[way]) {
        way = k
      }
    }

    this.time++
    this.lines += 1 + this.dirty[way]
    this.traffic.set(line >> 4, (this.traffic.get(line >> 4) ?? 0) + 1 + this.dirty[way])
    this.busy = Math.max(now, this.busy) + 120 + 100 * this.dirty[way]
    this.tags[way] = line
    this.used[way] = this.time
    this.dirty[way] = 0
    this.ready[way] = this.busy

    return way
  }

  // What the engine has got around to by now.
  advance(now) {
    while (this.left > 0 && this.busy < now) {
      if (this.find(this.next) < 0) {
        this.fetch(this.next, this.busy)
        this.ahead++
      } else {
        this.busy += 4
      }

      this.next++
      this.left--
    }
  }

  // How long this access keeps the core waiting.
  wait(address, store, now) {
    if (address < HEAP || this.internal.some(([from, to]) => address >= from && address < to)) {
      return 0
    }

    this.advance(now)
    let way = this.find(address >>> 6)

    if (way < 0) {
      way = this.fetch(address >>> 6, now)
    }

    this.used[way] = ++this.time
    this.dirty[way] |= store ? 1 : 0
    const late = Math.max(0, this.ready[way] - now)

    this.waited += late

    return late
  }

  // Its registers.
  read(address, now) {
    this.advance(now)

    return { value: this.left > 0 ? 0 : 2, cycles: 30 }
  }

  write(address, value, now) {
    this.advance(now)
    if (address === 0x600c4044) {
      this.asked.address = value
    } else if (address === 0x600c4048) {
      this.asked.size = value
    } else if (value & 1) {
      // The chip stops with a cache error if it is sent to its own memory.
      const { address: from, size } = this.asked
      const to = from + size * 64

      if (size < 1 || from < HEAP || this.internal.some(([a, b]) => from < b && to > a)) {
        throw new Error(`fetches ${size} lines from 0x${from.toString(16)}, which is on the chip`)
      }

      this.next = this.asked.address >>> 6
      this.left = this.asked.size
      this.busy = Math.max(this.busy, now)
      this.starts++
    }

    return 30
  }
}

// The code cache both cores share: 32 KiB, 8 ways, 32 byte lines. Functions the
// linker keeps on the chip never go through it.
export class CodeCache {
  tags = new Int32Array(1024).fill(-1)
  used = new Float64Array(1024)
  time = 0
  lines = 0
  // How many of the 8 ways this program gets.
  ways = 8
  // More functions to count as on the chip, by their symbols.
  internal = null
  // Lines by the function they belong to, over all runs.
  traffic = new Map()

  touch({ block, owner, internal }) {
    if (internal || this.internal?.test(owner)) {
      return
    }

    const set = (block & 127) * 8
    let way = set

    this.time++
    for (let k = set; k < set + this.ways; k++) {
      if (this.tags[k] === block) {
        this.used[k] = this.time

        return
      }

      if (this.used[k] < this.used[way]) {
        way = k
      }
    }

    this.lines++
    this.traffic.set(owner, (this.traffic.get(owner) ?? 0) + 1)
    this.tags[way] = block
    this.used[way] = this.time
  }
}

export class Board {
  cache = new Cache()
  code = new CodeCache()
  buffers = new Map()
  top = HEAP
  checked = 0
  totals = new Map()

  constructor({ source, listing }, { bytes = 1 << 22, calls = {} } = {}) {
    this.source = source
    this.program = parseAssembly(listing)
    this.layouts = classes(source).map(({ name, fields }) => {
      const words = new RegExp(`^probe_${name}:\\n((?:\\s+\\.word\\s+\\d+\\n)+)`, 'm').exec(listing)

      if (!words) {
        throw new Error(`no layout for ${name}`)
      }

      const [size, ...offsets] = [...words[1].matchAll(/\d+/g)].map(Number)

      return {
        name,
        size,
        fields: Object.fromEntries(
          fields.map((f, n) => [f.name, { offset: offsets[n], type: f.type }]),
        ),
      }
    })
    this.machine = new Machine(this.program, {
      bytes,
      penalty: (address, size, store) => {
        this.cache.touch(address, store)

        return 0
      },
      calls: {
        // A read past the end answers undefined in JavaScript and aborts here.
        failIndexAt: (args) => {
          throw new Error(`index ${args.slice(2, 8).join(' ')} is out of range`)
        },
        ...calls,
      },
    })
    this.machine.fetch = (line) => this.code.touch(line)
    this.view = this.machine.view
  }

  // A generated method body runs from its signature to the next one.
  method(...markers) {
    const starts = [...this.source.matchAll(/^[\w:<>]+ (gea_body_fn_decl_\w+)\([^\n]*\{$/gm)]
    const found = starts.filter((m, n) => {
      const body = this.source.slice(m.index + m[0].length, starts[n + 1]?.index)

      // A marker after an exclamation mark must not be there.
      return markers.every((m) => (m[0] === '!' ? !body.includes(m.slice(1)) : body.includes(m)))
    })

    if (found.length !== 1) {
      throw new Error(`${markers.join(' + ')}: ${found.length} methods match`)
    }

    return findFunction(this.program, `${found[0][1]}ERK`)
  }

  reset() {
    new Uint8Array(this.view.buffer).fill(0)
    this.top = HEAP
    this.buffers = new Map()
  }

  // Every object follows a reference count and the bit that keeps releases out
  // of the cycle buffer. The worker's globals own everything passed in.
  allocate(bytes) {
    const at = Math.ceil(this.top / 16) * 16 + 16

    this.top = at + bytes
    this.view.setInt32(at - 16, 2, true)
    this.view.setInt32(at - 12, -0x80000000, true)

    return at
  }

  // Views of one buffer share its bytes, as they do in JavaScript.
  typedArray(array) {
    const { view, buffers } = this
    const at = this.allocate(48)

    if (!buffers.has(array.buffer)) {
      const data = this.allocate(array.buffer.byteLength)

      buffers.set(array.buffer, { buffer: this.allocate(96), data })
      new Uint8Array(view.buffer).set(new Uint8Array(array.buffer), data)
    }

    const { buffer, data } = buffers.get(array.buffer)

    view.setInt32(at, buffer, true)
    view.setInt32(at + 4, buffer, true)
    view.setInt32(at + 12, data + array.byteOffset, true)
    view.setInt32(at + 20, array.length, true)

    return { at, data: data + array.byteOffset, array }
  }

  // Methods take references to handles.
  handle(object) {
    const at = this.allocate(4)

    this.view.setInt32(at, object, true)

    return at
  }

  // Points one of the program's globals at an object.
  global(name, object) {
    const symbol = [...this.program.literals.values()].find((value) => value.endsWith(`${name}E`))

    this.program.data.set(symbol, new Uint8Array(new Int32Array([object]).buffer))
  }

  // Mirrors an object and all it reaches: one record per object, handles as
  // addresses, typed arrays as header, buffer and data.
  image(value) {
    const { view } = this
    const seen = new Map()
    const object = (item) => {
      if (item === null || item === undefined) {
        return 0
      }

      if (seen.has(item)) {
        return seen.get(item).at
      }

      if (ArrayBuffer.isView(item)) {
        const record = this.typedArray(item)

        seen.set(item, record)

        return record.at
      }

      if (Array.isArray(item)) {
        const at = this.allocate(128)
        const cells = this.allocate(item.length * 4)

        seen.set(item, { at })
        view.setInt32(at, cells, true)
        view.setInt32(at + 4, item.length, true)
        item.forEach((element, n) => view.setInt32(cells + n * 4, object(element), true))

        return at
      }

      const names = Object.keys(item)
      const layout = this.layouts.find(({ fields }) => names.every((name) => name in fields))

      if (!layout) {
        const missing = this.layouts
          .map(({ fields }) => names.filter((name) => !(name in fields)))
          .sort((a, b) => a.length - b.length)[0]

        throw new Error(`no generated class has the field ${missing[0]} beside ${names[0]}`)
      }

      const at = this.allocate(layout.size)

      seen.set(item, { at, fields: layout.fields })
      for (const name of names) {
        const { offset, type } = layout.fields[name]
        const field = item[name]

        if (type === 'float') {
          view.setFloat32(at + offset, field, true)
        } else if (type === 'double') {
          view.setFloat64(at + offset, field, true)
        } else if (type === 'bool') {
          view.setUint8(at + offset, field ? 1 : 0)
        } else if (typeof field === 'object') {
          view.setInt32(at + offset, object(field), true)
        } else if (typeof field === 'number') {
          view.setInt32(at + offset, field, true)
        }
      }

      return at
    }

    return { at: object(value), seen }
  }

  // Runs a method. GCC's clone of one takes its object as a plain pointer:
  // `clone` says which argument that is.
  measure(name, symbol, args, clone = 0) {
    const { machine, cache, view, totals } = this

    machine.cycles = machine.instructions = machine.interlocks = machine.branches = 0
    machine.routines = {}
    cache.clear()
    this.code.lines = 0
    if (symbol.includes('$isra')) {
      args = args.map((at, n) => (n === clone ? view.getInt32(at, true) : at))
    }

    let result

    try {
      result = machine.call(symbol, args, STACK)
    } catch (error) {
      error.message = `${name}: ${error.message}`
      throw error
    }

    const total = totals.get(name) ?? {
      runs: 0,
      lines: 0,
      code: 0,
      stack: 0,
      cycles: 0,
      instructions: 0,
      interlocks: 0,
      branches: 0,
      routines: {},
    }

    total.runs++
    total.lines += cache.lines
    total.code += this.code.lines
    total.stack = Math.max(total.stack, STACK - machine.deepest)
    for (const key of ['cycles', 'instructions', 'interlocks', 'branches']) {
      total[key] += machine[key]
    }

    for (const [routine, count] of Object.entries(machine.routines)) {
      total.routines[routine] = (total.routines[routine] ?? 0) + count
    }

    totals.set(name, total)

    return result
  }

  report() {
    let cycles = 0

    for (const [name, t] of this.totals) {
      const per = (value) => Math.round(value / t.runs).toLocaleString('en-US')

      cycles += t.cycles / t.runs
      console.log(
        `${name.padEnd(9)} ${(t.cycles / t.runs / 240000).toFixed(3)} ms  cycles=${per(t.cycles)} instructions=${per(t.instructions)} interlocks=${per(t.interlocks)} branches=${per(t.branches)} lines=${per(t.lines)} code=${per(t.code)} stack=${t.stack}`,
      )
      const routines = Object.entries(t.routines)

      if (routines.length > 0) {
        console.log(
          `          ${routines.map(([routine, count]) => `${routine}×${per(count)}`).join(' ')}`,
        )
      }
    }

    return cycles
  }
}

// The instructions that waited the longest, for memory or for each other.
export function printWaits(machine, { code, labels }, count) {
  const named = [...labels].sort((x, y) => x[1] - y[1])

  Array.from(machine.spent, (cycles, at) => [cycles - machine.counts[at], at])
    .sort((x, y) => y[0] - x[0])
    .slice(0, count)
    .forEach(([cycles, at]) => {
      const [label, from] = named.findLast(([, index]) => index <= at)

      console.log(
        `${String(cycles).padStart(10)} of ${machine.counts[at]} at ${label}+${at - from}:`,
        code[at].text.trim().replace(/\s+/g, ' '),
      )
    })
}
