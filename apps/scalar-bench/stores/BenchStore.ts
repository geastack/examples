import { Profiler, Store } from '@geastack/core'

// Workloads that isolate two costs on a small core:
//
// 1. Numeric width. An integer geatsc infers is a 64-bit `long long` unless
//    the program spells `i32` (or the compiler runs with GEA_AUTO_INT32=1). On
//    a 32-bit core (the ESP32-S31 is rv32imafc, the RP2350 Cortex-M33) every
//    64-bit add is a carry chain, every compare two branches and every `%` a
//    libgcc call. Each numeric workload runs in three spellings: plain
//    `number`, `int` (forced 64-bit) and `i32` (forced 32-bit). The answer is
//    folded into `sink` so no variant can be dead-stripped, and all three must
//    agree.
//
// 2. Reactive writes. `cells` is bound in the view, `shadow` has the same
//    shape but nothing subscribes, so the difference is what a bound write
//    costs. View bindings apply once per frame at the engine's flush, so the
//    timed loop only queues them; define GEA_BINDING_FLUSH_LOG=1 in the firmware to print
//    the flush's own time (`bindflush` lines).

type Cell = { value: number }

export interface Row {
  name: string
  ms: number
}

const CELL_COUNT = 100
const PASSES = 20

// ---- sum: a modular running sum --------------------------------------------

function sumNumber(n: number): number {
  let total = 0
  for (let i = 0; i < n; i++) total = (total + i) % 1000003
  return total
}
function sumInt(n: int): number {
  let total: int = 0 as int
  for (let i: int = 0 as int; i < n; i++) total = ((total + i) % 1000003) as int
  return total
}
function sumI32(n: i32): number {
  let total: i32 = 0 as i32
  for (let i: i32 = 0 as i32; i < n; i++) total = ((total + i) % 1000003) as i32
  return total
}

// ---- grid: 2-D index arithmetic over a flat array --------------------------

function gridNumber(N: number): number {
  const grid: number[] = []
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) grid.push((i * 17 + j * 31) & 0xff)
  let total = 0
  for (let r = 0; r < 8; r++) for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) total = (total + grid[i * N + j]) % 1000003
  return total
}
function gridInt(N: int): number {
  const grid: int[] = []
  for (let i: int = 0 as int; i < N; i++) for (let j: int = 0 as int; j < N; j++) grid.push(((i * 17 + j * 31) & 0xff) as int)
  let total: int = 0 as int
  for (let r: int = 0 as int; r < 8; r++)
    for (let i: int = 0 as int; i < N; i++) for (let j: int = 0 as int; j < N; j++) total = ((total + grid[i * N + j]) % 1000003) as int
  return total
}
function gridI32(N: i32): number {
  const grid: i32[] = []
  for (let i: i32 = 0 as i32; i < N; i++) for (let j: i32 = 0 as i32; j < N; j++) grid.push(((i * 17 + j * 31) & 0xff) as i32)
  let total: i32 = 0 as i32
  for (let r: i32 = 0 as i32; r < 8; r++)
    for (let i: i32 = 0 as i32; i < N; i++) for (let j: i32 = 0 as i32; j < N; j++) total = ((total + grid[i * N + j]) % 1000003) as i32
  return total
}

// ---- sieve: array writes with a stepped inner loop -------------------------

function sieveNumber(limit: number): number {
  const sieve: number[] = []
  for (let i = 0; i <= limit; i++) sieve.push(1)
  for (let i = 2; i * i <= limit; i++) if (sieve[i] !== 0) for (let j = i * i; j <= limit; j += i) sieve[j] = 0
  let count = 0
  for (let i = 2; i <= limit; i++) if (sieve[i] !== 0) count++
  return count
}
function sieveInt(limit: int): number {
  const sieve: int[] = []
  for (let i: int = 0 as int; i <= limit; i++) sieve.push(1 as int)
  for (let i: int = 2 as int; i * i <= limit; i++) if (sieve[i] !== 0) for (let j: int = (i * i) as int; j <= limit; j += i) sieve[j] = 0 as int
  let count: int = 0 as int
  for (let i: int = 2 as int; i <= limit; i++) if (sieve[i] !== 0) count++
  return count
}
function sieveI32(limit: i32): number {
  const sieve: i32[] = []
  for (let i: i32 = 0 as i32; i <= limit; i++) sieve.push(1 as i32)
  for (let i: i32 = 2 as i32; i * i <= limit; i++) if (sieve[i] !== 0) for (let j: i32 = (i * i) as i32; j <= limit; j += i) sieve[j] = 0 as i32
  let count: i32 = 0 as i32
  for (let i: i32 = 2 as i32; i <= limit; i++) if (sieve[i] !== 0) count++
  return count
}

// ---- hash: multiply, mask, compare -----------------------------------------

function hashNumber(n: number): number {
  let h = 7
  for (let i = 0; i < n; i++) h = (h * 31 + i) & 0xffff
  return h
}
function hashInt(n: int): number {
  let h: int = 7 as int
  for (let i: int = 0 as int; i < n; i++) h = ((h * 31 + i) & 0xffff) as int
  return h
}
function hashI32(n: i32): number {
  let h: i32 = 7 as i32
  for (let i: i32 = 0 as i32; i < n; i++) h = ((h * 31 + i) & 0xffff) as i32
  return h
}

class BenchStore extends Store {
  rows: Row[] = []
  cells: Cell[] = []
  shadow: Cell[] = []
  status = 'starting'
  idx = 0
  sink = 0
  last = 0

  time(run: () => number): number {
    const t0 = Profiler.nowUs()
    const v = run()
    const dt = Profiler.nowUs() - t0
    this.last = v
    this.sink = (this.sink + v) % 1000000007
    return Math.round(dt) / 1000
  }

  writeCells(cells: Cell[], twice: boolean): number {
    let acc = 0
    for (let p = 0; p < PASSES; p++) {
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i]
        if (twice) cell.value = p * 1000 + i + 1
        cell.value = p * 1000 + i
        acc = (acc + cell.value) % 1000003
      }
    }
    return acc
  }

  runOne(i: number): Row {
    switch (i) {
      case 0: return { name: 'sum number', ms: this.time(() => sumNumber(400000)) }
      case 1: return { name: 'sum int', ms: this.time(() => sumInt(400000 as int)) }
      case 2: return { name: 'sum i32', ms: this.time(() => sumI32(400000 as i32)) }
      case 3: return { name: 'grid number', ms: this.time(() => gridNumber(96)) }
      case 4: return { name: 'grid int', ms: this.time(() => gridInt(96 as int)) }
      case 5: return { name: 'grid i32', ms: this.time(() => gridI32(96 as i32)) }
      case 6: return { name: 'sieve number', ms: this.time(() => sieveNumber(60000)) }
      case 7: return { name: 'sieve int', ms: this.time(() => sieveInt(60000 as int)) }
      case 8: return { name: 'sieve i32', ms: this.time(() => sieveI32(60000 as i32)) }
      case 9: return { name: 'hash number', ms: this.time(() => hashNumber(400000)) }
      case 10: return { name: 'hash int', ms: this.time(() => hashInt(400000 as int)) }
      case 11: return { name: 'hash i32', ms: this.time(() => hashI32(400000 as i32)) }
      case 12: return { name: 'writes unbound', ms: this.time(() => this.writeCells(this.shadow, false)) }
      case 13: return { name: 'writes bound', ms: this.time(() => this.writeCells(this.cells, false)) }
      case 14: return { name: 'writes bound x2', ms: this.time(() => this.writeCells(this.cells, true)) }
      default: return { name: 'writes unbound x2', ms: this.time(() => this.writeCells(this.shadow, true)) }
    }
  }

  runNext() {
    if (this.idx > 15) {
      if (this.status !== 'done') console.log(`bench done sink=${this.sink}`)
      this.status = 'done'
      return
    }
    if (this.cells.length === 0) {
      const cells: Cell[] = []
      const shadow: Cell[] = []
      for (let i = 0; i < CELL_COUNT; i++) {
        cells.push({ value: i })
        shadow.push({ value: i })
      }
      this.cells = cells
      this.shadow = shadow
      this.status = 'running'
      return
    }
    const row = this.runOne(this.idx)
    console.log(`bench ${row.name} ms=${row.ms} value=${this.last}`)
    this.rows.push(row)
    this.rows = this.rows
    this.idx = this.idx + 1
  }
}

export const bench = new BenchStore()
