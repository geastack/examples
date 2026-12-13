// Writes the 50 Lottie files in animations/ and components/Grid.tsx that shows
// them: ten small looping motions in five colours, 100x100 at 60 fps.
// Run: node scripts/generate-animations.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const COLORS = ['#3b82f6', '#f43f5e', '#22c55e', '#f59e0b', '#a855f7']
const TRACK = '#2a2d35'
// Cells per row: short rows at the top and bottom keep the screen's rounded corners empty.
const ROWS = [5, 6, 7, 7, 7, 7, 6, 5]

const rgba = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).concat(1)
const fixed = (k) => ({ a: 0, k })
const ease = (dims) => ({ i: { x: Array(dims).fill(0.45), y: Array(dims).fill(1) }, o: { x: Array(dims).fill(0.55), y: Array(dims).fill(0) } })

// keys: [fraction of the loop, value]; the last key closes the loop.
function animated(op, keys) {
  return {
    a: 1,
    k: keys.map(([at, value], i) => {
      const s = [value].flat()
      const key = { t: Math.round(at * op), s }
      return i < keys.length - 1 ? { ...key, ...ease(s.length) } : key
    })
  }
}

const transform = (props = {}) => ({
  ty: 'tr',
  p: fixed([0, 0]),
  a: fixed([0, 0]),
  s: fixed([100, 100]),
  r: fixed(0),
  o: fixed(100),
  sk: fixed(0),
  sa: fixed(0),
  ...props
})
const group = (items, props) => ({ ty: 'gr', it: [...items, transform(props)] })
const ellipse = (size, p = fixed([0, 0])) => ({ ty: 'el', d: 1, p, s: typeof size === 'number' ? fixed([size, size]) : size })
const rect = (size, r) => ({ ty: 'rc', d: 1, p: fixed([0, 0]), s: fixed([size, size]), r })
const fill = (color) => ({ ty: 'fl', c: fixed(rgba(color)), o: fixed(100), r: 1 })
const stroke = (color, w) => ({ ty: 'st', c: fixed(rgba(color)), o: fixed(100), w, lc: 2, lj: 2, ml: 4 })
const trim = (s, e) => ({ ty: 'tm', s, e, o: fixed(0), m: 1 })

// Each motion returns the shape groups of one layer, drawn around (0, 0).
const MOTIONS = [
  function spinner(c, op) {
    return {
      rotation: animated(op, [[0, 0], [1, 360]]),
      shapes: [group([ellipse(64), trim(fixed(0), fixed(28)), stroke(c, fixed(10))]), group([ellipse(64), stroke(TRACK, fixed(10))])]
    }
  },
  function pulse(c, op) {
    return {
      shapes: [
        group([ellipse(70), fill(c)], {
          s: animated(op, [[0, [40, 40]], [0.5, [100, 100]], [1, [40, 40]]]),
          o: animated(op, [[0, 100], [0.5, 45], [1, 100]])
        })
      ]
    }
  },
  function bounce(c, op) {
    return { shapes: [group([ellipse(26), fill(c)], { p: animated(op, [[0, [0, -28]], [0.5, [0, 28]], [1, [0, -28]]]) })] }
  },
  function spinSquare(c, op) {
    return { rotation: animated(op, [[0, 0], [1, 90]]), shapes: [group([rect(46, fixed(8)), fill(c)])] }
  },
  function dots(c, op) {
    const dot = (x, delay) =>
      group([ellipse(18, fixed([x, 0])), fill(c)], {
        p: fixed([x, 0]),
        a: fixed([x, 0]),
        s: animated(op, [[0, [60, 60]], [0.2 + delay, [60, 60]], [0.45 + delay, [130, 130]], [0.7 + delay, [60, 60]], [1, [60, 60]]])
      })
    return { shapes: [dot(-28, 0), dot(0, 0.1), dot(28, 0.2)] }
  },
  function orbit(c, op) {
    return {
      rotation: animated(op, [[0, 0], [1, 360]]),
      shapes: [group([ellipse(16, fixed([32, 0])), fill(c)]), group([ellipse(22), fill(c)]), group([ellipse(64), stroke(TRACK, fixed(4))])]
    }
  },
  function star(c, op) {
    const shape = { ty: 'sr', sy: 1, d: 1, pt: fixed(5), p: fixed([0, 0]), r: fixed(0), ir: fixed(15), is: fixed(0), or: fixed(34), os: fixed(0) }
    return {
      rotation: animated(op, [[0, 0], [1, 72]]),
      shapes: [group([shape, fill(c)], { s: animated(op, [[0, [80, 80]], [0.5, [105, 105]], [1, [80, 80]]]) })]
    }
  },
  function morph(c, op) {
    return { shapes: [group([rect(54, animated(op, [[0, 0], [0.5, 27], [1, 0]])), fill(c)])] }
  },
  function ripple(c, op) {
    return {
      shapes: [
        group([ellipse(animated(op, [[0, [20, 20]], [1, [80, 80]]])), stroke(c, animated(op, [[0, 12], [1, 1]]))], {
          o: animated(op, [[0, 100], [1, 0]])
        }),
        group([ellipse(18), fill(c)])
      ]
    }
  },
  function zigzag(c, op) {
    const path = { ty: 'sh', ks: fixed({ c: false, v: [[-34, 12], [-17, -12], [0, 12], [17, -12], [34, 12]], i: Array(5).fill([0, 0]), o: Array(5).fill([0, 0]) }) }
    return {
      shapes: [group([path, trim(animated(op, [[0, 0], [0.5, 0], [1, 100]]), animated(op, [[0, 0], [0.5, 100], [1, 100]])), stroke(c, fixed(8))])]
    }
  }
]

function animation(index) {
  const motion = MOTIONS[index % MOTIONS.length]
  const color = COLORS[Math.floor(index / MOTIONS.length)]
  // Loop lengths differ per colour, so the cells don't move in step.
  const op = 60 + 12 * Math.floor(index / MOTIONS.length)
  const { shapes, rotation = fixed(0) } = motion(color, op)
  return {
    v: '5.7.4',
    fr: 60,
    ip: 0,
    op,
    w: 100,
    h: 100,
    nm: `${motion.name}-${index + 1}`,
    ddd: 0,
    assets: [],
    layers: [
      { ddd: 0, ind: 1, ty: 4, nm: motion.name, sr: 1, ks: { o: fixed(100), r: rotation, p: fixed([50, 50, 0]), a: fixed([0, 0, 0]), s: fixed([100, 100, 100]) }, ao: 0, shapes, ip: 0, op, st: 0, bm: 0 }
    ]
  }
}

const names = Array.from({ length: 50 }, (_, i) => `a${String(i + 1).padStart(2, '0')}`)
names.forEach((name, i) => fs.writeFileSync(path.join(appDir, 'animations', `${name}.json`), JSON.stringify(animation(i)) + '\n'))

let next = 0
const rows = ROWS.map((count) => {
  const cells = names.slice(next, (next += count)).map((name) => `          <Lottie class="cell" src="animations/${name}.json" autoplay loop />`)
  return `        <div class="grid-row" style={{ width: ${count} * cell + ${(count-1)*3}, height: cell }}>\n${cells.join('\n')}\n        </div>`
})
fs.writeFileSync(
  path.join(appDir, 'components', 'Grid.tsx'),
  `// Generated by scripts/generate-animations.mjs.
import { Lottie, ReactiveComponent } from '@geastack/core'

// Read the viewport once. App.css reserves 64px for padding, FPS and
// the header gap. Both grid axes have 3px gaps between adjacent cells.
const availableWidth = window.innerWidth - 8 - ${(Math.max(...ROWS) - 1) * 3}
const availableHeight = window.innerHeight - 64 - ${(ROWS.length - 1) * 3}
const size = Math.floor(Math.min(availableWidth / ${Math.max(...ROWS)}, availableHeight / ${ROWS.length}))
const cell = Math.max(1, size)

export class Grid extends ReactiveComponent {
  template() {
    return (
      <div class="grid">
${rows.join('\n')}
      </div>
    )
  }
}
`
)
