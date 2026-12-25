// Runs the whole app but its screen and its speaker: the face on this side, the
// water in a worker that takes its turn when the test says so, and the sound in
// a worklet that plays as much as a picture lasts.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { Simd } from '@geastack/core/scripts/simd-reference.mjs'

const root = fileURLToPath(new URL('../ocean/', import.meta.url))
const size = 466

// Both sides of the app load their modules from scratch, each into its own realm.
function setup(width) {
  const queue = []
  const clock = { now: 1000 }
  const sensor = {
    accelerationX: 0,
    accelerationY: 0,
    accelerationZ: 9.80665,
    open: false,
    start: () => (sensor.open = true),
    close: () => (sensor.open = false),
  }
  // The assembly passes: they leave all the work to the TypeScript.
  let assemblyCalls = 0
  const passOn = () => {
    assemblyCalls++

    return 0
  }

  const core = {
    Accelerometer: sensor,
    Clock: { epochMs: () => 1_700_000_000_000 + clock.now },
    Profiler: { nowUs: () => clock.now * 1000 },
    Simd,
  }

  // What the board does with a worklet, up to the samples it plays.
  const sound = { open: 0, played: [], process: null, silent: false }
  const kinds = new Map()

  class TestContext {
    constructor({ sampleRate }) {
      assert.equal(sampleRate, 24000)
      sound.open++
      this.destination = {}
      this.audioWorklet = {
        addModule: async (url) => {
          if (sound.silent) {
            throw new Error('no speaker')
          }

          load(path.basename(fileURLToPath(url)), {})
        },
      }
    }

    async close() {
      sound.open--
      sound.process = null
    }
  }

  class TestNode {
    constructor(_context, name) {
      const inner = {}

      TestProcessor.port = inner
      const processor = new (kinds.get(name))()

      this.port = {
        postMessage: (buffer) => inner.onmessage({ data: structuredClone(buffer) }),
      }
      this.connect = () => {
        sound.process = () => {
          const samples = new Float32Array(128)

          assert.ok(processor.process([], [[samples]]))
          sound.played.push(...samples)
        }
      }
    }
  }

  class TestProcessor {
    port = TestProcessor.port
  }

  function load(entry, scope) {
    const modules = new Map()

    function open(file) {
      if (modules.has(file)) {
        return modules.get(file).exports
      }

      const module = { exports: {} }

      modules.set(file, module)
      const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
      })

      vm.runInNewContext(
        outputText.replaceAll('import.meta.url', JSON.stringify(new URL(`file://${file}`).href)),
        {
          module,
          exports: module.exports,
          require: (name) =>
            name === '@geastack/core'
              ? core
              : open(`${path.resolve(path.dirname(file), name)}`.replace(/(\.ts)?$/, '.ts')),
          console,
          performance,
          URL,
          Date,
          Worker: TestWorker,
          AudioContext: TestContext,
          AudioWorkletNode: TestNode,
          AudioWorkletProcessor: TestProcessor,
          registerProcessor: (name, kind) => kinds.set(name, kind),
          self: scope,
          rgb565: (r, g, b) => ((r << 16) | (g << 8) | b) >>> 0,
          oceanStep: passOn,
          oceanOptics: passOn,
          oceanWipe: passOn,
          oceanOutline: passOn,
          oceanFill: passOn,
          oceanLend: passOn,
          oceanReclaim: passOn,
          oceanReady: () => 1,
          window: { innerWidth: width },
          oceanLayBy: passOn,
          oceanPaint: passOn,
          oceanLens: passOn,
        },
        { filename: file },
      )

      return module.exports
    }

    return open(path.join(root, entry))
  }

  class TestWorker {
    constructor(url) {
      this.scope = {
        postMessage: (buffer) => {
          const data = structuredClone(buffer)

          queue.push(() => this.onmessage({ data }))
        },
      }
      load(path.basename(fileURLToPath(url)), this.scope)
    }

    postMessage(buffer) {
      const data = structuredClone(buffer)

      queue.push(() => this.scope.onmessage({ data }))
    }

    terminate() {
      queue.length = 0
    }
  }

  return {
    ocean: load('ocean.ts'),
    clock,
    sensor,
    queue,
    sound,
    assemblyCalls: () => assemblyCalls,
  }
}

// Sails for `frames` pictures of 1/30 s and returns the last one. `exact` paints
// only what changed, as a display does.
function sail(frames, act, options) {
  const { app, draw } = launch(frames, act, options)

  for (let i = 0; i < frames; i++) {
    draw(i)
  }

  return app
}

function launch(
  frames,
  act = () => {},
  { width = size, up = false, exact = false, again = false } = {},
) {
  const app = setup(width)
  // A worker that paints is asked for a picture two pictures before it is due.
  const early = width === size ? 0 : 66
  const picture = new Uint16Array(width * width)
  let drawn = 0

  app.picture = picture
  app.drawn = () => drawn
  app.clock.now += early
  app.ocean.openOcean({
    beginBatch() {},
    endBatch() {},
    drawRows(paint, changed) {
      const whole = !exact || drawn === 0 || (again && drawn === frames - 1)
      const spans = !whole ? [0, 2, 4, 6].map((n) => changed.slice(n, n + 2)) : [[0, width]]

      drawn++
      for (const [from, to] of up ? spans.reverse() : spans) {
        for (let sent = from; sent < to; sent += 24) {
          const rows = Math.min(24, to - sent)
          const y = up ? to - (sent - from) - rows : sent

          paint(picture.subarray(y * width, (y + rows) * width), y, rows)
        }
      }
    },
  })
  // From the worker its ripples; to it the numerals the water breaks against,
  // the light that falls past them, and the three frames it fills.
  assert.equal(app.queue.length, width === size ? 6 : 4)
  assert.ok(app.sensor.open)

  function draw(i) {
    while (app.queue.length > 0) {
      app.queue.shift()()
    }

    act(i, app)
    app.clock.now = 1033 + early + i * 33
    app.ocean.drawOcean()
    assert.equal(drawn, i + 1)
    // The frame that left the screen went straight back to the water.
    assert.ok(app.queue.length <= 1)
  }

  return { app, draw }
}

// The same with its sound: how loud each of the pictures is.
async function hear(frames, act, options) {
  const { app, draw } = launch(frames, act, options)
  const levels = []

  for (let i = 0; i < frames; i++) {
    draw(i)
    // Opening the speaker takes a few turns.
    await new Promise(setImmediate)
    app.sound.played.length = 0
    for (let n = 0; n < 12; n++) {
      app.sound.process?.()
    }

    const { played } = app.sound

    assert.ok(played.every((x) => Math.abs(x) <= 1))
    levels.push(Math.sqrt(played.reduce((sum, x) => sum + x * x, 0) / Math.max(1, played.length)))
  }

  return { app, levels }
}

const mean = (levels) => levels.reduce((sum, x) => sum + x, 0) / levels.length

test('is heard: a calm sea softly, a tap at once, and nothing once it closes', async () => {
  const frames = 50
  const tap = 30
  const calm = await hear(frames)

  assert.equal(calm.app.sound.open, 1)
  assert.equal(calm.levels[0], 0)
  assert.ok(mean(calm.levels.slice(tap)) > 0.005)
  assert.ok(mean(calm.levels.slice(tap)) < 0.1)
  const tapped = await hear(
    frames,
    (i, { ocean }) => i === tap && ocean.touchOcean(233, 300, false),
  )

  assert.deepEqual(tapped.levels.slice(0, tap), calm.levels.slice(0, tap))
  assert.ok(mean(tapped.levels.slice(tap, tap + 4)) > 2 * mean(calm.levels.slice(tap, tap + 4)))
  tapped.app.ocean.closeOcean()
  assert.equal(tapped.app.sound.open, 0)
  assert.equal(tapped.app.sound.process, null)
})

test('is heard on a fitted display too, louder the rougher the sea', async () => {
  const frames = 44
  const turned = 20
  const [calm, rough] = [0, 3].map((clicks) =>
    hear(frames, (i, { ocean }) => i === turned && ocean.turnOcean(clicks), { width: 360 }),
  )
  const loud = async (sea) => mean((await sea).levels.slice(turned + 5))
  const quiet = await loud(calm)

  assert.ok(quiet > 0.005)
  assert.ok((await loud(rough)) > 1.5 * quiet, `${await loud(rough)} after ${quiet}`)
})

test('sails on without a speaker', async () => {
  const { app } = await hear(6, (i, { sound }) => (sound.silent = true))

  assert.equal(app.sound.process, null)
  assert.equal(app.drawn(), 6)
})

test('sails on its own, answers taps, drags, tilt and turns, and lets go when it closes', () => {
  const frames = 12
  const calm = sail(frames)
  const count = (picture) => picture.reduce((n, color, i) => n + (color !== calm.picture[i]), 0)

  assert.ok(new Set(calm.picture).size > 400)
  assert.equal(count(sail(frames).picture), 0)

  const tapped = sail(frames, (i, { ocean }) => i === 2 && ocean.touchOcean(233, 300, false))

  assert.ok(count(tapped.picture) > 5000)
  const tilted = sail(frames, (_i, { sensor }) => (sensor.accelerationY = 6))

  assert.ok(count(tilted.picture) > 5000)

  // A click of a rotary pushes for a moment, each way differently.
  const turn =
    (clicks) =>
    (i, { ocean }) =>
      i === 2 && ocean.turnOcean(clicks)
  const clockwise = sail(frames, turn(1))
  const counter = sail(frames, turn(-1))

  assert.ok(count(clockwise.picture) > 5000)
  assert.ok(count(counter.picture) > 5000)
  // Clockwise, the water rises on the left, as it does with the board tilted so.
  const apart = (a, b) => a.picture.reduce((n, color, i) => n + (color !== b.picture[i]), 0)
  const lean = (acceleration) =>
    sail(frames, (i, { sensor }) => (sensor.accelerationY = i > 1 ? acceleration : 0))

  assert.ok(apart(clockwise, lean(6)) < apart(clockwise, lean(-6)))
  assert.ok(apart(counter, lean(-6)) < apart(counter, lean(6)))

  // Moving without touching does nothing; a held finger leans on the water.
  const hovered = sail(frames, (i, { ocean }) => ocean.touchOcean(400, 300 + i, true))

  assert.equal(count(hovered.picture), 0)
  const dragged = sail(frames, (i, { ocean }) => ocean.touchOcean(200 + i * 12, 300, i > 0))

  assert.ok(count(dragged.picture) > count(tapped.picture) / 2)

  calm.ocean.closeOcean()
  assert.ok(!calm.sensor.open)
  assert.equal(calm.queue.length, 0)
  calm.ocean.drawOcean()
  assert.equal(calm.drawn(), frames)
})

test('a long press switches engines; a tap or a drag does not', () => {
  // A frame takes 33 ms, and a press has to last 0.7 s.
  const press = (from, to) => (i, app) => {
    if (i === from) {
      app.ocean.touchOcean(233, 300, false)
    } else if (i === to) {
      app.ocean.releaseOcean()
    }
  }

  const frames = 27
  const tapped = sail(frames, press(1, 6))

  assert.equal(tapped.assemblyCalls(), 0)
  const dragged = sail(frames, (i, app) => {
    press(1, 25)(i, app)
    if (i > 1 && i < 25) {
      app.ocean.touchOcean(233 + i * 4, 300, true)
    }
  })

  assert.equal(dragged.assemblyCalls(), 0)
  let held
  let calls = 0
  // A second press goes back.
  const back = sail(2 * frames, (i, app) => {
    press(1, 25)(i, app)
    press(28, 52)(i, app)
    if (i === frames) {
      held = app.picture.slice()
    } else if (i === 52) {
      calls = app.assemblyCalls()
    }
  })

  // The same goes for a display that the picture is fitted to.
  assert.ok(sail(frames, press(1, 25), { width: 360 }).assemblyCalls() > 0)
  assert.ok(calls > 0)
  assert.equal(back.assemblyCalls(), calls)
  // Both engines make the same sea, and only the engine's name below the seconds
  // tells the pictures apart.
  const different = [...held.keys()].filter((at) => held[at] !== tapped.picture[at])

  assert.ok(different.length > 0)
  for (const at of different) {
    assert.ok(at % size > 170 && at % size < 296 && at > 382 * size && at < 400 * size)
  }
})

test('fits a narrower display, whichever end of it comes first', () => {
  const frames = 40
  const width = 360
  const whole = sail(frames, undefined, { exact: true }).picture
  const down = sail(frames, undefined, { width, exact: true }).picture
  const up = sail(frames, undefined, { width, up: true, exact: true }).picture
  // The display may ask for all of it at any time.
  const again = sail(frames, undefined, { width, exact: true, again: true }).picture

  const channels = (color) => [color >> 11, (color >> 5) & 63, color & 31]
  const middle = width / 2
  let compared = 0

  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) {
      if (Math.hypot(x + 0.5 - middle, y + 0.5 - middle) > middle) {
        continue
      }

      assert.equal(up[y * width + x], down[y * width + x], `${x},${y}`)
      assert.equal(again[y * width + x], down[y * width + x], `${x},${y} again`)
      // Between the four pixels around the same place in the whole picture.
      const px = Math.max(0, Math.min(size - 1.01, ((x + 0.5) * size) / width - 0.5))
      const py = Math.max(0, Math.min(size - 1.01, ((y + 0.5) * size) / width - 0.5))
      const at = Math.floor(py) * size + Math.floor(px)
      const [a, b, c, d] = [at, at + 1, at + size, at + size + 1].map((i) => channels(whole[i]))
      const got = channels(down[y * width + x])

      for (let n = 0; n < 3; n++) {
        const above = a[n] + (b[n] - a[n]) * (px % 1)
        const below = c[n] + (d[n] - c[n]) * (px % 1)
        const wanted = above + (below - above) * (py % 1)

        // Weights are rounded to 1/32 and values down; green has twice the steps.
        assert.ok(
          Math.abs(got[n] - wanted) < (n === 1 ? 6 : 3),
          `${x},${y}: ${got[n]} for ${wanted}`,
        )
      }

      compared++
    }
  }

  assert.ok(compared > 100_000)
})
