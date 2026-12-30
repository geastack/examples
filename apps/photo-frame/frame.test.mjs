import './build-portal.mjs'
import { indexedPng, dither } from './src/portal/png.js'
import { inflateSync } from 'node:zlib'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

function load(name, modules) {
  const { outputText } = ts.transpileModule(readFileSync(new URL(name, import.meta.url), 'utf8'), {
    fileName: name,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
      jsxFactory: 'element',
    },
  })
  const exports = {}
  new Function('require', 'exports', 'element', outputText)(
    (id) => {
      if (id.endsWith('?raw'))
        return { default: readFileSync(new URL(id, new URL(name, import.meta.url)), 'utf8') }
      if (id.endsWith('.css')) return {}
      assert.ok(id in modules, id)
      return modules[id]
    },
    exports,
    (tag, props, ...children) => ({ tag, props, children }),
  )
  return exports
}

const inks = ['#000000', '#ffffff', '#ffff00', '#ff0000', '#0000ff', '#00ff00']
const palette = inks.map((color) =>
  color
    .slice(1)
    .match(/../g)
    .map((hex) => parseInt(hex, 16)),
)
const panel = { width: 400, height: 400, cornerRadius: 200, palette: inks, refreshTime: 18000 }

function device(disk = new Map(), writable = true, display = panel) {
  const core = {
    readCacheFile: (key) => disk.get(key)?.slice() ?? new Uint8Array(),
    writeCacheFile(key, bytes) {
      if (!writable) return false
      disk.set(key, bytes.slice())
      return true
    },
    removeCacheFile: (key) => disk.delete(key),
    loadImage: () => ({ ...display, dispose() {} }),
    Component: class {},
    Store: class {},
    Display: display,
    Files: {
      dataDirectory: () => '/sdcard',
      exists: (path) =>
        disk.has(path) || [...disk.keys()].some((key) => key.startsWith(path + '/')),
      rename(from, to) {
        for (const [key, data] of [...disk]) {
          if (key === from || key.startsWith(from + '/')) {
            disk.set(to + key.slice(from.length), data)
            disk.delete(key)
          }
        }
        return true
      },
    },
    mount() {},
  }
  const modules = { '@geastack/core': core }
  const album =
    (modules['../services/album'] =
    modules['./album'] =
      load('src/services/album.ts', modules))
  modules['../../../notification-center/relay/lib/qr'] = load(
    '../notification-center/relay/lib/qr.ts',
    modules,
  )
  const { frame } = (modules['../stores/FrameStore'] = load('src/stores/FrameStore.ts', modules))
  const { reply } = (modules['../services/server'] = load('src/services/server.ts', modules))
  modules['../display/setup'] = load('src/display/setup.ts', modules)
  const { Frame } = load('src/components/Frame.tsx', modules)
  const view = new Frame()
  frame.initialize()
  frame.network = 'Frame-TEST'
  return { frame, reply, view, core, disk, album }
}

const rows = new Uint8Array(80400).fill(0x13)
for (let i = 0; i < rows.length; i += 201) rows[i] = 0
const png = await indexedPng(rows, 400, 400, palette)
function upload(i, minutes, body = png) {
  return { method: 'POST', path: '/photo/' + i, query: String(minutes), body }
}

test('invalid inputs and failed writes preserve the selected PNG', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { reply, core } = device()
  assert.equal(reply({ method: 'POST', path: '/play' }).status, 400)
  for (const duration of [0, 16, 1.5, 'NaN']) assert.equal(reply(upload(0, duration)).status, 400)
  for (const i of [0, 16, 20, 24, 25]) {
    const broken = png.slice()
    broken[i] ^= 1
    assert.equal(reply(upload(0, 3, broken)).status, 400)
  }
  assert.equal(reply(upload(5, 1)).status, 404)
  assert.equal(device(new Map(), false).reply(upload(0, 1)).status, 503)
  assert.equal(reply(upload(0, 1)).body, 'OK')
  const decode = core.loadImage
  core.loadImage = () => ({ width: 0, height: 0, dispose() {} })
  assert.equal(reply(upload(0, 1)).status, 400)
  core.loadImage = decode
  core.writeCacheFile = () => false
  assert.equal(reply(upload(0, 15)).status, 500)
  assert.equal(JSON.parse(reply({ method: 'GET', path: '/album' }).body).minutes[0], 1)
})

test('metadata boot, one timeout per slide, dynamic img src, wrap and deletion', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { reply, disk } = device()
  assert.equal(reply({ method: 'GET', path: '/generate_204' }).status, 404)
  for (const [i, duration] of [
    [0, 1],
    [2, 3],
    [4, 15],
  ])
    assert.equal(reply(upload(i, duration)).body, 'OK')
  const reads = t.mock.method(disk, 'get')
  const reboot = device(disk)
  assert.ok(reads.mock.calls.every((c) => c.arguments[0].endsWith('.idx')))
  const state = () => JSON.parse(reboot.reply({ method: 'GET', path: '/album' }).body)
  assert.deepEqual(state().minutes, [1, 0, 3, 0, 15])
  for (const [key, value] of Object.entries(panel)) assert.deepEqual(state()[key], value)
  assert.equal(state().width, 400)
  assert.equal(state().height, 400)
  assert.equal(state().setup, true)
  for (const [delay, index] of [
    [90000, 0],
    [60000, 2],
    [180000, 4],
    [900000, 0],
  ]) {
    t.mock.timers.tick(delay - 1)
    assert.notEqual(state().current, index)
    t.mock.timers.tick(1)
    assert.equal(state().current, index)
    const result = reboot.reply({ method: 'GET', path: '/photo/' + index })
    assert.equal(result.contentType, 'image/png')
    const img = reboot.view.template().children[1]
    assert.equal(img.tag, 'img')
    assert.equal(img.props.src, result.file)
    assert.deepEqual(disk.get(result.file), png)
  }
  for (const i of [0, 2, 4])
    assert.equal(reboot.reply({ method: 'DELETE', path: '/photo/' + i }).body, 'OK')
  assert.equal(state().setup, true)
  assert.equal(device(disk).album.nextPhoto(-1), -1)
})

test('KEY changes screens immediately and cancels stale timers', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { frame, view, reply } = device()
  const press = (code) => view.template().props.onKeyDown({ code })
  press('User')
  assert.equal(frame.setup, true)
  reply(upload(0, 1))
  press('Boot')
  assert.equal(frame.setup, true)
  press('User')
  assert.equal(frame.current, 0)
  t.mock.timers.tick(150000)
  assert.equal(frame.current, 0)
  reply(upload(2, 2))
  t.mock.timers.tick(59999)
  press('User')
  t.mock.timers.tick(1)
  assert.equal(frame.setup, true)
  press('User')
  t.mock.timers.tick(60000)
  assert.equal(frame.current, 2)
  const old = frame.source
  reply(upload(2, 1))
  assert.notEqual(frame.source, old)
  t.mock.timers.tick(60000)
  assert.equal(frame.current, 0)
  reply({ method: 'POST', path: '/setup' })
  t.mock.timers.tick(89999)
  assert.equal(frame.setup, true)
  t.mock.timers.tick(1)
  assert.equal(frame.current, 0)
})

test('the offline document contains all styles and no external scripts', () => {
  const { body } = device().reply({ method: 'GET', path: '/' })
  assert.match(body, /Your slideshow/)
  assert.doesNotMatch(body, /<script src=|<link rel="stylesheet"/)
  for (const selector of ['.actions', '.row', '#pick', '#preview'])
    assert.ok(body.includes(selector))
})

test('PNG rows use the device dimensions including odd widths', async () => {
  const rgba = new Uint8ClampedArray([
    0, 0, 0, 255, 255, 255, 255, 255, 255, 255, 0, 255, 255, 0, 0, 255, 0, 0, 255, 255, 0, 255, 0,
    255,
  ])
  const encoded = await indexedPng(dither(rgba, 3, 2, palette), 3, 2, palette)
  assert.deepEqual([...encoded.slice(16, 26)], [0, 0, 0, 3, 0, 0, 0, 2, 4, 3])
  assert.deepEqual([...inflateSync(encoded.slice(71, -16))], [0, 0x01, 0x20, 0, 0x34, 0x50])
})

test('diagnostic component handles button events without a button scanner', () => {
  const modules = { '@geastack/core': { Component: class {}, Store: class {} } }
  const { pattern } = (modules['../stores/PatternStore'] = load(
    '../er2-check/src/stores/PatternStore.ts',
    modules,
  ))
  const { Check } = load('../er2-check/src/components/Check.tsx', modules)
  const check = new Check()
  const { onKeyDown, onKeyUp } = check.template().props
  for (const code of ['Boot', 'Power', 'User', 'User']) {
    onKeyDown({ code })
    onKeyUp({ code })
    assert.equal(pattern.inverted, code === 'User')
    assert.equal(check.template().props.class.inverted, pattern.inverted)
  }
})

test('existing albums migrate without decoding photos and support touch and Enter', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const disk = new Map([
    ['/sdcard/er2-frame/0.idx', Uint8Array.of(1, 2)],
    ['/sdcard/er2-frame/0-1.png', png],
  ])
  const { view, frame } = device(disk)
  view.template().props.onClick()
  assert.equal(frame.source, '/sdcard/photo-frame/0-1.png')
  assert.equal(disk.get(frame.source), png)
  view.template().props.onKeyDown({ code: 'Enter' })
  assert.equal(frame.setup, true)
})

test('full-color panels accept dimension-checked JPEGs and serve the correct type', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const display = { width: 320, height: 240, cornerRadius: 12, palette: [], refreshTime: 0 }
  const { reply, disk } = device(new Map(), true, display)
  const jpeg = new Uint8Array(64)
  jpeg.set([255, 216, 255, 224, 0, 4, 0, 0, 255, 192, 0, 17, 8, 0, 240, 1, 64])
  assert.equal(reply(upload(0, 1, png)).status, 400)
  assert.equal(reply(upload(0, 1, jpeg)).body, 'OK')
  jpeg[16] = 0
  assert.equal(reply(upload(0, 1, jpeg)).status, 400)
  const photo = device(disk, true, display).reply({ method: 'GET', path: '/photo/0' })
  assert.equal(photo.contentType, 'image/jpeg')
  assert.match(photo.file, /\.jpg$/)
})
