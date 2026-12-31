// A small QR Code encoder (ISO/IEC 18004): byte mode, error correction level
// M, versions 1-5 (up to 84 bytes, plenty for "http://192.168.100.200"). It
// returns the module matrix; the status screen draws the dark runs.

interface VersionInfo {
  version: number
  size: number
  dataBytes: number // total data codewords
  blocks: number // equal-size blocks (M has no mixed groups up to v5)
  ecPerBlock: number
  align: number // second alignment coordinate, 0 for none
  remainder: number
}

const VERSIONS: VersionInfo[] = [
  { version: 1, size: 21, dataBytes: 16, blocks: 1, ecPerBlock: 10, align: 0, remainder: 0 },
  { version: 2, size: 25, dataBytes: 28, blocks: 1, ecPerBlock: 16, align: 18, remainder: 7 },
  { version: 3, size: 29, dataBytes: 44, blocks: 1, ecPerBlock: 26, align: 22, remainder: 7 },
  { version: 4, size: 33, dataBytes: 64, blocks: 2, ecPerBlock: 18, align: 26, remainder: 7 },
  { version: 5, size: 37, dataBytes: 86, blocks: 2, ecPerBlock: 24, align: 30, remainder: 7 },
]

// GF(256) with the QR polynomial x^8 + x^4 + x^3 + x^2 + 1.
const EXP: number[] = []
const LOG: number[] = []

function initTables() {
  if (EXP.length > 0) {
    return
  }

  for (let i = 0; i < 256; i++) {
    LOG.push(0)
  }

  let x = 1

  for (let i = 0; i < 255; i++) {
    EXP.push(x)
    LOG[x] = i
    x = x << 1
    if (x >= 256) {
      x = x ^ 0x11d
    }
  }

  for (let i = 255; i < 512; i++) {
    EXP.push(EXP[i - 255])
  }
}

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) {
    return 0
  }

  return EXP[LOG[a] + LOG[b]]
}

function generator(degree: number): number[] {
  let poly: number[] = [1]

  for (let i = 0; i < degree; i++) {
    const next: number[] = []

    for (let k = 0; k <= poly.length; k++) {
      next.push(0)
    }

    for (let k = 0; k < poly.length; k++) {
      next[k] = next[k] ^ poly[k]
      next[k + 1] = next[k + 1] ^ gfMul(poly[k], EXP[i])
    }

    poly = next
  }

  return poly
}

function ecBytes(data: number[], degree: number): number[] {
  const gen = generator(degree)
  const rem: number[] = []

  for (let i = 0; i < degree; i++) {
    rem.push(0)
  }

  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0]

    rem.splice(0, 1)
    rem.push(0)

    for (let k = 0; k < degree; k++) {
      rem[k] = rem[k] ^ gfMul(gen[k + 1], factor)
    }
  }

  return rem
}

function pushBits(bits: number[], value: number, count: number) {
  for (let i = count - 1; i >= 0; i--) {
    bits.push((value >> i) & 1)
  }
}

function codewords(bytes: Uint8Array, info: VersionInfo): number[] {
  const bits: number[] = []

  pushBits(bits, 4, 4) // byte mode
  pushBits(bits, bytes.length, 8)

  for (let i = 0; i < bytes.length; i++) {
    const b: number = bytes[i]

    pushBits(bits, b, 8)
  }

  const capacity = info.dataBytes * 8

  for (let i = 0; i < 4 && bits.length < capacity; i++) {
    bits.push(0)
  }

  while (bits.length % 8 !== 0) {
    bits.push(0)
  }

  const data: number[] = []

  for (let i = 0; i < bits.length; i += 8) {
    let v = 0

    for (let k = 0; k < 8; k++) {
      v = (v << 1) | bits[i + k]
    }

    data.push(v)
  }

  let pad = 0

  while (data.length < info.dataBytes) {
    data.push(pad % 2 === 0 ? 0xec : 0x11)
    pad++
  }

  const perBlock = info.dataBytes / info.blocks
  const blocks: number[][] = []
  const ecs: number[][] = []

  for (let b = 0; b < info.blocks; b++) {
    const block = data.slice(b * perBlock, (b + 1) * perBlock)

    blocks.push(block)
    ecs.push(ecBytes(block, info.ecPerBlock))
  }

  const out: number[] = []

  for (let i = 0; i < perBlock; i++) {
    for (let b = 0; b < info.blocks; b++) {
      out.push(blocks[b][i])
    }
  }

  for (let i = 0; i < info.ecPerBlock; i++) {
    for (let b = 0; b < info.blocks; b++) {
      out.push(ecs[b][i])
    }
  }

  return out
}

export interface QrMatrix {
  size: number
  // size*size, 1 = dark
  modules: number[]
}

function setFunction(
  mod: number[],
  fn: number[],
  size: number,
  x: number,
  y: number,
  dark: number,
) {
  mod[y * size + x] = dark
  fn[y * size + x] = 1
}

function finder(mod: number[], fn: number[], size: number, cx: number, cy: number) {
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx
      const y = cy + dy

      if (x < 0 || y < 0 || x >= size || y >= size) {
        continue
      }

      const d = Math.max(Math.abs(dx), Math.abs(dy))

      setFunction(mod, fn, size, x, y, d !== 2 && d !== 4 ? 1 : 0)
    }
  }
}

function alignment(mod: number[], fn: number[], size: number, cx: number, cy: number) {
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy))

      setFunction(mod, fn, size, cx + dx, cy + dy, d !== 1 ? 1 : 0)
    }
  }
}

function formatBits(mask: number): number {
  const data = (0 << 3) | mask // level M = 00
  let rem = data

  for (let i = 0; i < 10; i++) {
    rem = (rem << 1) ^ ((rem >> 9) * 0x537)
  }

  return ((data << 10) | rem) ^ 0x5412
}

function drawFormat(mod: number[], fn: number[], size: number, mask: number) {
  const bits = formatBits(mask)

  for (let i = 0; i <= 5; i++) {
    setFunction(mod, fn, size, 8, i, (bits >> i) & 1)
  }

  setFunction(mod, fn, size, 8, 7, (bits >> 6) & 1)
  setFunction(mod, fn, size, 8, 8, (bits >> 7) & 1)
  setFunction(mod, fn, size, 7, 8, (bits >> 8) & 1)

  for (let i = 9; i < 15; i++) {
    setFunction(mod, fn, size, 14 - i, 8, (bits >> i) & 1)
  }

  for (let i = 0; i < 8; i++) {
    setFunction(mod, fn, size, size - 1 - i, 8, (bits >> i) & 1)
  }

  for (let i = 8; i < 15; i++) {
    setFunction(mod, fn, size, 8, size - 15 + i, (bits >> i) & 1)
  }

  setFunction(mod, fn, size, 8, size - 8, 1) // the dark module
}

function maskBit(mask: number, x: number, y: number): boolean {
  if (mask === 0) {
    return (x + y) % 2 === 0
  }

  if (mask === 1) {
    return y % 2 === 0
  }

  if (mask === 2) {
    return x % 3 === 0
  }

  if (mask === 3) {
    return (x + y) % 3 === 0
  }

  if (mask === 4) {
    return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0
  }

  if (mask === 5) {
    return ((x * y) % 2) + ((x * y) % 3) === 0
  }

  if (mask === 6) {
    return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0
  }

  return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0
}

function penalty(mod: number[], size: number): number {
  let score = 0

  for (let y = 0; y < size; y++) {
    let run = 1

    for (let x = 1; x < size; x++) {
      if (mod[y * size + x] === mod[y * size + x - 1]) {
        run++
        if (run === 5) {
          score += 3
        } else if (run > 5) {
          score++
        }
      } else {
        run = 1
      }
    }
  }

  for (let x = 0; x < size; x++) {
    let run = 1

    for (let y = 1; y < size; y++) {
      if (mod[y * size + x] === mod[(y - 1) * size + x]) {
        run++
        if (run === 5) {
          score += 3
        } else if (run > 5) {
          score++
        }
      } else {
        run = 1
      }
    }
  }

  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const c = mod[y * size + x]

      if (
        c === mod[y * size + x + 1] &&
        c === mod[(y + 1) * size + x] &&
        c === mod[(y + 1) * size + x + 1]
      ) {
        score += 3
      }
    }
  }

  let dark = 0

  for (let i = 0; i < mod.length; i++) {
    dark += mod[i]
  }

  const percent = (dark * 100) / mod.length

  score += Math.floor(Math.abs(percent - 50) / 5) * 10

  return score
}

export function encodeQr(bytes: Uint8Array): QrMatrix {
  initTables()
  let info = VERSIONS[VERSIONS.length - 1]

  for (let i = 0; i < VERSIONS.length; i++) {
    if (VERSIONS[i].dataBytes * 8 >= 12 + bytes.length * 8) {
      info = VERSIONS[i]
      break
    }
  }

  const size = info.size
  const base: number[] = []
  const fn: number[] = []

  for (let i = 0; i < size * size; i++) {
    base.push(0)
    fn.push(0)
  }

  finder(base, fn, size, 3, 3)
  finder(base, fn, size, size - 4, 3)
  finder(base, fn, size, 3, size - 4)

  for (let i = 8; i < size - 8; i++) {
    setFunction(base, fn, size, i, 6, i % 2 === 0 ? 1 : 0)
    setFunction(base, fn, size, 6, i, i % 2 === 0 ? 1 : 0)
  }

  if (info.align > 0) {
    alignment(base, fn, size, info.align, info.align)
  }

  drawFormat(base, fn, size, 0) // reserve the format areas

  const words = codewords(bytes, info)
  const bitCount = words.length * 8 + info.remainder
  let bitIndex = 0
  let upward = true

  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) {
      right = 5
    }

    for (let step = 0; step < size; step++) {
      const y = upward ? size - 1 - step : step

      for (let k = 0; k < 2; k++) {
        const x = right - k

        if (fn[y * size + x]) {
          continue
        }

        let bit = 0

        if (bitIndex < bitCount && bitIndex < words.length * 8) {
          bit = (words[bitIndex >> 3] >> (7 - (bitIndex & 7))) & 1
        }

        bitIndex++
        base[y * size + x] = bit
      }
    }

    upward = !upward
  }

  let best: number[] = base
  let bestScore = -1

  for (let mask = 0; mask < 8; mask++) {
    const mod = base.slice()

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (!fn[y * size + x] && maskBit(mask, x, y)) {
          mod[y * size + x] = mod[y * size + x] ^ 1
        }
      }
    }

    const fnCopy = fn.slice()

    drawFormat(mod, fnCopy, size, mask)
    const score = penalty(mod, size)

    if (bestScore < 0 || score < bestScore) {
      bestScore = score
      best = mod
    }
  }

  return { size, modules: best }
}

export interface QrRun {
  x: number
  y: number
  w: number
}

// Horizontal dark runs, in modules, for drawing with a few dozen boxes.
export function qrRuns(matrix: QrMatrix): QrRun[] {
  const runs: QrRun[] = []
  const size = matrix.size

  for (let y = 0; y < size; y++) {
    let x = 0

    while (x < size) {
      if (matrix.modules[y * size + x] === 1) {
        let end = x

        while (end < size && matrix.modules[y * size + end] === 1) {
          end++
        }

        runs.push({ x, y, w: end - x })
        x = end
      } else {
        x++
      }
    }
  }

  return runs
}
