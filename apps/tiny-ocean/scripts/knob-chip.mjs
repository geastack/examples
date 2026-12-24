// Runs assembly for the ESP32-S31 on a connected DesKnob, without building or
// flashing firmware: its debugger puts the code and the data in memory, starts
// core 1, which has the vector unit, and reads back what is left there and how
// many cycles it took. The app on the knob is gone from then on, so the knob
// restarts at the end.
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const app = fileURLToPath(new URL('..', import.meta.url))
const output = path.join(app, '../../.gea/build/esp32-s31-viewe-desknob/app-builds/tiny-ocean')
const tools = path.join(os.homedir(), '.espressif/tools')
const newest = (tool, inside) => {
  const versions = fs.readdirSync(path.join(tools, tool)).sort()

  return path.join(tools, tool, versions.at(-1), inside)
}

const PORT = 6679
// The app's own code lies here, where the processor may fetch from.
const CODE = 0x2f004000
const CODE_END = 0x2f017000
const STACK = 0x2f03c000
// The words that tell core 1 what to call, and that tell how it went.
const TASK = 0x2f03c000
const DONE = 0x600d
// Where the notes of when each function starts and ends go on, see ocean_chip.h,
// and where they start.
const TRACE = 0x2f03c080
const NOTES = 0x2f050000
// In the chip's ROM: writes back what the data cache still has, and forgets it.
// The debugger reads and writes the memory behind that cache.
const CLEAN = 0x2f800604
const DATA_CACHE = 0x10
const BLOCK = 1024

export const chipMemory = { start: 0x2f040000, end: 0x2f07c000 }
export const outerMemory = { start: 0x50800000, end: 0x50c00000 }

// Takes a core over from the app: no interrupts, a stack of its own, and faults
// that stop it.
const start = `
    .option arch, +zicsr
    .text
    .global knob_rest, knob_start
knob_rest:
    csrci mstatus, 8
1:  j 1b
    .balign 4
knob_nothing:
    ret
    .balign 4
knob_start:
    csrci mstatus, 8
    li t0, 0x6000
    csrs mstatus, t0
    csrwi 0x7f1, 1
    csrwi 0x7f2, 1
    la t0, knob_fault
    ori t0, t0, 3
    csrw mtvec, t0
    fence.i
    li sp, ${STACK}
    li s2, ${TASK}
    li a0, ${DATA_CACHE}
    li t0, ${CLEAN}
    jalr t0
    lw s3, 0(s2)
    lw a0, 4(s2)
    lw a1, 8(s2)
    lw a2, 12(s2)
    lw a3, 16(s2)
    lw a4, 20(s2)
    lw a5, 24(s2)
    li s4, 0x5a5a5a5a
    mv s5, s4
    mv s6, s4
    mv s7, s4
    mv s8, s4
    mv s9, s4
    mv s10, s4
    mv s11, s4
    mv s0, s4
    mv s1, s4
    fmv.w.x fs0, s4
    fmv.w.x fs1, s4
    csrr t0, mcycle
    sw t0, 28(s2)
    jalr s3
    csrr t0, mcycle
    li s2, ${TASK}
    sw t0, 32(s2)
    sw a0, 36(s2)
    # What a function has to leave as it was.
    li t1, 0x5a5a5a5a
    li t2, ${STACK}
    xor t2, t2, sp
    xor t0, s0, t1
    or t2, t2, t0
    xor t0, s1, t1
    or t2, t2, t0
    xor t0, s4, t1
    or t2, t2, t0
    xor t0, s5, t1
    or t2, t2, t0
    xor t0, s6, t1
    or t2, t2, t0
    xor t0, s7, t1
    or t2, t2, t0
    xor t0, s8, t1
    or t2, t2, t0
    xor t0, s9, t1
    or t2, t2, t0
    xor t0, s10, t1
    or t2, t2, t0
    xor t0, s11, t1
    or t2, t2, t0
    fmv.x.w t0, fs0
    xor t0, t0, t1
    or t2, t2, t0
    fmv.x.w t0, fs1
    xor t0, t0, t1
    or t2, t2, t0
    sw t2, 40(s2)
    li a0, ${DATA_CACHE}
    li t0, ${CLEAN}
    jalr t0
    li t0, ${DONE}
    sw t0, 44(s2)
    ebreak
    j .
    .balign 64
knob_fault:
    li s2, ${TASK}
    csrr t0, mcause
    sw t0, 48(s2)
    csrr t0, mepc
    sw t0, 52(s2)
    csrr t0, mtval
    sw t0, 56(s2)
    li t0, 0xbad
    sw t0, 44(s2)
    ebreak
    j .
`

function run(tool, args, input) {
  const command = path.join(
    newest('riscv32-esp-elf', 'riscv32-esp-elf/bin'),
    `riscv32-esp-elf-${tool}`,
  )
  const { status, stdout, stderr } = spawnSync(command, args, { input, encoding: 'utf8', cwd: app })

  if (status !== 0) {
    throw new Error(`${tool}: ${stderr.split('\n').slice(0, 30).join('\n')}`)
  }

  return stdout
}

// The code of `sources`, assembled as the firmware does it, at the place it runs
// from. `trace` has them note when each function starts and ends.
export function assembleForKnob(sources, { extra = '', trace = false } = {}) {
  const flags = [
    ...(trace ? [`-DOCEAN_TRACE=${TRACE}`] : []),
    '-march=rv32imafcb_zicsr_zifencei_zcb_zcmp_zcmt_xesploop_xespv',
    '-mabi=ilp32f',
    '-DCONFIG_IDF_TARGET_ESP32S31=1',
  ]
  const texts = [
    `${start}\n${extra}`,
    ...sources.map((file) => `#include "${path.join(app, file)}"`),
  ]
  const objects = texts.map((text, n) => {
    const object = path.join(output, `ocean-check-${n}.o`)

    run('gcc', [...flags, '-x', 'assembler-with-cpp', '-c', '-', '-o', object], text)

    return object
  })
  const image = path.join(output, 'ocean-check.elf')

  run('gcc', [
    ...flags,
    '-nostdlib',
    `-Wl,-Ttext=0x${CODE.toString(16)}`,
    '-Wl,-e,knob_start',
    '-Wl,--no-relax',
    ...objects,
    '-o',
    image,
  ])
  const symbols = new Map(
    run('nm', [image])
      .split('\n')
      .map((line) => line.split(' '))
      .filter((parts) => parts.length === 3)
      .map(([at, , name]) => [name, parseInt(at, 16)]),
  )
  const parts = run('objdump', ['-h', image])
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter(
      (words) => /^\d+$/.test(words[0]) && /^\.(text|rodata|data|srodata|sdata)/.test(words[1]),
    )
  const bytes = fs.readFileSync(image)
  const pieces = parts.map(([, , size, at, , offset]) => ({
    at: parseInt(at, 16),
    bytes: bytes.subarray(parseInt(offset, 16), parseInt(offset, 16) + parseInt(size, 16)),
  }))

  for (const piece of pieces) {
    if (piece.at + piece.bytes.length > CODE_END) {
      throw new Error('The code is longer than the memory it may run from.')
    }
  }

  return { symbols, pieces, image, trace }
}

export class Knob {
  // `serial` is what the debugger's end of the cable calls itself.
  static async open(serial) {
    const home = newest('openocd-esp32', 'openocd-esp32')
    const child = spawn(
      path.join(home, 'bin/openocd'),
      [
        ...['-s', path.join(home, 'share/openocd/scripts')],
        ...['-c', `adapter serial ${serial}`, '-f', 'board/esp32s31-builtin.cfg'],
        ...['-c', `gdb_port disabled; telnet_port disabled; tcl_port ${PORT}`],
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    )
    let told = ''

    await new Promise((resolve, reject) => {
      child.stderr.on('data', (data) => {
        told += data
        if (
          told.includes('Listening on port') ||
          /Examination succeed[^]*cpu1\] Examination succeed/.test(told)
        ) {
          resolve()
        }
      })
      child.on('exit', () => reject(new Error(`The debugger ended:\n${told.slice(-1500)}`)))
    })
    const socket = net.connect(PORT, '127.0.0.1')

    await new Promise((resolve, reject) => socket.once('connect', resolve).once('error', reject))
    const knob = new Knob()

    Object.assign(knob, { child, socket, waiting: [], heard: '' })
    socket.setEncoding('utf8').on('data', (data) => knob.hear(data))
    await knob.ask('halt')
    // A check that is stopped halfway leaves the knob running its app.
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGALRM']) {
      process.once(signal, () => knob.close().finally(() => process.exit(1)))
    }

    return knob
  }

  hear(data) {
    this.heard += data
    for (let end = this.heard.indexOf('\x1a'); end >= 0; end = this.heard.indexOf('\x1a')) {
      this.waiting.shift()(this.heard.slice(0, end))
      this.heard = this.heard.slice(end + 1)
    }
  }

  ask(command) {
    return new Promise((resolve) => {
      this.waiting.push(resolve)
      this.socket.write(`${command}\x1a`)
    })
  }

  async write(at, bytes) {
    const whole = Buffer.alloc((bytes.length + 3) & ~3)

    whole.set(bytes)
    for (let from = 0; from < whole.length; from += 16384) {
      const words = []

      for (let n = from; n < Math.min(whole.length, from + 16384); n += 4) {
        words.push(whole.readUInt32LE(n))
      }

      const answer = await this.ask(`write_memory ${at + from} 32 {${words.join(' ')}}`)

      if (answer !== '') {
        throw new Error(`Writing to 0x${(at + from).toString(16)}: ${answer}`)
      }
    }
  }

  async read(at, length) {
    const bytes = Buffer.alloc((length + 3) & ~3)

    for (let from = 0; from < bytes.length; from += 16384) {
      const count = Math.min(16384, bytes.length - from) / 4
      const answer = await this.ask(`read_memory ${at + from} 32 ${count}`)
      const words = answer.trim().split(/\s+/)

      if (words.length !== count) {
        throw new Error(`Reading from 0x${(at + from).toString(16)}: ${answer.slice(0, 200)}`)
      }

      words.forEach((word, n) => bytes.writeUInt32LE(Number(word), from + n * 4))
    }

    return bytes.subarray(0, length)
  }

  async load(program) {
    this.program = program
    for (const { at, bytes } of program.pieces) {
      await this.write(at, bytes)
    }

    // The app's own data must not come out of the cache later on.
    await this.call('knob_nothing')
  }

  // Calls a function on core 1 while core 0 rests. Resolves to the cycles it
  // took and what it returned.
  async call(name, args = [], patience = 5000) {
    const { symbols } = this.program
    const task = new Int32Array(16)

    if (!symbols.has(name)) {
      throw new Error(`There is no ${name}`)
    }

    task.set([symbols.get(name), ...args])
    await this.write(TASK, Buffer.from(task.buffer))
    await this.ask('targets esp32s31.hp.cpu0')
    await this.ask(`reg pc ${symbols.get('knob_rest')}`)
    await this.ask('targets esp32s31.hp.cpu1')
    await this.ask(`reg pc ${symbols.get('knob_start')}`)
    await this.ask('resume')
    await this.ask(`wait_halt ${patience}`)
    await this.ask('halt')
    const left = new Int32Array(new Uint8Array(await this.read(TASK, 64)).buffer)

    if (left[11] === 0xbad) {
      const place = left[13] >>> 0
      const [near] = [...symbols].filter(([, at]) => at <= place).sort((x, y) => y[1] - x[1])

      throw new Error(
        `${name} fell over at ${near?.[0]}+${place - near?.[1]} (0x${place.toString(16)}), cause ${left[12] & 0xfff}, value 0x${(left[14] >>> 0).toString(16)}`,
      )
    } else if (left[11] !== DONE) {
      throw new Error(`${name} did not come back: ${await this.ask('reg pc')}`)
    } else if (left[10] !== 0) {
      throw new Error(`${name} did not leave the registers of its caller alone`)
    }

    return { cycles: (left[8] - left[7]) >>> 0, value: left[9] }
  }

  // Starts the app on the knob again: by the watchdog, as `gea flash` does. After
  // the debugger's own reset the app runs, but says nothing over the cable.
  async close() {
    const watchdog = 0x20801000

    await this.ask('halt')
    await this.ask(`mww ${watchdog + 0x18} 0x50d83aa1`)
    await this.ask(`mww ${watchdog + 4} 2000`)
    await this.ask(`mww ${watchdog} ${((1 << 31) | (5 << 28) | (1 << 8) | 2) >>> 0}`)
    await this.ask(`mww ${watchdog + 0x18} 0`)
    await this.ask('resume')
    await new Promise((resolve) => setTimeout(resolve, 300))
    const gone = new Promise((resolve) => this.child.once('exit', resolve))

    this.ask('shutdown')
    await gone
    this.socket.destroy()
  }
}

// The knob in the place of the emulator: a check fills `view`, sends what it has
// put there, and compares what it receives after a call. All of it lies outside
// of the chip, but for what `keep` is told of, so pointers go through `address`.
export class KnobMachine {
  constructor(knob, bytes) {
    this.knob = knob
    this.view = new DataView(new ArrayBuffer(bytes))
    this.memory = new Uint8Array(this.view.buffer)
    this.kept = []
    this.free = chipMemory.start
    this.cycles = 0
    this.spent = new Map()
    // What is there already, so that it is not sent again: the cable is slow.
    this.there = new Uint8Array(bytes)
    this.sent = new Uint8Array(Math.ceil(bytes / BLOCK))
  }

  keep(from, to) {
    this.kept.push({ from, to, at: this.free })
    this.free = (this.free + to - from + 63) & ~63
    if (this.free > chipMemory.end) {
      throw new Error('That is more than the chip holds.')
    }
  }

  address(place) {
    const kept = this.kept.find(({ from, to }) => place >= from && place < to)

    return kept ? place - kept.from + kept.at : place + outerMemory.start
  }

  // The parts of [from, to) that lie in one piece there.
  *pieces(from, to) {
    let at = from

    for (const kept of this.kept.toSorted((a, b) => a.from - b.from)) {
      if (kept.to > at && kept.from < to) {
        if (kept.from > at) {
          yield [at, kept.from]
        }

        yield [Math.max(at, kept.from), Math.min(to, kept.to)]
        at = Math.min(to, kept.to)
      }
    }

    if (at < to) {
      yield [at, to]
    }
  }

  async send(from, to) {
    for (const [start, end] of this.pieces(from & ~3, (to + 3) & ~3)) {
      for (let at = start; at < end; at = (Math.floor(at / BLOCK) + 1) * BLOCK) {
        const until = Math.min(end, (Math.floor(at / BLOCK) + 1) * BLOCK)
        const bytes = this.memory.subarray(at, until)
        const block = Math.floor(at / BLOCK)

        if (!this.sent[block] || Buffer.compare(bytes, this.there.subarray(at, until)) !== 0) {
          await this.knob.write(this.address(at), bytes)
          this.there.set(bytes, at)
          this.sent[block] = until - at === BLOCK ? 1 : this.sent[block]
        }
      }
    }
  }

  async receive(from, to) {
    for (const [start, end] of this.pieces(from & ~3, (to + 3) & ~3)) {
      const bytes = await this.knob.read(this.address(start), end - start)

      this.memory.set(bytes, start)
      this.there.set(bytes, start)
    }
  }

  async call(name, args) {
    const { program } = this.knob

    if (program.trace) {
      await this.knob.write(TRACE, Buffer.from(Int32Array.of(NOTES).buffer))
    }

    const { cycles, value } = await this.knob.call(name, args)

    this.cycles += cycles
    if (program.trace) {
      await this.readNotes(new Map([...program.symbols].map(([symbol, at]) => [at, symbol])))
    }

    return value
  }

  // Adds up how often each function ran, and how long without those it called.
  async readNotes(names) {
    const end = (await this.knob.read(TRACE, 4)).readUInt32LE()

    if (end > chipMemory.end) {
      throw new Error('There are more notes than the chip holds.')
    }

    const bytes = await this.knob.read(NOTES, end - NOTES)
    const running = []
    let since = 0

    for (let at = 0; at < bytes.length; at += 8) {
      const place = bytes.readUInt32LE(at)
      const now = bytes.readUInt32LE(at + 4)

      if (running.length > 0) {
        this.spent.get(running.at(-1)).cycles += (now - since) >>> 0
      }

      since = now
      if (place === 0) {
        running.pop()
      } else {
        const name = names.get(place & ~1)

        // One that is only the next stage of the last.
        if (place & 1) {
          running.pop()
        }

        running.push(name)
        this.spent.set(name, this.spent.get(name) ?? { calls: 0, cycles: 0 })
        this.spent.get(name).calls++
      }
    }
  }

  profile() {
    return [...this.spent]
      .map(([name, spent]) => ({ name, ...spent }))
      .sort((a, b) => b.cycles - a.cycles)
  }
}

// Notes what the emulator was given in every call that `wanted` says yes to, by
// its number, and what it made of that. `pointers` are the words that hold one,
// and what the calls work on ends at `end()`.
export function noteCalls(machine, from, end, pointers, wanted) {
  const notes = []
  const { call } = machine
  const memory = new Uint8Array(machine.view.buffer)
  let number = 0

  machine.call = (name, args, stack) => {
    if (!wanted(number++)) {
      return call.call(machine, name, args, stack)
    }

    const before = memory.slice(from, end())
    const value = call.call(machine, name, args, stack)

    notes.push({ name, args, before, after: memory.slice(from, end()) })

    return value
  }

  return { notes, from, pointers }
}

// Has the knob do the same, and returns how many bytes come out differently.
export async function repeatCalls(serial, sources, { notes, from, pointers }) {
  const knob = await Knob.open(serial)
  let differ = 0
  let bytes = 0
  const cycles = new Map()

  try {
    await knob.load(assembleForKnob(sources))
    const machine = new KnobMachine(knob, 1 << 20)

    for (const { name, args, before, after } of notes) {
      const end = from + before.length

      machine.memory.set(before, from)
      for (const at of pointers) {
        const place = machine.view.getInt32(at, true)

        machine.view.setInt32(at, place === 0 ? 0 : machine.address(place), true)
      }

      await machine.send(from, end)
      machine.cycles = 0
      await machine.call(
        name,
        args.map((arg) => machine.address(arg)),
      )
      cycles.set(name, [...(cycles.get(name) ?? []), machine.cycles])
      await machine.receive(from, end)
      const own = new Set(pointers.flatMap((at) => [at, at + 1, at + 2, at + 3]))

      for (let i = 0; i < after.length; i++) {
        bytes++
        if (!own.has(from + i) && machine.memory[from + i] !== after[i] && differ++ < 12) {
          console.log(
            `  ${name}: ${(from + i).toString(16)} is ${machine.memory[from + i]} for ${after[i]}`,
          )
        }
      }
    }
  } finally {
    await knob.close()
  }

  for (const [name, all] of cycles) {
    console.log(
      `${name}: ${Math.round(all.reduce((sum, one) => sum + one, 0) / all.length)} cycles on the knob`,
    )
  }

  console.log(`${notes.length} calls on the knob, ${bytes} bytes, ${differ} differ`)

  return differ
}
