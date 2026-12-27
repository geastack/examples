import test from 'node:test'
import assert from 'node:assert/strict'
import module from 'node:module'

// The app's modules import each other without extensions.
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
const { Face } = await import('../ocean/face.ts')
const { Bezel } = await import('../ocean/bezel.ts')
const scenes = {
  1: new Scene('1548', 'TUE, DEC 22', 24),
  2: new Scene('1548', 'TUE, DEC 22', 24, 2),
}

for (const pace of [1, 2]) {
  test(`the water keeps every particle on the dial at pace ${pace}`, () => {
    const { water, frame } = scenes[pace]
    const count = water.count

    assert.ok(count > 7000)
    for (let n = 0; n < 240 / pace; n++) {
      if (n === 60) {
        water.strike(300, 320, 1.55)
      }

      // Leaning hard one way and then the other is the worst it has to take.
      scenes[pace].step(n < 90 ? 0.9 : n < 150 ? -0.9 : 0)
      assert.equal(water.count, count)
      for (let p = 0; p < count; p++) {
        const x = water.x[p] / 512
        const y = water.y[p] / 512

        assert.ok(Math.hypot(x, y) < 39, `step ${n}: particle ${p} is ${Math.hypot(x, y)} out`)
      }

      const x = frame[4] / 256 - 300
      const y = frame[5] / 256 - 300

      assert.ok(Math.hypot(x, y) < 290, `step ${n}: the boat is at ${x}, ${y}`)
      assert.ok(Math.abs(frame[6] / 65536) < 0.9)
    }
  })
}

test('a crest across the top of the glass leaves the sea below it lit', () => {
  const scene = new Scene('1548', 'TUE, DEC 22', 24, 2)
  const { water } = scene
  const airy = (at) => water.hollow[at] !== 0 && water.grid[14720 + at] < 58
  let sealed = 0

  // Thrown from side to side, the water runs right over the top.
  for (let n = 1; n <= 160; n++) {
    scene.step(Math.floor(n / 55) % 2 ? 1 : -1)
    let trapped = 0

    for (let at = water.top * 80; at < 80 * 78; at++) {
      trapped += airy(at) && water.grid[8320 + at] > 0 ? 1 : 0
    }

    for (let j = water.top; j < 16; j++) {
      const row = [...Array(80).keys()].map((i) => j * 80 + i)

      if (!row.some(airy)) {
        sealed++
        break
      }
    }

    assert.ok(trapped < 120, `step ${n}: ${trapped} cells of air see no sky`)
  }

  assert.ok(sealed > 0, 'the water never closed the top')
})

test('pockets of air open, close and light up over a few steps', () => {
  const scene = new Scene('1548', 'TUE, DEC 22', 24, 2)
  const { water } = scene
  let density = null
  let depth = null
  let slow = 0

  for (let n = 1; n <= 300; n++) {
    scene.step(Math.floor(n / 55) % 2 ? 1 : -1)
    const thick = water.grid.slice(14720, 21120)
    const deep = water.grid.slice(8320, 14720)

    for (let at = water.top * 80; depth && at < 6320; at++) {
      // Two and a half cells down, which the open air does not reach at once.
      if (water.hollow[at] !== 0 && depth[at] > 40) {
        const change = Math.abs(thick[at] - density[at])

        slow += change === 16 ? 1 : 0
        assert.ok(change <= 16, `step ${n}: the density at ${at} went by ${change}`)
        assert.ok(
          deep[at] >= depth[at] - 80,
          `step ${n}: ${at} rose from ${depth[at]} to ${deep[at]}`,
        )
      }
    }

    density = thick
    depth = deep
  }

  assert.ok(slow > 0, 'no pocket ever tore open')
})

test('a frame looks the same in any strips, painted once or twice', () => {
  const scene = scenes[1]
  // The corners lie past the round glass, and nobody sees what is left there.
  const seen = () =>
    scene
      .draw()
      .map((color, at) =>
        Math.hypot((at % 466) - 232.5, Math.floor(at / 466) - 232.5) < 234 ? color : 0,
      )
  const whole = seen()

  assert.ok(new Set(whole).size > 400)
  assert.deepEqual(seen(), whole)
  for (const rows of [6, 16, 32]) {
    scene.rows = rows
    assert.deepEqual(seen(), whole, `${rows} rows at a time`)
  }
})

test('numerals prepared a row at a time are the ones drawn at once', () => {
  const slow = new Face()
  const quick = new Face()

  slow.show('1959', 'TUE, DEC 22')
  quick.show('1959', 'TUE, DEC 22')
  let rows = 0

  while (slow.spare.text !== '2000' || slow.spare.next < 463) {
    slow.prepare('2000', 1)
    assert.ok(++rows < 1000)
  }

  assert.equal(slow.shown.text, '1959')
  assert.equal(slow.show('2000', 'TUE, DEC 22'), true)
  quick.show('2000', 'TUE, DEC 22')
  assert.equal(slow.show('2000', 'TUE, DEC 22'), false)
  for (const field of ['glyph', 'sun']) {
    assert.deepEqual(slow.shown[field], quick.shown[field])
  }
})

test('the sea stands equally high and rolls equally well at any pace', () => {
  for (const pace of [1, 2, 3]) {
    const { water } = new Scene('1548', 'TUE, DEC 22', 24, pace)
    const speeds = [0, 0]
    const counts = [0, 0]
    let boatY = 0
    let travelled = 0
    let ticks = 0
    let height = 0

    for (let step = 0; step < 1800 / pace; step++) {
      water.step(0, 1, pace)
      water.optics(
        new Int32Array(water.layout.frameWords),
        new Uint8Array(water.layout.frameWords * 4),
      )
      if (step * pace < 240) {
        continue
      }

      // The boat may jump off a crest, but does not hop about.
      travelled += step * pace < 240 + pace ? 0 : Math.abs(water.boatY - boatY)
      boatY = water.boatY
      ticks += pace
      // Below the middle of the dial, in dial units.
      for (let i = 8; i < 72; i++) {
        height += ((water.surface[i] / 512 - 40) * 7.725 * pace) / 64
      }

      for (let n = 0; n < water.count; n += 3) {
        const x = water.x[n] / 512 + 40
        const y = water.y[n] / 512 + 40
        const u = water.u[n] / 512
        const v = water.v[n] / 512
        const depth = y - water.surface[x | 0] / 512
        // Just below the waves, and just above the bottom of the bowl.
        const layer = depth > 1 && depth < 5 ? 0 : y > 70 ? 1 : -1

        if (layer >= 0) {
          speeds[layer] += u * u + v * v
          counts[layer]++
        }
      }
    }

    const [waves, bottom] = speeds.map((sum, i) => Math.sqrt(sum / counts[i]))

    assert.ok(waves > 0.1 && waves < 0.3, `waves at pace ${pace}: ${waves}`)
    assert.ok(bottom < 0.5, `bottom at pace ${pace}: ${bottom}`)
    assert.ok(Math.abs(height / ticks - 35) < 8, `level at pace ${pace}: ${height / ticks}`)
    assert.ok(travelled / ticks < 2.5, `boat at pace ${pace}: ${travelled / ticks}`)
  }
})

test('painting only the rows that changed leaves the same picture', () => {
  const scene = new Scene('1548', 'TUE, DEC 22', 24, 2)
  const { shade } = scene
  const kept = new Uint16Array(466 * 466)
  let last = kept
  let painted = 0
  let rested = 0

  for (let step = 0; step < 120; step++) {
    // Up past twelve o'clock, where the dot is far above the water.
    scene.second = (56 + step / 12) % 60
    if (step === 20) {
      scene.water.strike(300, 340, 1.55)
    }

    if (step === 70) {
      scene.face.show('1549', 'TUE, DEC 22')
    }

    scene.step(step > 40 && step < 60 ? 0.4 : 0)
    const whole = scene.draw().slice()

    for (let n = 0; n < shade.changed.length; n += 2) {
      // As a display asks for them: from an even row on, in strips of eight.
      const from = Math.max(0, shade.changed[n]) & ~1
      const to = Math.min(466, shade.changed[n + 1])

      painted += Math.max(0, to - from)
      for (let y = from; y < to; y += 8) {
        const rows = Math.min(8, to - y)
        const strip = kept.subarray(y * 466, (y + rows) * 466)

        shade.paint(
          strip,
          new Int32Array(strip.buffer, strip.byteOffset, strip.length / 2),
          y,
          rows,
        )
      }
    }

    rested += shade.rest1 - shade.rest0
    for (let y = 0; y < 466; y++) {
      // A row that rests is as it was a frame ago. Corners past the glass,
      // which nobody sees, may hold anything.
      const right = y >= shade.rest0 && y < shade.rest1 ? last : whole
      const span = Math.floor(Math.sqrt(Math.max(0, 234 ** 2 - (y - 232.5) ** 2)))

      for (let x = Math.max(0, 233 - span); x < Math.min(466, 233 + span); x++) {
        if (kept[y * 466 + x] !== right[y * 466 + x]) {
          assert.fail(`step ${step}: row ${y} changed unannounced at ${x}`)
        }
      }
    }

    last = whole
  }

  assert.ok(rested > 120 * 30, `${rested} rows rested in 120 frames`)
  assert.ok(painted < 120 * 466 * 0.75, `${painted} rows painted of ${120 * 466}`)
  console.log(
    `painted ${Math.round(painted / 120)} rows a frame, ${Math.round(rested / 120)} rested`,
  )
})

// Displays of other sizes have a sea of their own, with as many cells as they
// have room for, painted in their own pixels.
for (const [name, width, height, corners, across, down] of [
  ['a small display with corners', 240, 320, 40, 48, 56],
  ['a round display of another size', 412, 412, -1, 80, 72],
]) {
  test(`${name} has its own sea, kept inside its outline and painted in its pixels`, () => {
    const bezel = new Bezel(width, height, corners)
    const scene = new Scene('1548', 'TUE, DEC 22', 24, 2, bezel)
    const { water } = scene
    const count = water.count

    assert.equal(water.across, across)
    assert.equal(water.down, down)
    assert.equal(water.cells, across * down)
    assert.equal(bezel.wide, 6 * across - 14)
    assert.equal(bezel.tall, 6 * down - 14)
    assert.equal(bezel.stride, width)
    assert.equal(scene.pixels.length, width * bezel.tall)
    // About as much water for each cell of the glass as the first watch has.
    assert.ok(count > 0.9 * across * down && count < 1.5 * across * down, `${count} particles`)
    for (let n = 0; n < 120; n++) {
      if (n === 30) {
        water.strike(300, 320, 1.55)
      }

      scene.step(n < 45 ? 0.9 : n < 75 ? -0.9 : 0)
      assert.equal(water.count, count)
      for (let p = 0; p < count; p++) {
        // In cells from the middle of the outline, a little past which the
        // walls are.
        const out = -bezel.room(water.x[p] / 512, water.y[p] / 512, 0)

        assert.ok(out < 1.2, `step ${n}: particle ${p} is ${out} cells out`)
      }

      assert.ok(water.boatX >= water.port && water.boatX <= water.starboard)
    }

    // The glass, as far as the display shows the picture.
    const seen = () =>
      scene.draw().map((color, at) => {
        const x = (at % width) + bezel.shift
        const y = Math.floor(at / width)

        return bezel.rim(2 * x + 1 - bezel.twiceX, 2 * y + 1 - bezel.twiceY) <= 217500 ? color : 0
      })
    const whole = seen()

    assert.ok(new Set(whole).size > 400)
    // Lit all over, and wet below the middle but not at the top.
    const lit = whole.reduce((n, color) => n + (color !== 0 ? 1 : 0), 0)
    const shown = Math.min(height, bezel.tall)
    const blue = (row) => {
      let more = 0

      for (let x = width >> 2; x < (width * 3) >> 2; x++) {
        const color = whole[row * width + x]

        more += (color & 31) > color >> 11 ? 1 : 0
      }

      return more / (width >> 1)
    }

    assert.ok(lit > (corners < 0 ? 0.7 : 0.9) * width * shown, `${lit} pixels lit`)
    assert.ok(blue(Math.round(bezel.tall * 0.85)) > 0.9)
    for (const rows of [6, 16]) {
      scene.rows = rows
      assert.deepEqual(seen(), whole, `${rows} rows at a time`)
    }
  })
}
