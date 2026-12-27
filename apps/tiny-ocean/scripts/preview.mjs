// Draws the ocean face offline, with the code the watch runs, as PNG files.
//
//   node scripts/preview.mjs <directory> [--time=1548] [--steps=240,264] [--tap=240:300:340] [--tilt=0.5] [--pace=2]
//     [--display=410x502:70] [--second=12]
//
// --display is a display's width and height, and after the colon the radius of
// its corners or -1 for a round one. The pictures are then what it shows.
//
// Each entry of --steps saves one picture after that many simulation steps.
// --tap=step:x:y strikes the water at a point of the 600-unit dial.
import fs from 'node:fs'
import module from 'node:module'
import path from 'node:path'
import zlib from 'node:zlib'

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
const { Bezel } = await import('../ocean/bezel.ts')
const { Pane } = await import('../ocean/pane.ts')
const options = process.argv.slice(2)
const directory = options.find((o) => !o.startsWith('--'))
const read = (name, fallback) =>
  options.find((o) => o.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback

if (!directory) {
  throw new Error('Name the directory the pictures go to')
}

function png(pixels, width, height) {
  const rows = Buffer.alloc((width * 3 + 1) * height)

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const color = pixels[y * width + x]
      const at = y * (width * 3 + 1) + 1 + x * 3
      const r = color >> 11
      const g = (color >> 5) & 63
      const b = color & 31

      rows[at] = (r << 3) | (r >> 2)
      rows[at + 1] = (g << 2) | (g >> 4)
      rows[at + 2] = (b << 3) | (b >> 2)
    }
  }

  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data])
    const size = Buffer.alloc(4)
    const check = Buffer.alloc(4)

    size.writeUInt32BE(data.length)
    check.writeUInt32BE(zlib.crc32(body))

    return Buffer.concat([size, body, check])
  }

  const header = Buffer.alloc(13)

  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 2

  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const steps = read('steps', '240').split(',').map(Number)
const taps = options
  .filter((o) => o.startsWith('--tap='))
  .map((o) => o.slice(6).split(':').map(Number))
const [across, down, corners] = read('display', '466x466:-1').split(/[x:]/).map(Number)
const bezel = new Bezel(across, down, corners)
const pane = bezel.first && across === 466 ? null : new Pane(bezel)
const scene = new Scene(
  read('time', '1548'),
  read('date', 'TUE, DEC 22'),
  24,
  Number(read('pace', '1')),
  bezel,
)

scene.second = Number(read('second', '12'))

// What the display shows of the picture.
function shown(pixels) {
  if (pane !== null) {
    const out = new Uint16Array(across * down)

    // In strips, as a board asks for them. The picture is painted once more.
    for (let y = 0; y < down; y += 24) {
      const rows = Math.min(24, down - y)

      const strip = out.subarray(y * across, (y + rows) * across)
      const words = new Int32Array(strip.buffer, strip.byteOffset, strip.length >> 1)

      pane.paint(scene.shade, scene.face, strip, words, y, rows)
    }

    return out
  }

  return pixels
}

const tilt = Number(read('tilt', '0'))
const started = performance.now()

for (let step = 1; step <= Math.max(...steps); step++) {
  for (const [at, x, y] of taps) {
    if (at === step) {
      scene.water.strike(x, y, 1.55)
    }
  }

  scene.step(tilt)
  if (steps.includes(step)) {
    const file = path.join(directory, `${read('name', 'ocean')}-${step}.png`)

    fs.writeFileSync(file, png(shown(scene.draw()), across, down))
    console.log(
      `${file} drops=${scene.water.drops} bubbles=${scene.water.pearls} top=${scene.water.top}`,
    )
  }
}

console.log(`${Math.max(...steps)} steps in ${(performance.now() - started).toFixed(0)} ms`)
