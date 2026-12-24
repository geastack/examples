// Lets both engines run in turn on a board that shows the ocean, and says how
// fast each of them was. Prints what went wrong too: crashes, and an assembly
// that refused to work.
//
//   node scripts/watch.mjs [--board=alias] [--rounds=4] [--seconds=9]
//     [--turn=3] [--shots=folder] [--verbose]
//
// A rough sea takes far longer than a calm one, so compare them over a minute.
// With `--turn` a board that has a ring keeps the sea rough: so many clicks one
// way, and after two seconds as many the other way.
import { writeFileSync } from 'node:fs'

import { parseArgs } from '../../../../cli/src/args.mjs'
import { resolveBoardSelection } from '../../../../cli/src/boards/resolve.mjs'
import { createContext } from '../../../../cli/src/context.mjs'
import { openDevice } from '../../../../cli/src/device/device.mjs'
import { geadev } from '../../../../cli/src/device/serial.mjs'

const option = (name, otherwise) =>
  process.argv.find((text) => text.startsWith(`--${name}=`))?.slice(name.length + 3) ?? otherwise
const rounds = Number(option('rounds', 4))
const seconds = Number(option('seconds', 9))
const shots = option('shots')
const clicks = Number(option('turn', 0))
const verbose = process.argv.includes('--verbose')
// Where every round display has glass.
const face = [180, 240]

const selection = resolveBoardSelection({
  ctx: createContext(parseArgs([])),
  boardName: option('board'),
  needs: {},
  deferUsbPort: true,
})
const device = await openDevice({ selection, transport: 'usb', waitSeconds: 20 })
const { serial } = device

async function listen(milliseconds, hear = () => {}) {
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), milliseconds)

  await device.logs({
    signal: stop.signal,
    write: (line) => {
      if (verbose || /panic|abort|Guru|Backtrace|rst:|assert|refused/i.test(line)) {
        console.log(`  ${line.slice(0, 200)}`)
      }

      hear(line, stop)
    },
  })
  clearTimeout(timer)
}

// A busy watch may miss a command, and an answer may get lost between log lines.
async function touch(what, [x, y]) {
  for (let left = 3; left > 0; left--) {
    try {
      await serial.command(`GEADEV ${what} ${x} ${y}`, [`GEADEV:OK ${what}`], 2500)

      return
    } catch (error) {
      if (left === 1) {
        throw error
      }
    }
  }
}

async function shoot(name) {
  const { rgb, width, height } = await device.screenshot()

  writeFileSync(
    `${shots}/${name}.ppm`,
    Buffer.concat([Buffer.from(`P6\n${width} ${height}\n255\n`), Buffer.from(rgb)]),
  )
}

const report =
  /Ocean frames=(\d+) us=(\d+) solve=(\d+) optics=(\d+) ahead=(\d+) paint=(\d+) present=(\d+) (asm|ts)/
const parts = ['solve', 'optics', 'ahead', 'paint', 'present']

try {
  for (let left = 5; left > 0; left--) {
    try {
      await geadev.ping(serial)
      break
    } catch {
      // Still starting.
    }
  }

  const engines = new Map()

  for (let round = 0; round < rounds; round++) {
    let heard = 0
    let engine = ''
    let way = clicks
    const turning =
      clicks > 0 &&
      setInterval(() => {
        serial.writeLine(`GEADEV ROTARY ${way} 1 0`).catch(() => {})
        way = -way
      }, 2000)

    await listen(seconds * 1000 + 3000, (line, stop) => {
      const found = report.exec(line)

      // The first report still has some of the other engine in it.
      if (found && heard++ > 0) {
        const [frames, time, ...costs] = found.slice(1, 8).map(Number)

        engine = found[8]
        const sum = engines.get(engine) ?? { frames: 0, time: 0, costs: parts.map(() => 0) }

        sum.frames += frames
        sum.time += time
        costs.forEach((cost, n) => (sum.costs[n] += cost * frames))
        engines.set(engine, sum)
      }

      if (heard * 2 > seconds) {
        stop.abort()
      }
    })
    clearInterval(turning)
    if (heard === 0) {
      throw new Error(`The ocean says nothing in round ${round + 1}.`)
    }

    if (shots && round < 2) {
      await shoot(`engine-${engine}`)
    }

    if (round + 1 < rounds) {
      await touch('PRESS', face)
      // The other engine starts before the finger is up, and may crash by then.
      await listen(1800)
      await touch('RELEASE', face)
    }
  }

  for (const [engine, { frames, time, costs }] of engines) {
    const each = parts.map((part, n) => `${part} ${(costs[n] / frames / 1000).toFixed(1)}`)

    console.log(
      `${engine.padEnd(4)}${((frames * 1e6) / time).toFixed(1)} fps over`,
      `${(time / 1e6).toFixed(0)} s, in ms: ${each.join(', ')}`,
    )
  }
} finally {
  await device.close()
}
