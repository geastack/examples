import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

const source = readFileSync(new URL('stores/CameraStudioStore.tsx', import.meta.url), 'utf8')
const js = ts.transpileModule(source, {
  compilerOptions: {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
  },
}).outputText

const files = new Map()
const frame = (ms) => {
  const b = Buffer.from([
    255, 216, 255, 239, 0, 14, 71, 69, 65, 49, 20, 0, 0, 0, 0, 0, 0, 0, 255, 217,
  ])

  b.writeUInt32LE(ms, 14)

  return b
}

files.set('clip-100.mjpeg', Buffer.from([255, 216, 255, 217, 255, 216, 255, 217]))
files.set('photo-200.jpg', Buffer.from([255, 216, 255, 217]))
files.set('clip-300.mjpeg', Buffer.concat([frame(35), frame(100), frame(233)]))
files.set('other.jpg', Buffer.alloc(0))
let disposed = 0
const draws = []
const image = () => ({
  width: 1280,
  height: 720,
  dispose() {
    disposed++
  },
})
const core = {
  Store: class {},
  Camera: {
    close() {},
    open() {
      return true
    },
    setZoom() {},
    setExposure() {},
  },
  listCacheFiles: () => [...files.keys()],
  readFileRange: (path, start, n) => files.get(path.slice(6)).subarray(start, start + n),
  loadImageFile(path) {
    assert.equal(path, '/nand/photo-200.jpg')

    return image()
  },
  loadImage(data) {
    assert.ok([4, 8, 20].includes(data.length))

    return image()
  },
}
const exports = {}

Function('require', 'exports', js)(() => core, exports)
const { studio } = exports
const labels = []
const ctx = {
  beginPath() {},
  closePath() {},
  moveTo() {},
  lineTo() {},
  fill() {},
  fillText(...args) {
    labels.push(args)
  },
  fillRect() {},
  drawImage(_, ...coords) {
    draws.push(coords)
  },
}

studio.browse()
assert.equal(studio.files.length, 3)
assert.equal(studio.grid, true)

for (let i = 0; i < 10; i++) {
  studio.draw(ctx, i * 33)
}

assert.deepEqual(draws, [
  [0, 0, 160, 90],
  [160, 0, 160, 90],
  [0, 90, 160, 90],
])
assert.equal(disposed, 3)
assert.deepEqual(labels.slice(-2), [
  ['0:01', 24, 79],
  ['0:01', 24, 169],
])
studio.openTile(300, 300)
assert.equal(studio.grid, true)
studio.openTile(100, 140)
assert.equal(studio.grid, false)
draws.length = 0
disposed = 0
assert.equal(studio.playing, true)
studio.draw(ctx, 1000)
studio.draw(ctx, 1064)
assert.equal(draws.length, 1)
studio.draw(ctx, 1065)
studio.play()
studio.draw(ctx, 1200)
assert.equal(draws.length, 2)
studio.play()
studio.draw(ctx, 1300)
studio.draw(ctx, 1400)
assert.equal(draws.length, 3)
assert.equal(studio.playing, false)
studio.play()
studio.draw(ctx, 1500)
assert.equal(draws.length, 4)
studio.select(1)
studio.draw(ctx, 1550)
assert.equal(studio.playing, false)
studio.select(3)
studio.draw(ctx, 1600)
studio.draw(ctx, 1670)
assert.equal(draws.length, 7)
assert.equal(disposed, draws.length)

for (const rect of draws) {
  assert.deepEqual(rect, [0, 0, 320, 180])
}

studio.live()
studio.draw(ctx, 1800)
assert.equal(draws.length, 7)
files.set('clip-400.mjpeg', Buffer.from([255, 216]))
studio.browse()
studio.openTile(120, 180)
studio.draw(ctx, 1900)
assert.equal(studio.status, 'Invalid clip')
files.set('clip-500.mjpeg', Buffer.concat([frame(0), frame(1000), frame(2000)]))
studio.browse()
assert.equal(studio.pages, 2)
studio.showGrid(-1)
assert.equal(studio.pageLabel, '2 / 2')
studio.openTile(110, 135)
assert.equal(studio.index, 0)
studio.showGrid(2)
assert.equal(studio.pageLabel, '1 / 2')
studio.openTile(100, 140)
const load = core.loadImage
let attempts = 0

core.loadImage = (data) => (++attempts < 3 ? { width: 0, height: 0 } : load(data))
studio.draw(ctx, 2000)
studio.draw(ctx, 2033)
assert.equal(studio.offset, 0)
studio.draw(ctx, 2066)
assert.equal(studio.offset, 20)
assert.equal(studio.retries, 0)
assert.equal(studio.playing, true)
studio.draw(ctx, 4080)
assert.equal(studio.offset, 60)
studio.draw(ctx, 4200)
assert.equal(studio.playing, false)
core.loadImage = () => ({ width: 0, height: 0 })
studio.select(4)

for (let i = 0; i < 4; i++) {
  studio.draw(ctx, 5000 + i * 33)
}

assert.equal(studio.playing, false)
assert.equal(studio.status, 'Cannot decode')
console.log(
  'Gallery: bounded retries, late playback, grid, duration placement, pagination, still, timed and legacy clips, pause, replay, wrap, exit and truncated file passed',
)
