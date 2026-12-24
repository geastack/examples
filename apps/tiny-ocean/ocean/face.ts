import {
  clockDigits,
  labelAdvance,
  labelCharacters,
  labelOutlines,
  secondAdvance,
  secondDigits,
} from './glyphs'
import { Outline, Stencil } from './shape'

// Everything on the dial that stays put: its ground, the numerals with their
// relief and shadow, and the light the numerals keep from the water.
//
// The scene is laid out on a 600-unit dial and drawn at 466 pixels. Shading
// samples are two pixels apart.
export const size: i32 = 466
export const half: i32 = 233
const scale = 466 / 600

// Rows the numerals and their shadow can touch.
export const bandTop: i32 = 138
export const bandRows: i32 = 164
const maskRows: i32 = 144

// The numerals again at one byte per sample, for refraction and collisions.
export const glyphTop: i32 = 69
export const glyphRows: i32 = 72
// How many samples the waves may shift a numeral by, either way.
export const sway: i32 = 12
const labelTop: i32 = 48
const labelRows: i32 = 60

// Where the seconds, their two rules and the name of the engine below them go.
export const secondLeft: i32 = 178
export const secondTop: i32 = 356
export const secondColumns: i32 = 110
export const secondRows: i32 = 44
// Work units in one set of numerals: outlines, blur, picture, samples, light.
const units: i32 = 5 + maskRows + bandRows + glyphRows + 80

// One time of day, complete enough to be swapped in at once.
export class Numerals {
  text = ''
  next: i32 = 0
  // Standard RGB565.
  picture = new Uint16Array(size * bandRows)
  // The same pixels in pairs, for copying.
  words = new Int32Array(this.picture.buffer)
  // One byte per sample, 256 to a row, for the whole dial.
  glyph = new Uint8Array(65536)
  // For each row of blocks, a bit for every tile a numeral can be seen in: 24
  // samples by three, and what the waves bring in from around them.
  tiles = new Int32Array(80)
  // The sunlight that gets past the numerals, for each row of water cells at
  // the three samples between one cell's centre and the next one's.
  sun = new Uint8Array(80 * 240)
}

export class Face {
  ground = new Uint16Array(size * size)
  groundWords = new Int32Array(this.ground.buffer)
  shown = new Numerals()
  spare = new Numerals()
  mask = new Uint8Array(size * maskRows)
  blur = new Uint8Array(size * maskRows)
  digits: Outline[] = []
  small: Outline[] = []
  label: Outline[] = []
  // How much of the light the round glass lets through, of 256, by distance
  // from the middle squared.
  glass = new Uint16Array(2048)
  // The same at the middle of each water cell, of 227, going on past the edge.
  vignette = new Uint8Array(6400)
  absorbed = new Uint8Array(256)
  reach = new Int32Array(64)
  // Minute marks: pixel index << 7 | major << 6 | opacity of 32.
  marks = new Int32Array(0)
  markRow = new Int32Array(size + 1)
  // The seconds, their two rules and the engine's name, as opacity of 32.
  secondText = -1
  engine = ''
  second = new Uint8Array(secondColumns * secondRows)
  date = ''
  seed: i32 = 7177

  constructor() {
    for (let i: i32 = 0; i < 10; i++) {
      this.digits.push(new Outline(clockDigits[i], 6))
      this.small.push(new Outline(secondDigits[i], 3))
    }

    for (let i: i32 = 0; i < labelOutlines.length; i++) {
      this.label.push(new Outline(labelOutlines[i], 3))
    }

    for (let i: i32 = 0; i < 1800; i++) {
      this.glass[i] = i * 32 > 234 * 234 ? 0 : (256 * clearness(i * 32) + 0.5) | 0
    }

    for (let at: i32 = 0; at < 6400; at++) {
      const x: i32 = (at % 80) * 6 - 237
      const y: i32 = ((at / 80) | 0) * 6 - 237

      this.vignette[at] = (227 * clearness(x * x + y * y) + 0.5) | 0
    }

    for (let i: i32 = 0; i < 256; i++) {
      this.absorbed[i] = Math.round(255 * (1 - 0.89 * (1 - Math.exp(-i / 90))))
    }

    // The shadow a numeral leaves behind it, denser near one depth.
    for (let i: i32 = 1; i < 63; i++) {
      const far = i * 2.5751

      this.reach[i] = Math.round(
        90 * 1.2876 * (0.021 * (1 - far / 162) + 0.21 * Math.exp(-((far - 79) * (far - 79)) / 110)),
      )
    }

    this.drawMarks()
  }

  random(): i32 {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0

    return this.seed >>> 24
  }

  // Shows `time` ("1548") and `date`, finishing whatever is not prepared yet.
  show(time: string, date: string) {
    if (this.date !== date) {
      this.date = date
      this.drawGround(date)
      this.shown.text = ''
      this.spare.text = ''
    }

    if (this.shown.text === time) {
      return false
    }

    this.prepare(time, units)
    const spare = this.spare

    this.spare = this.shown
    this.shown = spare

    return true
  }

  // Does up to `work` rows of the next picture, so the change costs no frame.
  prepare(time: string, work: i32) {
    const set = this.spare

    if (set.text !== time) {
      set.text = time
      set.next = 0
    }

    while (work > 0 && set.next < units) {
      this.unit(set, set.next)
      set.next++
      work--
    }
  }

  unit(set: Numerals, n: i32) {
    if (n < 5) {
      this.drawDigit(set.text, n)

      return
    }

    n -= 5
    if (n < maskRows) {
      this.blurRow(n)

      return
    }

    n -= maskRows
    if (n < bandRows) {
      this.pictureRow(set, n)

      return
    }

    n -= bandRows
    if (n < glyphRows) {
      this.sampleRow(set, n)

      return
    }

    this.lightRow(set, n - glyphRows)
  }

  drawDigit(text: string, n: i32) {
    if (n === 0) {
      this.mask.fill(0)
    }

    const stencil = new Stencil(96, maskRows)
    let left: i32 = 220

    if (n < 4) {
      const middle = (300 + (n - 1.5 + (n < 2 ? -0.155 : 0.155)) * 117) * scale
      const wide = (117 / 667) * scale
      const tall = (176 / 700) * scale

      left = (middle - 48) | 0
      stencil.add(
        this.digits[text.charCodeAt(n) - 48],
        wide,
        0,
        0,
        -tall,
        middle - 333.5 * wide - left,
        357 * scale - bandTop,
      )
    } else {
      const dot = circle(10 * scale)

      stencil.add(dot, 1, 0, 0, 1, 300 * scale - left, 236 * scale - bandTop)
      stencil.add(dot, 1, 0, 0, 1, 300 * scale - left, 302 * scale - bandTop)
    }

    const sums = stencil.sums
    const mask = this.mask

    for (let y: i32 = stencil.y0; y < stencil.y1; y++) {
      let sum: f32 = 0

      for (let x: i32 = 0; x < 96; x++) {
        sum += sums[y * 98 + x]
        const part: f32 = sum < 0 ? -sum : sum
        const cover: i32 = ((part > 1 ? 1 : part) * 255 + 0.5) | 0

        if (cover > 0) {
          const at: i32 = y * size + left + x
          const all: i32 = mask[at] + cover

          mask[at] = all > 255 ? 255 : all
        }
      }
    }
  }

  // Two passes of a five-pixel box along the row.
  blurRow(y: i32) {
    const mask = this.mask
    const blur = this.blur
    const row: i32 = y * size

    for (let x: i32 = 4; x < size - 4; x++) {
      const at: i32 = row + x

      blur[at] =
        ((mask[at] * 5 +
          (mask[at - 1] + mask[at + 1]) * 4 +
          (mask[at - 2] + mask[at + 2]) * 3 +
          (mask[at - 3] + mask[at + 3]) * 2 +
          mask[at - 4] +
          mask[at + 4]) *
          2621) >>
        16
    }
  }

  pictureRow(set: Numerals, n: i32) {
    const y: i32 = bandTop + n
    const mask = this.mask
    const blur = this.blur
    const ground = this.ground
    const inside: i32 = n < maskRows ? n * size : -1
    const bevel: i32 = n >= 2 && n - 2 < maskRows ? (n - 2) * size : -1
    // In 1/32 like the grain, darker towards the foot.
    const fade: i32 = Math.max(0, y / scale - 185) * 4.48 + 0.5
    const dy: i32 = 2 * y - 465

    for (let x: i32 = 0; x < size; x++) {
      const at: i32 = n * size + x
      let color: i32 = ground[y * size + x]
      let cover: i32 = inside < 0 ? 0 : mask[inside + x]
      let soft: i32 = 0

      // The drop shadow, 4 pixels left and 13 down, seven rows deep.
      if (x < size - 4) {
        for (let i: i32 = 0; i < 7; i++) {
          const from: i32 = n - 16 + i

          if (from >= 0 && from < maskRows) {
            const weight: i32 = i < 4 ? i + 1 : 7 - i

            soft += blur[from * size + x + 4] * weight
          }
        }
      }

      if (cover === 0 && soft === 0 && bevel < 0) {
        set.picture[at] = color
        continue
      }

      let r: i32 = (color >> 11) << 3
      let g: i32 = ((color >> 5) & 63) << 2
      let b: i32 = (color & 31) << 3
      const dark: i32 = 256 - ((soft * 133) >> 12)

      r = (r * dark) >> 8
      g = (g * dark) >> 8
      b = (b * dark) >> 8
      const dx: i32 = 2 * x - 465
      const glass: i32 = this.glass[((dx * dx + dy * dy) >> 7) & 2047]

      // A white edge, one pixel left and two down, under the ivory face.
      const edge: i32 = bevel >= 0 && x < size - 1 ? mask[bevel + x + 1] : 0

      if (edge > cover) {
        const white: i32 = (255 * glass) >> 8

        r += ((white - r) * edge) >> 8
        g += ((white - g) * edge) >> 8
        b += ((white - b) * edge) >> 8
      }

      if (cover > 0) {
        cover += cover >> 7
        const grain: i32 = this.random() - 128 - fade

        r += (((((8160 + grain) * glass) >> 13) - r) * cover) >> 8
        g += (((((7776 + grain) * glass) >> 13) - g) * cover) >> 8
        b += (((((7392 + grain) * glass) >> 13) - b) * cover) >> 8
      }

      color = pack(r, g, b)
      set.picture[at] = color
    }
  }

  sampleRow(set: Numerals, n: i32) {
    const mask = this.mask
    const row: i32 = glyphTop + n
    let seen: i32 = 0

    if (n === 0) {
      set.tiles.fill(0)
    }

    for (let c: i32 = 0; c < half; c++) {
      // Four pixels each way, twice the sample, so edges bend without steps.
      let sum: i32 = 0

      for (let y: i32 = Math.max(0, n * 2 - 1); y < n * 2 + 3 && y < maskRows; y++) {
        for (let x: i32 = Math.max(0, c * 2 - 1); x < c * 2 + 3 && x < size; x++) {
          sum += mask[y * size + x]
        }
      }

      set.glyph[row * 256 + c] = sum >> 4
      if (sum >= 16) {
        // Tile t covers the samples from t * 24 - 2 on, row j of blocks those
        // from j * 3 - 2 on.
        const from: i32 = Math.max(0, c + 2 - sway)
        const to: i32 = c + 2 + sway

        seen |= (1 << ((from / 24) | 0)) | (1 << ((to / 24) | 0))
      }
    }

    for (let j: i32 = ((row - sway + 2) / 3) | 0; j * 3 - 2 - sway <= row; j++) {
      set.tiles[j] |= seen
    }
  }

  // Looks back along the sun's direction for the numerals in its way, from
  // the row of samples nearest the middle of a row of cells.
  lightRow(set: Numerals, j: i32) {
    const glyph = set.glyph
    const reach = this.reach
    const r: i32 = j * 3 - 2

    for (let i: i32 = 0; i < 80; i++) {
      for (let n: i32 = 0; n < 3; n++) {
        const c: i32 = Math.max(0, i * 3 - 2 + n)
        let sum: i32 = 0

        for (let t: i32 = Math.max(1, r - glyphTop - glyphRows + 1); t < 63; t++) {
          const column: i32 = c + ((t * 82) >> 8)

          if (r - t < glyphTop) {
            break
          }

          if (column < half) {
            sum += glyph[(r - t) * 256 + column] * reach[t]
          }
        }

        set.sun[j * 240 + n * 80 + i] = this.absorbed[Math.min(255, sum >> 8)]
      }
    }
  }

  // The dial behind everything, in whole numbers: 217,000 pixels in the time
  // it takes to open.
  drawGround(date: string) {
    const art = this.drawLabel(date)
    const levels = new Int32Array(256)
    const ramp = new Int32Array(4096)

    // Red, green and blue in 1/32 along the gradient.
    for (let i: i32 = 0; i < 1024; i++) {
      const t: f32 = i / 1024
      const near: f32 = t < 0.68 ? 1 - t / 0.68 : 0
      const far: f32 = t < 0.68 ? 1 : (1 - t) / 0.32

      ramp[i] = (3 + 6 * far + 20 * near) * 32
      ramp[i + 1024] = (9 + 21 * far + 43 * near) * 32
      ramp[i + 2048] = (8 + 16 * far + 33 * near) * 32
    }

    for (let y: i32 = 0; y < size; y++) {
      this.groundRow(y, art, levels, ramp)
    }
  }

  groundRow(y: i32, art: Uint8Array, levels: Int32Array, ramp: Int32Array) {
    const ground = this.ground
    const glass = this.glass
    let seed: i32 = this.seed
    const qy: f32 = (y + 0.5) / scale - 360
    const step: f32 = 2 / scale

    // The gradient's circles drift, so solve for the one through each sample.
    for (let c: i32 = 0; c <= half; c++) {
      const qx: f32 = c * step - 252
      const along: f32 = qx * 48 - qy * 30
      const root: f32 = Math.sqrt(along * along + 112396 * (qx * qx + qy * qy))
      const t: i32 = ((root - along) * 0.00911065) | 0

      levels[c] = t > 1023 ? 1023 : t
    }

    const dy: i32 = 2 * y - 465
    const row: i32 = y * size
    // The wave emblem and the date sit in rows 48 to 108.
    const inked: i32 = y >= labelTop && y < labelTop + labelRows ? 210 : 0
    const line: i32 = (y - labelTop) * 210 - 128

    for (let x: i32 = 0; x < size; x++) {
      const dx: i32 = 2 * x - 465
      const reach: i32 = dx * dx + dy * dy

      if (reach > 217500) {
        ground[row + x] = 0
        continue
      }

      const c: i32 = x >> 1
      const t: i32 = (levels[c & 255] + levels[(c + (x & 1)) & 255]) >> 1

      seed = (Math.imul(seed, 1664525) + 1013904223) | 0
      const grain: i32 = (seed >>> 24) - 128
      let r: i32 = ramp[t & 4095] + grain
      let g: i32 = ramp[(t + 1024) & 4095] + grain
      let b: i32 = ramp[(t + 2048) & 4095] + grain

      if (x >= 128 && x < 128 + inked) {
        const ink: i32 = art[line + x]
        const cover: i32 = ink + (ink >> 7)
        const emblem: boolean = y < 72

        r += (((emblem ? 7232 : 7520) - r) * cover) >> 8
        g += (((emblem ? 5760 : 7136) - g) * cover) >> 8
        b += (((emblem ? 3712 : 6016) - b) * cover) >> 8
      }

      const light: i32 = glass[(reach >> 7) & 2047]

      ground[row + x] = pack((r * light) >> 13, (g * light) >> 13, (b * light) >> 13)
    }

    this.seed = seed
  }

  drawLabel(date: string) {
    const stencil = new Stencil(210, labelRows)

    for (let line: i32 = 0; line < 3; line++) {
      const path: number[] = []

      // A stroke 2.8 units wide: along one side, then back along the other.
      for (let x: i32 = -25; x <= 25; x += 2) {
        path.push(300 + x, 70 + line * 8 + 3 * Math.sin(x * 0.235) - 1.5)
      }

      for (let x: i32 = 25; x >= -25; x -= 2) {
        path.push(300 + x, 70 + line * 8 + 3 * Math.sin(x * 0.235) + 1.5)
      }

      const wave = new Outline('', 1)

      wave.points = new Float32Array(path)
      wave.ends = new Int32Array([path.length / 2])
      stencil.add(wave, scale, 0, 0, scale, -128, -labelTop)
    }

    this.spell(stencil, date, 302 * scale - 128, 132 * scale - labelTop)

    return cover(stencil, 255)
  }

  // 20-unit letters, spaced to the width the date has in Helvetica.
  spell(stencil: Stencil, text: string, middle: number, y: number) {
    const em = 0.0208 * scale
    const gap = 3.3 * scale
    let width = -gap

    for (let i: i32 = 0; i < text.length; i++) {
      width += labelWidth(text, i) * em + gap
    }

    let x = middle - width / 2

    for (let i: i32 = 0; i < text.length; i++) {
      const glyph: i32 = labelCharacters.indexOf(text[i])

      if (glyph >= 0) {
        stencil.add(this.label[glyph], em, 0, 0, -em, x, y)
      }

      x += labelWidth(text, i) * em + gap
    }
  }

  drawMarks() {
    const list: number[] = []
    const stencil = new Stencil(20, 20)

    for (let i: i32 = 0; i < 60; i++) {
      const major = i % 5 === 0
      const w = major ? 1.5 : 0.75
      const h = major ? 13 : 6
      const mark = new Outline(`M${-w} -281L${w} -281L${w} ${h - 281}L${-w} ${h - 281}`, 1)
      const angle = (i * Math.PI) / 30
      const c = Math.cos(angle) * scale
      const s = Math.sin(angle) * scale
      const left: i32 = Math.floor(233 + 275 * s - 10)
      const top: i32 = Math.floor(233 - 275 * c - 10)

      stencil.clear()
      stencil.add(mark, c, s, -s, c, 233 - left, 233 - top)
      const ink = cover(stencil, major ? 32 : 17)

      for (let k: i32 = 0; k < 400; k++) {
        const x: i32 = left + (k % 20)
        const y: i32 = top + ((k / 20) | 0)

        if (ink[k] > 0 && x >= 0 && x < size && y >= 0 && y < size) {
          list.push((((y * size + x) * 2 + (major ? 1 : 0)) << 6) | ink[k])
        }
      }
    }

    list.sort((a, b) => a - b)
    const marks = new Int32Array(list)
    let at: i32 = 0

    for (let y: i32 = 0; y <= size; y++) {
      while (at < marks.length && marks[at] >> 7 < y * size) {
        at++
      }

      this.markRow[y] = at
    }

    this.marks = marks
  }

  // The seconds, and below them which engine moves the water.
  drawSecond(value: i32, engine: string) {
    if (value === this.secondText && engine === this.engine) {
      return
    }

    this.secondText = value
    this.engine = engine
    const stencil = new Stencil(secondColumns, secondRows)
    const rule = new Outline('M238 474.25L265 474.25L265 475.75L238 475.75', 1)
    const em = 0.033 * scale
    const tens: i32 = (value / 10) | 0
    const ones: i32 = value % 10
    const x = 300 * scale - ((secondAdvance[tens] + secondAdvance[ones]) * em) / 2 - secondLeft
    const y = 487 * scale - secondTop

    stencil.add(this.small[tens], em, 0, 0, -em, x, y)
    stencil.add(this.small[ones], em, 0, 0, -em, x + secondAdvance[tens] * em, y)
    this.spell(stencil, engine, 300 * scale - secondLeft, 513 * scale - secondTop)
    stencil.add(rule, scale, 0, 0, scale, -secondLeft, -secondTop)
    stencil.add(rule, scale, 0, 0, scale, 97 * scale - secondLeft, -secondTop)
    this.second = cover(stencil, 32)
  }
}

function labelWidth(date: string, i: i32) {
  const glyph: i32 = labelCharacters.indexOf(date[i])

  return glyph < 0 ? 278 : labelAdvance[glyph]
}

// Resolves a stencil to one byte per pixel, `full` where it is covered.
// How much light the round glass lets through, `squared` pixels from the middle.
function clearness(squared: i32): f32 {
  const far: f32 = Math.sqrt(squared)
  const t: f32 = (far / scale - 204) / 97
  const dark: f32 = t < 0 ? 0 : t < 0.85 ? (t / 0.85) * 0.32 : 0.32 + ((t - 0.85) / 0.15) * 0.56

  return dark > 0.88 ? 0.12 : 1 - dark
}

function cover(stencil: Stencil, full: i32) {
  const width: i32 = stencil.width
  const height: i32 = stencil.height
  const out = new Uint8Array(width * height)
  const sums = stencil.sums

  for (let y: i32 = 0; y < height; y++) {
    let sum: f32 = 0

    for (let x: i32 = 0; x < width; x++) {
      sum += sums[y * (width + 2) + x]
      const part: f32 = sum < 0 ? -sum : sum

      out[y * width + x] = ((part > 1 ? 1 : part) * full + 0.5) | 0
    }
  }

  return out
}

function circle(radius: number) {
  const points: number[] = []

  for (let i: i32 = 0; i < 24; i++) {
    points.push(radius * Math.cos((i * Math.PI) / 12), radius * Math.sin((i * Math.PI) / 12))
  }

  const out = new Outline('', 1)

  out.points = new Float32Array(points)
  out.ends = new Int32Array([24])

  return out
}

function pack(r: i32, g: i32, b: i32): i32 {
  // To the nearest of the panel's levels, not down to the one below.
  const x: i32 = ((r < 0 ? 0 : r > 255 ? 255 : r) * 31 + 127) / 255
  const y: i32 = ((g < 0 ? 0 : g > 255 ? 255 : g) * 63 + 127) / 255
  const z: i32 = ((b < 0 ? 0 : b > 255 ? 255 : b) * 31 + 127) / 255

  return (x << 11) | (y << 5) | z
}
