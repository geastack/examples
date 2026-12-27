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
function setup(width, height = width, corners = 0) {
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
      sound.context = this
      this.state = 'running'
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

    async suspend() {
      this.state = 'suspended'
    }

    async resume() {
      this.state = 'running'
    }

    async close() {
      this.state = 'closed'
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

          if (sound.context.state !== 'running') {
            return
          }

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
          oceanCorners: () => corners,
          window: { innerWidth: width, innerHeight: height },
          oceanLayBy: passOn,
          oceanPaint: passOn,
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
  { width = size, height = width, corners = 0, up = false, exact = false, again = false } = {},
) {
  const app = setup(width, height, corners)
  // Every display has its picture painted here, in its own pixels.
  const picture = new Uint16Array(width * height)
  let drawn = 0

  app.picture = picture
  app.drawn = () => drawn
  app.ocean.openOcean({
    beginBatch() {},
    endBatch() {},
    drawRows(paint, changed) {
      const whole = !exact || drawn === 0 || (again && drawn === frames - 1)
      const spans = !whole ? [0, 2, 4, 6].map((n) => changed.slice(n, n + 2)) : [[0, height]]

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
  assert.equal(app.queue.length, 7)
  assert.ok(app.sensor.open)

  function draw(i) {
    while (app.queue.length > 0) {
      app.queue.shift()()
    }

    act(i, app)
    app.clock.now = 1033 + i * 33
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

// The sea starts silent. This lets it be heard as soon as its speaker is open,
// as two quick taps do, but without their strikes on the water; then `act`
// goes on.
const aloud =
  (act = () => {}) =>
  (i, app) => {
    if (app.sound.context?.state === 'suspended') {
      app.sound.context.resume()
    }

    return act(i, app)
  }

test('starts silent, with its speaker open', async () => {
  const { app, levels } = await hear(8)

  assert.equal(app.sound.open, 1)
  assert.equal(app.sound.context.state, 'suspended')
  assert.ok(levels.every((level) => level === 0))
})

test('is heard: a calm sea softly, a tap at once, and nothing once it closes', async () => {
  const frames = 50
  const tap = 30
  const calm = await hear(frames, aloud())

  assert.equal(calm.app.sound.open, 1)
  assert.equal(calm.levels[0], 0)
  assert.ok(mean(calm.levels.slice(tap)) > 0.005)
  assert.ok(mean(calm.levels.slice(tap)) < 0.1)
  const tapped = await hear(
    frames,
    aloud((i, { ocean }) => i === tap && ocean.touchOcean(233, 300, false)),
  )

  assert.deepEqual(tapped.levels.slice(0, tap), calm.levels.slice(0, tap))
  assert.ok(mean(tapped.levels.slice(tap, tap + 4)) > 2 * mean(calm.levels.slice(tap, tap + 4)))
  tapped.app.ocean.closeOcean()
  assert.equal(tapped.app.sound.open, 0)
  assert.equal(tapped.app.sound.process, null)
})

test('is heard on a smaller display too, louder the rougher the sea', async () => {
  const frames = 44
  const turned = 20
  const [calm, rough] = [0, 3].map((clicks) =>
    hear(
      frames,
      aloud((i, { ocean }) => i === turned && ocean.turnOcean(clicks)),
      { width: 360 },
    ),
  )
  const loud = async (sea) => mean((await sea).levels.slice(turned + 5))
  const quiet = await loud(calm)

  assert.ok(quiet > 0.005)
  assert.ok((await loud(rough)) > 1.5 * quiet, `${await loud(rough)} after ${quiet}`)
})

test('two quick taps let the sea be heard, and two more silence it again', async () => {
  const { levels } = await hear(12, (i, { ocean }) => {
    // The second tap lands a little beside the first, as a finger does.
    if (i === 3 || i === 7) {
      ocean.touchOcean(200, 240, false)
      ocean.releaseOcean()
    } else if (i === 4 || i === 8) {
      ocean.touchOcean(215, 252, false)
      ocean.releaseOcean()
    }
  })

  assert.ok(levels.slice(0, 4).every((level) => level === 0))
  assert.ok(levels.slice(5, 8).every((level) => level > 0))
  assert.ok(levels.slice(8).every((level) => level === 0))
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

  // The same goes for a display of another size.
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

test('fills a display that is not round, out to its corners', () => {
  const frames = 40
  const lit = (picture, width, x0, y0, x1, y1) => {
    let count = 0

    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        count += picture[y * width + x] !== 0 ? 1 : 0
      }
    }

    return count / ((x1 - x0) * (y1 - y0))
  }

  // Taller than wide, with rounded corners: the sea reaches every edge.
  const tall = sail(frames, undefined, { width: 410, height: 502, corners: 63, exact: true })

  assert.ok(lit(tall.picture, 410, 0, 0, 410, 502) > 0.95)
  // Shown pixel for pixel, the dial darkens to black towards its edge above
  // the water, as the round one does.
  assert.ok(lit(tall.picture, 410, 1, 300, 4, 430) > 0.9)
  assert.ok(lit(tall.picture, 410, 406, 300, 409, 430) > 0.9)
  assert.ok(lit(tall.picture, 410, 100, 496, 310, 500) > 0.9)
  assert.equal(lit(tall.picture, 410, 0, 0, 12, 12), 0)
  assert.equal(lit(tall.picture, 410, 398, 490, 410, 502), 0)

  // Wider than the widest sea, which has 80 cells: that sea in the middle, as
  // tall as the display, and nothing beside it.
  const wide = sail(frames, undefined, { width: 502, height: 410, corners: 40, exact: true })

  assert.equal(lit(wide.picture, 502, 0, 0, 18, 410), 0)
  assert.equal(lit(wide.picture, 502, 484, 0, 502, 410), 0)
  assert.ok(lit(wide.picture, 502, 24, 60, 478, 350) > 0.99)

  // A round display that is not square keeps its dial, in the middle.
  const round = sail(frames, undefined, { width: 410, height: 502, corners: -1, exact: true })
  const dial = sail(frames, undefined, { width: 410, exact: true })

  // Its picture is 72 cells tall, 418 rows, of which the glass shows 410.
  assert.equal(lit(round.picture, 410, 0, 0, 410, 42), 0)
  assert.equal(lit(round.picture, 410, 0, 460, 410, 502), 0)
  for (let y = 0; y < 410; y++) {
    for (let x = 0; x < 410; x++) {
      assert.equal(round.picture[(y + 46) * 410 + x], dial.picture[y * 410 + x], `${x},${y}`)
    }
  }
})

test('paints a narrower display in its own pixels, whichever end of it comes first', () => {
  const frames = 40
  const width = 360
  const down = sail(frames, undefined, { width, exact: true }).picture
  const up = sail(frames, undefined, { width, up: true, exact: true }).picture
  // The display may ask for all of it at any time.
  const again = sail(frames, undefined, { width, exact: true, again: true }).picture
  const middle = width / 2
  let compared = 0
  let lit = 0
  let wet = 0
  const fresh = new Set()

  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) {
      // A pixel or two inside the glass: its very edge may hold anything.
      if (Math.hypot(x + 0.5 - middle, y + 0.5 - middle) > middle - 2) {
        continue
      }

      const color = down[y * width + x]

      assert.equal(up[y * width + x], color, `${x},${y}`)
      // Rows of water that rest for a frame keep the picture before this one,
      // and show this one when the display asks for them anyway.
      if (again[y * width + x] !== color) {
        fresh.add(y)
      }

      compared++
      lit += color !== 0 ? 1 : 0
      wet += y > 300 && (color & 31) > color >> 11 ? 1 : 0
    }
  }

  assert.ok(compared > 95_000)
  // One band of them, in the water.
  assert.ok(fresh.size > 0 && fresh.size < width / 4, `${fresh.size} rows`)
  assert.ok(Math.min(...fresh) > middle)
  assert.equal(Math.max(...fresh) - Math.min(...fresh) + 1, fresh.size)
  // A sea of its own rather than the larger one made smaller: lit all over, with
  // water along the bottom.
  assert.ok(lit > 0.97 * compared, `${lit} of ${compared} lit`)
  assert.ok(wet > 8000, `${wet} wet pixels`)
  assert.ok(new Set(down).size > 400)
})

test('a round display wider than the widest sea shows that sea and black around it', () => {
  const width = 480
  const { picture } = sail(30, undefined, { width, exact: true })
  let past = 0
  let lit = 0
  let inside = 0

  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) {
      const far = Math.hypot(x + 0.5 - width / 2, y + 0.5 - width / 2)

      if (far > 234.5) {
        past += picture[y * width + x] !== 0 ? 1 : 0
      } else if (far < 228) {
        inside++
        lit += picture[y * width + x] !== 0 ? 1 : 0
      }
    }
  }

  assert.equal(past, 0)
  assert.ok(lit > 0.97 * inside, `${lit} of ${inside} lit`)
})
