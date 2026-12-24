// Fits pictures of noise to displays of several widths with native/ocean_lens.S
// and compares the pixels with those of lens.ts.
//
//   node scripts/lens-asm.mjs [--annotate] [--knob=<serial number>]
//
// In the emulator of an ESP32-S3, or on a connected DesKnob, whose debugger has
// that serial number.
import module from 'node:module'

import { Machine, parseAssembly } from '../../../../compiler/scripts/xtensa-cycles.mjs'
import { preprocess } from './board-cycles.mjs'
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

const { Lens, pictureWords, pixelsAt } = await import('../ocean/lens.ts')
const size = 466
const source = 'native/ocean_lens.S'
const program = parseAssembly(preprocess(source))
const serial = process.argv.find((option) => option.startsWith('--knob='))?.slice(7)
const knob = serial && (await Knob.open(serial))
const machine = knob ? new KnobMachine(knob, 1 << 21) : new Machine(program, { bytes: 1 << 21 })
const memory = new Uint8Array(machine.view.buffer)
const stack = 0x1f000
let seed = 1
let failed = 0

process.on('uncaughtException', async (error) => {
  console.error(error)
  await knob?.close()
  process.exit(1)
})
await knob?.load(assembleForKnob([source]))

const chip = 0x20000
const chipEnd = 0x22000

machine.keep?.(chip, chipEnd)

const picture = new Int32Array(pictureWords)

for (let i = pixelsAt; i < pictureWords; i++) {
  seed = (Math.imul(seed, 1664525) + 1013904223) | 0
  picture[i] = seed ^ (seed >>> 13)
}

for (const width of [360, 240, 412, 467, 480]) {
  const lens = new Lens(width)
  let top = chip
  const place = (array) => {
    const at = (top + 63) & ~63

    memory.set(new Uint8Array(array.buffer, array.byteOffset, array.byteLength), at)
    top = at + array.byteLength

    return at
  }

  // What the display takes its pixels from is on the chip. The next three might
  // as well be: from the second row on the cache has them.
  const out = place(new Uint16Array(width + 2).fill(0x1234))
  const line = place(lens.line)
  const before = place(lens.before)
  const share = place(lens.share)
  const call = place(new Int32Array(8))

  top = chipEnd
  const pixels = place(picture) + pixelsAt * 4
  const point = (at) => machine.address?.(at) ?? at
  const wanted = new Uint16Array(width)
  let cycles = 0
  let rows = 0
  let differ = 0

  // Of the wide ones a few are enough over the slow cable.
  for (let y = 0; y < width; y += knob ? 23 : 1) {
    lens.blend(new Uint16Array(picture.buffer, pixelsAt * 4), wanted, 0, y)
    memory.set(
      new Uint8Array(
        Int32Array.of(
          point(pixels) + lens.before[y] * size * 2,
          point(out),
          point(line),
          point(before),
          point(share),
          lens.near[y],
          width,
          lens.share[y],
        ).buffer,
      ),
      call,
    )
    machine.reset?.()
    machine.cycles = 0
    await machine.send?.(out, top)
    await machine.call('ocean_lens', [point(call)], stack)
    await machine.receive?.(out, out + width * 2 + 4)
    cycles += machine.cycles
    rows++
    const found = new Uint16Array(memory.buffer, out, width + 2)

    for (let x = 0; x < width; x++) {
      if (found[x] !== wanted[x] && differ++ < 5) {
        console.log(
          `  ${width} wide, y=${y} x=${x}: ${found[x].toString(16)} for ${wanted[x].toString(16)}`,
        )
      }
    }

    differ += found[width] !== 0x1234 ? 1 : 0
  }

  failed += differ
  console.log(
    `${width} wide: ${Math.round(cycles / rows)} cycles a row; ${rows * width} pixels, ${differ} differ`,
  )
}

if (process.argv.includes('--annotate')) {
  console.log(machine.annotate('ocean_lens', 1, 0))
}

await knob?.close()
process.exitCode = failed > 0 ? 1 : 0
