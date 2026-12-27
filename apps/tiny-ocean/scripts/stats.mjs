// What the sea does over half a minute, in numbers that a picture hides: how
// high it stands, how fast the water moves by depth, how unevenly it is packed,
// and how much of the flow into each cell the solve leaves over.
//
//   node scripts/stats.mjs [--pace=1,2,3] [--ticks=1800]
import module from 'node:module'

module.registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@geastack/core') {
      return next('@geastack/core/scripts/simd-reference.mjs', context)
    }

    const bare = specifier.startsWith('.') && !/\.\w+$/.test(specifier)

    return next(bare ? `${specifier}.ts` : specifier, context)
  },
})

const { Water } = await import('../ocean/water.ts')
const read = (name, fallback) =>
  process.argv.find((o) => o.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback
const ticks = Number(read('ticks', 1800))
const depths = [0, 1, 2, 4, 8, 16, 24, 40]

for (const pace of read('pace', '1,2,3').split(',').map(Number)) {
  const water = new Water(4)
  const frame = new Int32Array(water.layout.frameWords)
  const bytes = new Uint8Array(frame.buffer)
  const speed = depths.map(() => [0, 0, 0])
  const started = performance.now()
  let level = 0
  let bumps = 0
  let foam = 0
  let packed = 0
  let cells = 0
  let flights = 0
  let boat = 0
  let seen = 0

  for (let tick = 0; tick < ticks; tick += pace) {
    const before = water.boatY

    water.step(0, 1, pace)
    water.optics(frame, bytes)
    if (tick < ticks / 6) {
      continue
    }

    const heights = Array.from(water.surface.subarray(8, 72), (y) => (y / 512 - 40) * 7.725)
    const mean = heights.reduce((a, b) => a + b) / heights.length

    level += mean
    bumps += heights.reduce((a, b) => a + (b - mean) ** 2, 0) / heights.length
    flights += water.flights
    boat += Math.abs(water.boatY - before) / pace
    seen++
    for (let at = 0; at < water.cells; at++) {
      if (water.grid[at] > 86 && water.openRed[at] + water.openBlack[at] > 0) {
        packed += (water.grid[at] - 256) ** 2
        cells++
      }
    }

    for (let n = 0; n < water.count; n += 7) {
      const depth = water.y[n] / 512 + 40 - water.surface[(water.x[n] >> 9) + 40] / 512
      const at = depths.findLastIndex((d) => depth >= d)

      foam += water.foam[n] > 200 ? 7 : 0
      if (at >= 0) {
        speed[at][0] += (water.u[n] ** 2 + water.v[n] ** 2) / 262144
        speed[at][1]++
      }
    }
  }

  const show = (x, digits = 2) => x.toFixed(digits)

  console.log(
    `pace ${pace}: level ${show(level / seen, 1)} waves ${show(Math.sqrt(bumps / seen), 1)} foamy ${show(foam / seen, 0)} flying ${show(flights / seen, 1)} packing ${show(Math.sqrt(packed / cells), 0)} boat ${show(boat / seen)}  speed by depth ${speed.map(([sum, count]) => show(Math.sqrt(sum / Math.max(1, count)))).join(' ')}  (${Math.round(performance.now() - started)} ms)`,
  )
}
