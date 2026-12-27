import {
  clockDigits,
  labelAdvance,
  labelCharacters,
  labelOutlines,
  secondAdvance,
  secondDigits,
} from './glyphs'
import { Bezel } from './bezel'
import { Outline, Stencil } from './shape'
import { Layout, calmRow } from './water'

// Everything on the dial that stays put: its ground, the numerals with their
// relief and shadow, and the light the numerals keep from the water.
//
// The scene was laid out on a 600-unit dial and drawn at 466 pixels, and a
// unit is still that many pixels. Shading samples are two pixels apart. What
// lies on the dial is placed around the middle of the display: the numerals
// with their feet in the calm sea, the date between them and the top, the
// seconds between them and the bottom.
const scale = 466 / 600

// Rows the numerals and their shadow can touch.
export const bandRows: i32 = 164
const maskRows: i32 = 144

// The numerals again at one byte per sample, for refraction and collisions.
export const glyphRows: i32 = 72
// How many samples the waves may shift a numeral by, either way.
export const sway: i32 = 12
// The wave emblem and the date, at full size.
const labelRows: i32 = 60
const labelColumns: i32 = 210

// The seconds, their two rules and the name of the engine below them.
export const secondColumns: i32 = 110
export const secondRows: i32 = 44

// One time of day, complete enough to be swapped in at once.
export class Numerals {
  text = ''
  next: i32 = 0
  // Standard RGB565.
  picture: Uint16Array
  // The same pixels in pairs, for copying.
  words: Int32Array
  // One byte per sample, 256 to a row, for the whole dial and what the waves
  // may look for past it.
  glyph: Uint8Array
  // For each row of blocks, a bit for every tile a numeral can be seen in: 24
  // samples by three, and what the waves bring in from around them.
  tiles: Int32Array
  // The sunlight that gets past the numerals, for each row of water cells at
  // the three samples between one cell's centre and the next one's.
  sun: Uint8Array

  constructor(wide: i32, layout: Layout) {
    this.picture = new Uint16Array(wide * bandRows)
    this.words = new Int32Array(this.picture.buffer)
    this.glyph = new Uint8Array(256 * (3 * layout.down + 16))
    this.tiles = new Int32Array(layout.down)
    this.sun = new Uint8Array(layout.sunBytes)
  }
}

export class Face {
  // The rows of the dial above the picture, on a display taller than that.
  sky: Uint16Array
  // The minute marks that lie in them, as `marks` has them, counted from the
  // first of those rows.
  skyMarks = new Int32Array(0)
  // The picture: its width and height in pixels, and half its width.
  wide: i32
  tall: i32
  half: i32
  layout: Layout
  ground: Uint16Array
  groundWords: Int32Array
  shown: Numerals
  spare: Numerals
  mask: Uint8Array
  blur: Uint8Array
  digits: Outline[] = []
  small: Outline[] = []
  label: Outline[] = []
  // How much of the light the round glass lets through, of 256, by distance
  // from the middle squared.
  glass = new Uint16Array(2048)
  // The same at the middle of each water cell, of 227, going on past the edge.
  vignette: Uint8Array
  absorbed = new Uint8Array(256)
  reach = new Int32Array(64)
  // Minute marks: pixel index << 7 | major << 6 | opacity of 32. The index
  // counts rows of as many pixels as the painter writes, from the first column
  // of the picture on.
  marks = new Int32Array(0)
  markRow: Int32Array
  // The seconds, their two rules and the engine's name, as opacity of 32.
  secondText = -1
  engine = ''
  second = new Uint8Array(secondColumns * secondRows)
  date = ''
  seed: i32 = 7177
  // The outline of the dial, and how much smaller the numerals are for it, and
  // the date and the seconds.
  bezel: Bezel
  fit: f32
  less: f32
  // How far from the middle the picture goes on, as `rim` counts, in pixels.
  edge: i32 = 234
  // How far right and down of where the first watch has it the middle of the
  // dial is, in units, and how far down the numerals are.
  overX: f32 = 0
  overY: f32 = 0
  lower: f32 = 0
  // How much closer the circles of the ground lie on a smaller dial.
  tight: f32 = 1
  // The first row of the numerals' band, and of their samples.
  bandTop: i32 = 138
  glyphTop: i32 = 69
  // Where the emblem and the date go, and how large they are.
  labelLeft: i32 = 128
  labelTop: i32 = 48
  labelWide: i32 = labelColumns
  labelTall: i32 = labelRows
  // Where the seconds go.
  secondLeft: i32 = 178
  secondTop: i32 = 356
  // Work units in one set of numerals: outlines, blur, picture, samples, light.
  units: i32

  constructor(bezel: Bezel = new Bezel(466, 466, -1)) {
    const layout = new Layout(bezel)
    const wide: i32 = bezel.wide
    const tall: i32 = bezel.tall

    this.bezel = bezel
    this.layout = layout
    this.wide = wide
    this.tall = tall
    this.half = wide >> 1
    this.units = 5 + maskRows + bandRows + glyphRows + layout.down
    this.ground = new Uint16Array(wide * tall)
    this.groundWords = new Int32Array(this.ground.buffer)
    this.shown = new Numerals(wide, layout)
    this.spare = new Numerals(wide, layout)
    this.mask = new Uint8Array(wide * maskRows)
    this.blur = new Uint8Array(wide * maskRows)
    this.vignette = new Uint8Array(layout.cells)
    this.markRow = new Int32Array(tall + 1)
    this.sky = new Uint16Array(wide * bezel.lift)
    // At full size they come within 37 pixels of the sides of the picture. The
    // marks along the edge keep their room.
    this.fit = Math.min(1, (bezel.halfX - 30) / 196)
    this.less = Math.min(1, bezel.halfX / 160)
    this.arrange()
    for (let i: i32 = 0; i < 10; i++) {
      this.digits.push(new Outline(clockDigits[i], 6))
      this.small.push(new Outline(secondDigits[i], 3))
    }

    for (let i: i32 = 0; i < labelOutlines.length; i++) {
      this.label.push(new Outline(labelOutlines[i], 3))
    }

    // A round glass ends in black. Any other has the edge of the display there,
    // which takes its last pixels from a little further out.
    this.edge = bezel.round ? 234 : 237
    for (let i: i32 = 0; i < 1800; i++) {
      this.glass[i] = i * 32 > this.edge * this.edge ? 0 : (256 * clearness(i * 32) + 0.5) | 0
    }

    for (let at: i32 = 0; at < layout.cells; at++) {
      // Twice how far the middle of the cell is from that of the sea.
      const x: i32 = (at % layout.across) * 12 - 8 - bezel.twiceX
      const y: i32 = ((at / layout.across) | 0) * 12 - 8 - bezel.twiceY

      this.vignette[at] = (227 * clearness(bezel.rim(x, y) >> 2) + 0.5) | 0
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

  // Places what lies on the dial. The first watch has all of it where it was
  // drawn for.
  arrange() {
    const bezel = this.bezel

    if (bezel.first) {
      return
    }

    const less = this.less
    // The calm sea, as the water has it: a little below the middle, and lower
    // where the sea is too wide for the water there is.
    const top: f32 = bezel.midY - bezel.halfY - 2 * bezel.rise
    const bottom: f32 = bezel.midY + bezel.halfY
    const sea: f32 = calmRow(bezel) * 6 - 7
    // The numerals stand in it as deep as they do on the first watch.
    const amid: f32 = sea - 52.35 * this.fit
    const label: f32 = top + 0.3734 * (amid - top)
    const second: f32 = amid + 0.6576 * (bottom - amid)

    this.overX = (bezel.midX - 233) / scale
    this.overY = (bezel.midY - bezel.rise - 233) / scale
    this.lower = amid / scale - 269
    this.tight = Math.max(1, 233 / Math.min(bezel.halfX, bezel.halfY + bezel.rise))
    this.bandTop = Math.max(0, Math.min(this.tall - bandRows, Math.round(amid - 71))) & ~1
    this.glyphTop = this.bandTop >> 1
    this.labelWide = Math.ceil(labelColumns * less)
    this.labelTall = Math.ceil(labelRows * less)
    this.labelLeft = Math.round(bezel.midX - 105 * less)
    this.labelTop = Math.round(label - 30 * less)
    this.secondLeft = Math.round(bezel.midX - 55)
    this.secondTop = Math.max(0, Math.min(this.tall - secondRows, Math.round(second - 22)))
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

    this.prepare(time, this.units)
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

    while (work > 0 && set.next < this.units) {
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
    const { bandTop, fit } = this
    const size: i32 = this.wide
    // The middle of the dial, and that of the numerals' band, in units.
    const across = 300 + this.overX
    const down = 269 + this.lower
    let left: i32 = Math.round(across * scale) - 13

    // They get smaller around the middle of their band.
    if (n < 4) {
      const middle = (across + (n - 1.5 + (n < 2 ? -0.155 : 0.155)) * 117 * fit) * scale
      const wide = (117 / 667) * scale * fit
      const tall = (176 / 700) * scale * fit

      left = (middle - 48) | 0
      stencil.add(
        this.digits[text.charCodeAt(n) - 48],
        wide,
        0,
        0,
        -tall,
        middle - 333.5 * wide - left,
        (down + 88 * fit) * scale - bandTop,
      )
    } else {
      const dot = circle(10 * scale * fit)

      stencil.add(dot, 1, 0, 0, 1, across * scale - left, (down - 33 * fit) * scale - bandTop)
      stencil.add(dot, 1, 0, 0, 1, across * scale - left, (down + 33 * fit) * scale - bandTop)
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
    const size: i32 = this.wide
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
    const y: i32 = this.bandTop + n
    const mask = this.mask
    const blur = this.blur
    const ground = this.ground
    const size: i32 = this.wide
    const inside: i32 = n < maskRows ? n * size : -1
    const bevel: i32 = n >= 2 && n - 2 < maskRows ? (n - 2) * size : -1
    // How far down the numerals a row is, in units from 84 above their middle.
    const foot =
      this.fit === 1 ? y / scale - 185 - this.lower : (y / scale - 269 - this.lower) / this.fit + 84
    // In 1/32 like the grain, darker towards the foot.
    const fade: i32 = Math.max(0, foot) * 4.48 + 0.5
    const dy: i32 = 2 * y + 1 - this.bezel.twiceY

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
      const dx: i32 = 2 * x + 1 - this.bezel.twiceX
      const glass: i32 = this.glass[(this.bezel.rim(dx, dy) >> 7) & 2047]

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
    const { half, tall } = this
    const size: i32 = this.wide
    const row: i32 = this.glyphTop + n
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
      if (j >= 0 && j * 6 < tall + 14) {
        set.tiles[j] |= seen
      }
    }
  }

  // Looks back along the sun's direction for the numerals in its way, from
  // the row of samples nearest the middle of a row of cells.
  lightRow(set: Numerals, j: i32) {
    const glyph = set.glyph
    const reach = this.reach
    const { glyphTop, half } = this
    const N: i32 = this.layout.across
    const shaft: i32 = this.layout.shaft
    const r: i32 = j * 3 - 2

    for (let i: i32 = 0; i < N; i++) {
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

        set.sun[j * shaft + n * N + i] = this.absorbed[Math.min(255, sum >> 8)]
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

    for (let y: i32 = -this.bezel.lift; y < this.tall; y++) {
      this.groundRow(y, art, levels, ramp)
    }

    // The marks above the picture lie on nothing that moves.
    const sky = this.sky
    const marks = this.skyMarks

    for (let n: i32 = 0; n < marks.length; n++) {
      const word: i32 = marks[n]

      const at: i32 = word >> 7
      const alpha: i32 = word & 63
      const below: i32 = sky[at]
      const ink: i32 = (word & 64) === 0 ? 0x0780e01b : 0x06c0e817
      const mixed: i32 =
        ((((below | (below << 16)) & 0x07e0f81f) * (32 - alpha) + ink * alpha) >>> 5) & 0x07e0f81f

      sky[at] = mixed | (mixed >>> 16)
    }
  }

  // Rows above the picture count down from -1.
  groundRow(y: i32, art: Uint8Array, levels: Int32Array, ramp: Int32Array) {
    const ground = y < 0 ? this.sky : this.ground
    const glass = this.glass
    const { half, labelLeft, labelTop, labelWide, tight } = this
    const size: i32 = this.wide
    let seed: i32 = this.seed
    // From 60 units below the middle of the dial and 48 to its left.
    const qy: f32 = ((y + 0.5) / scale - 360 - this.overY) * tight + 60 * (tight - 1)
    const step: f32 = 2 / scale

    // The gradient's circles drift, so solve for the one through each sample.
    for (let c: i32 = 0; c <= half; c++) {
      const qx: f32 = (c * step - 252 - this.overX) * tight - 48 * (tight - 1)
      const along: f32 = qx * 48 - qy * 30
      const root: f32 = Math.sqrt(along * along + 112396 * (qx * qx + qy * qy))
      const t: i32 = ((root - along) * 0.00911065) | 0

      levels[c] = t > 1023 ? 1023 : t
    }

    const dy: i32 = 2 * y + 1 - this.bezel.twiceY
    const row: i32 = (y < 0 ? y + this.bezel.lift : y) * size
    // The rows the wave emblem and the date sit in, the emblem in the upper ones.
    const inked: i32 = y >= labelTop && y < labelTop + this.labelTall ? labelWide : 0
    const line: i32 = (y - labelTop) * labelWide - labelLeft
    const emblem: boolean = y < labelTop + Math.round(24 * this.less)

    for (let x: i32 = 0; x < size; x++) {
      const dx: i32 = 2 * x + 1 - this.bezel.twiceX
      const reach: i32 = this.bezel.rim(dx, dy)

      if (reach > (this.bezel.round ? 217500 : 224676)) {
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

      if (x >= labelLeft && x < labelLeft + inked) {
        const ink: i32 = art[line + x]
        const cover: i32 = ink + (ink >> 7)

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
    const less = this.less
    const size = scale * less
    const stencil = new Stencil(this.labelWide, this.labelTall)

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
      stencil.add(wave, size, 0, 0, size, -128 * less, -48 * less)
    }

    this.spell(stencil, date, (302 * scale - 128) * less, (132 * scale - 48) * less, less)

    return cover(stencil, 255)
  }

  // 20-unit letters, spaced to the width the date has in Helvetica.
  spell(stencil: Stencil, text: string, middle: number, y: number, less: number) {
    const em = 0.0208 * scale * less
    const gap = 3.3 * scale * less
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
    const above: number[] = []
    const stencil = new Stencil(20, 20)
    const { high, lift, low, midX, rise, stride } = this.bezel
    const size: i32 = this.wide
    // The middle of the dial, which the marks point to.
    const middle = this.bezel.midY - rise

    for (let i: i32 = 0; i < 60; i++) {
      const major = i % 5 === 0
      const w = major ? 1.5 : 0.75
      const h = major ? 13 : 6
      const angle = (i * Math.PI) / 30
      // They end 19 units inside the edge, wherever that is in their direction.
      const far = this.bezel.ray(Math.sin(angle), -Math.cos(angle), 19 * scale) / scale
      const mark = new Outline(`M${-w} ${-far}L${w} ${-far}L${w} ${h - far}L${-w} ${h - far}`, 1)
      const c = Math.cos(angle) * scale
      const s = Math.sin(angle) * scale
      const left: i32 = Math.floor(midX + (far - 6) * s - 10)
      const top: i32 = Math.floor(middle - (far - 6) * c - 10)

      stencil.clear()
      stencil.add(mark, c, s, -s, c, midX - left, middle - top)
      const ink = cover(stencil, major ? 32 : 17)

      for (let k: i32 = 0; k < 400; k++) {
        const x: i32 = left + (k % 20)
        const y: i32 = top + ((k / 20) | 0)

        if (ink[k] > 0 && x >= low * 2 && x < high * 2 && y >= -lift && y < this.tall) {
          const word = ((((y < 0 ? y + lift : y) * size + x) * 2 + (major ? 1 : 0)) << 6) | ink[k]

          if (y < 0) {
            above.push(word)
          } else {
            list.push(word)
          }
        }
      }
    }

    list.sort((a, b) => a - b)
    const marks = new Int32Array(list)
    let at: i32 = 0

    for (let y: i32 = 0; y <= this.tall; y++) {
      while (at < marks.length && marks[at] >> 7 < y * size) {
        at++
      }

      this.markRow[y] = at
    }

    // In order, they now count the rows that the painter writes.
    for (let n: i32 = 0; n < marks.length; n++) {
      const pixel: i32 = marks[n] >> 7
      const row: i32 = (pixel / size) | 0

      marks[n] = ((row * stride + pixel - row * size) << 7) | (marks[n] & 127)
    }

    this.marks = marks
    this.skyMarks = new Int32Array(above)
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
    const less = this.less
    const size = scale * less
    const em = 0.033 * size
    const tens: i32 = (value / 10) | 0
    const ones: i32 = value % 10
    // Around the middle of their box, which the first watch has 233 pixels
    // across and 378 down.
    const left = 55 - 233 * less
    const top = 22 - 378 * less
    const x = 300 * size - ((secondAdvance[tens] + secondAdvance[ones]) * em) / 2 + left
    const y = 487 * size + top

    stencil.add(this.small[tens], em, 0, 0, -em, x, y)
    stencil.add(this.small[ones], em, 0, 0, -em, x + secondAdvance[tens] * em, y)
    this.spell(stencil, engine, 300 * size + left, 513 * size + top, less)
    stencil.add(rule, size, 0, 0, size, left, top)
    stencil.add(rule, size, 0, 0, size, 97 * size + left, top)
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
