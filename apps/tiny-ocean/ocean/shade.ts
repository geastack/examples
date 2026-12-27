import { Simd } from '@geastack/core'
import { Picture, boatHeight, boatWidth } from './boat'
import { type Face, type Numerals, bandRows, secondColumns, secondRows, sway } from './face'
import { type Layout, beamAt, calmRow, lightPlane } from './water'

// Lights the water and lays it over the dial, a few rows at a time.
//
// The code for all of it is several times what the processor's code cache holds,
// and the strips of the display are only a row or two of cells high. So a batch of
// rows is shaded ahead of the strips, step by step: each step goes over the whole
// batch while its code is at hand. A strip then only puts finished samples on the
// dial.
//
// Shading runs at one sample per two pixels, three by three samples between
// four cell centres. A row of cells goes through a few short loops, each over
// all of its samples, which the compiler turns into loops over vectors of eight.
// For that the samples stand in an order of their own, 72 to a tile of eight
// cells: first those a sixth of the way from each cell to the next, eight in the
// upper row of samples, eight in the middle and eight in the lower one, then
// those half way, then the last ones. The finished samples are put back in order
// and smoothed up to full resolution.
const mask: i32 = 0x07e0f81f

// The same painter written by hand for the vector unit, native/ocean_paint.S.
// Returns how many rows it painted: all of them, or none if it could not. The
// four after the rows say where the boat, the drops, the bubbles and the rows
// that were shaded ahead start in a frame, and the last where in `out` the first
// row starts.
declare function oceanPaint(
  shade: Shade,
  out: Uint16Array,
  y: i32,
  rows: i32,
  boat: i32,
  drops: i32,
  pearls: i32,
  laid: i32,
  origin: i32,
): i32

// Rows of blocks shaded in one go, and how many are kept: those, and the last one
// of the batch before.
const batch: i32 = 7
const ring: i32 = 8
const turn: i32 = 7

// The tiles of a row that are shaded in one go, at most: half of them, since the
// lanes lie on the chip, where the strips of the display need room as well.
const stretch: i32 = 5

// Half the brightness of each cell: how much of ripple a, of ripple b and of the
// bright lines goes into it, and what is there without them. Two more are for
// shallow or foamy water only.
// One after the other, each as long as there are cells.
const rippleMix: i32 = 0
const glintMix: i32 = 1
const causticMix: i32 = 2
const calmMix: i32 = 3
const frothMix: i32 = 4
const speckMix: i32 = 5

// A slot of 360 lanes for each value of the samples in flight. They are handed on
// as soon as their value has been used.
const s0: i32 = 0
const s1: i32 = 360
const s2: i32 = 720
const s3: i32 = 1080
const s4: i32 = 1440
const s5: i32 = 1800
const s6: i32 = 2160
const s7: i32 = 2520
const s8: i32 = 2880
const s9: i32 = 3240
const s10: i32 = 3600
const s11: i32 = 3960
const s12: i32 = 4320
const s13: i32 = 4680
// For what a tile does without.
const zeroAt: i32 = 5040
// Where a sample lies within its row, and the thresholds that spread rounding
// over four neighbours, for even and for odd rows of blocks.
const rampAt: i32 = 5400
const grainAt: i32 = 5760
const laneCount: i32 = 6480

// A row of pixels and its opacity.
const lineAt: i32 = 0
const veilAt: i32 = 512
const restCount: i32 = 1024

// Finished samples, 256 to a row and three rows to a block, starting two left of
// the glass and two above it, so that the rows of a block stay together.
const lineWidth: i32 = 256
const pad: i32 = 2
const blockSize: i32 = 3 * lineWidth

// No tiles from the tenth on: a row has ten at the most.
const nothing: i32 = 0x0a0a

export class Shade {
  face: Face
  // Where everything lies in a frame, and the cells: how many in a row, how
  // many rows, and all of them.
  layout: Layout
  across: i32
  down: i32
  cells: i32
  // The height of the picture.
  tall: i32
  boat: Picture | null = null
  // Whether the hand-written painter does it.
  native = false
  // Green, red and blue channels hold three unrelated kinds of ripple. The
  // tile is there twice, so that no lookup has to wrap.
  noise = new Int16Array(0)
  lanes = Simd.lanes(laneCount)
  tones = Simd.lanes(ring * blockSize)
  rest = new Int16Array(restCount)
  frame: Int32Array = new Int32Array(0)
  bytes: Uint8Array = new Uint8Array(0)
  // The last cell of the last row has one beside it and a row below it too.
  mixed: Uint8Array
  // The picture each row was last mixed for.
  picture: i32 = 0
  stirred: Int32Array
  // What the depth of the water does to six kinds of light.
  deep = new Int16Array(1536)
  // The same in pairs: the first kind and the second, and so on.
  depths = new Int32Array(768)
  // Finished samples and their opacity of 32, also as pairs.
  tone = new Uint16Array(this.tones.buffer)
  cover = new Uint16Array(ring * blockSize)
  tonePairs = new Int32Array(this.tone.buffer)
  coverPairs = new Int32Array(this.cover.buffer)
  covers = new Int16Array(this.cover.buffer)
  // One row of pixels and their opacity.
  line = new Uint16Array(this.rest.buffer, lineAt * 2, 512)
  veil = new Uint16Array(this.rest.buffer, veilAt * 2, 512)
  // For each row of blocks at hand, four bits each: the first tile with any water
  // in it, the one after the last, and the same for the longest stretch of tiles
  // that nothing shows through.
  spans = new Int32Array(ring)
  // And from the first to the last tile that needs foam, and the numerals.
  extras = new Int32Array(ring)
  // The tiles of the row in hand that no row of pixels takes any opacity from.
  clear0: i32 = 0
  clear1: i32 = 0
  // The tiles of each row of cells that lie within the glass, and 255 for every
  // cell that some sample within it asks for.
  lefts: Int32Array
  rights: Int32Array
  seen: Uint8Array
  // What the cells of each row have, one bit for each: water that shows, too
  // little to hide what lies behind, too little above, and foam. No tile has
  // cells past the first 80, so that those stay empty.
  marks = new Uint8Array(ring * 96)
  markWords = new Int32Array(this.marks.buffer)
  marked = new Int32Array(ring)
  // The last row of blocks that is shaded.
  block: i32 = -1
  // The row that carries on where the last strip ended.
  follow: i32 = -1
  // Rows to paint, as pairs: from the highest water, boat or spray down, above
  // and below the ones that rest, then the dot's and the seconds' if they are
  // higher up. The dial itself hardly ever changes.
  changed = new Int32Array(8)
  dial: Numerals | null = null
  top: i32 = 0
  // Down below, where nothing but light and slow ripples move, the upper and
  // the lower rows take turns. These are the ones left out.
  rest0: i32 = 0
  rest1: i32 = 0
  // The row of cells from which on they do, and the first that may.
  awake: i32
  still: i32
  lower: boolean = false
  // Rows of blocks with nothing but opaque water in them when last painted.
  calm: Uint8Array
  // How many pixels a row that is painted has, which column of the picture it
  // starts with, and the pairs of pixels of the picture that it holds.
  stride: i32
  shift: i32
  low: i32
  high: i32
  // Middle of the seconds dot, in 1/16 pixel.
  dotX: i32 = 0
  dotY: i32 = 0
  // Drops and bubbles sorted by the band they start in.
  next = new Int32Array(1024)
  first = new Int32Array(64)

  constructor(face: Face) {
    const bezel = face.bezel
    const layout = face.layout
    const N: i32 = layout.across
    const rows: i32 = layout.down

    this.face = face
    this.layout = layout
    this.across = N
    this.down = rows
    this.cells = layout.cells
    this.tall = face.tall
    this.mixed = new Uint8Array(6 * layout.cells + N + 16)
    this.stirred = new Int32Array(rows)
    this.lefts = new Int32Array(rows)
    this.rights = new Int32Array(rows)
    this.seen = new Uint8Array(layout.cells)
    this.awake = rows
    // Ten rows below the calm sea.
    this.still = (calmRow(bezel) | 0) + 10
    this.calm = new Uint8Array(rows)
    this.sink()
    let seed: i32 = 5511

    for (let i: i32 = 0; i < 360; i++) {
      const n: i32 = ((i / 24) | 0) % 3
      const part: i32 = (i >> 3) % 3
      const cell: i32 = ((i / 72) | 0) * 8 + (i & 7)

      seed = (Math.imul(seed, 1664525) + 1013904223) | 0
      // A checkerboard, loosened so that it forms no lines. Every other block
      // takes its opposite.
      const grain: i32 = ((part + cell + n) & 1) * 128 + ((seed >>> 27) & 1) * 64 + 32

      this.lanes[rampAt + i] = part * 256 + cell * 3 + n
      this.lanes[grainAt + i] = grain
      this.lanes[grainAt + 360 + i] = 256 - grain
    }

    this.stride = bezel.stride
    this.shift = bezel.shift
    this.low = bezel.low
    this.high = bezel.high
    // Twice where the middle of the sea is in the grid, in pixels and in cells.
    const amidX: i32 = bezel.twiceX + 14
    const amidY: i32 = bezel.twiceY + 14

    for (let j: i32 = 0; j < rows; j++) {
      // The widest of a block's rows is the one nearest the middle.
      const dy: i32 = Math.max(0, Math.abs(12 * j + 12 - amidY) - 6)
      const span: i32 = bezel.first
        ? Math.sqrt(Math.max(0, 217156 - dy * dy)) | 0
        : (bezel.chord(dy / 12, 0, false) * 12) | 0

      this.lefts[j] = most(0, ((amidX - 16 - span) / 12) | 0) >> 3
      this.rights[j] = (least(N - 2, (((amidX - 16 + span) / 12) | 0) + 1) >> 3) + 1
      for (let i: i32 = 0; i < N; i++) {
        const x: f32 = i * 2 + 1 - amidX / 6
        const y: f32 = j * 2 + 1 - amidY / 6

        // Samples reach a cell and a half past the glass at most.
        this.seen[j * N + i] = (
          bezel.first ? x * x + y * y > 6528 : bezel.room(x * 0.5, y * 0.5, 1.57) < 0
        )
          ? 0
          : 255
      }
    }
  }

  sink() {
    for (let i: i32 = 0; i < 256; i++) {
      const depth = i * 1.7778
      const far = Math.max(0, 1 - depth / 315)
      const shallow = 1 / (1 + depth * 0.035)
      const skin = 1 / (1 + depth * depth * 0.00095)

      this.deep[i] = Math.round(5944 * far * far)
      this.deep[i + 256] = beamAt(depth)
      this.deep[i + 512] = Math.round(4399 * shallow * far)
      this.deep[i + 768] = Math.round(113.5 * skin * far)
      this.deep[i + 1024] = Math.round(907 * (0.07 + 0.93 * shallow))
      // Gone where the water starts to count as calm.
      this.deep[i + 1280] = Math.round(300 * Math.max(0, skin - 0.245))
      for (let kind: i32 = i; kind < 768; kind += 256) {
        this.depths[kind] =
          (this.deep[kind * 2 - i] & 65535) | (this.deep[kind * 2 - i + 256] << 16)
      }
    }
  }

  // `seconds` runs smoothly from 0 to 60.
  begin(frame: Int32Array, seconds: number) {
    const angle = (seconds * Math.PI) / 30
    const changed = this.changed
    const boat = new Picture(frame, this.layout.boatAt)
    const sine = Math.sin(angle)
    const cosine = Math.cos(angle)
    // The dot goes round 31.84 pixels inside the edge.
    const far = this.face.bezel.ray(sine, -cosine, 31.84)
    // Around the middle of the dial, which may be above that of the picture.
    const bezel = this.face.bezel
    const dot: i32 = Math.round((bezel.midY - bezel.rise - far * cosine) * 16)
    const dot0: i32 = (least(dot, this.dotY) - 72) >> 4
    const dot1: i32 = ((most(dot, this.dotY) + 72) >> 4) + 1

    this.dotX = Math.round((bezel.midX + far * sine) * 16)
    this.dotY = dot
    this.boat = boat
    this.follow = -1
    this.frame = frame
    this.bytes = new Uint8Array(frame.buffer)
    const top: i32 = least(this.sort(), least((frame[0] - 2) * 6, boat.top))

    const known: boolean = this.dial === this.face.shown
    const from: i32 = known ? least(top, this.top) : 0

    this.dial = this.face.shown
    this.top = top
    this.relax(known)
    this.stir()
    changed[0] = from
    changed[1] = this.rest0
    changed[2] = this.rest1
    changed[3] = this.tall
    changed[4] = dot0
    changed[5] = least(dot1, from)
    changed[6] = this.face.secondTop
    changed[7] = least(this.face.secondTop + secondRows, from)
  }

  // Chooses the rows that rest, never the same ones twice in a row.
  relax(known: boolean) {
    const calm = this.calm
    const size: i32 = this.tall
    let deep: i32 = this.down - 2

    while (deep > 0 && calm[deep - 1] !== 0) {
      deep--
    }

    // Some rows further down, a frame changes the picture by 1%. The upper part
    // is smaller, because the glass is wider there.
    const from: i32 = most(deep + 4, this.still) * 6
    const middle: i32 = from + (((size - from) * 3) >> 4) * 2

    this.awake = (from / 6) | 0
    this.lower = !this.lower
    if (!known || size - from < 60) {
      this.rest0 = size
      this.rest1 = size
    } else if (this.lower) {
      this.rest0 = most(middle, this.rest1 === size ? 0 : this.rest1)
      this.rest1 = size
    } else {
      this.rest1 = this.rest1 === size ? least(middle, this.rest0) : middle
      this.rest0 = least(from, this.rest1)
    }
  }

  // Buckets drops and bubbles by eighths of 64 rows, for one pass per band, and
  // finds the first row that has any of them.
  sort() {
    const frame = this.frame
    const first = this.first
    const next = this.next
    const drops: i32 = frame[7]
    const pearls: i32 = frame[8]
    const { dropsAt, pearlsAt } = this.layout

    let top: i32 = this.tall

    first.fill(-1)
    for (let n: i32 = 0; n < drops + pearls; n++) {
      const word: i32 = n < drops ? frame[dropsAt + n] : frame[pearlsAt + n - drops]
      const from: i32 = most(0, (((word >> 18) & 8191) >> 4) - 3)
      const row: i32 = from >> 3

      top = least(top, from)
      next[n] = first[row]
      first[row] = n
    }

    return top
  }

  // Paints rows [y, y + rows) of the finished face in standard RGB565.
  // `words` is the same memory, two pixels at a time.
  // `origin` is where in `out` the first of those rows starts, in pixels.
  paint(out: Uint16Array, words: Int32Array, y: i32, rows: i32, origin: i32 = 0) {
    const face = this.face
    const { high, low, stride } = this
    const { boatAt, dropsAt, laidAt, pearlsAt } = this.layout
    // Where the first column of the picture would be, which may be outside.
    const base: i32 = origin - this.shift
    // Water never reaches above the block holding the highest particle.
    const wet: i32 = (this.frame[0] - 2) * 6

    if (
      this.native &&
      oceanPaint(this, out, y, rows, boatAt, dropsAt, pearlsAt, laidAt, origin) === rows
    ) {
      this.follow = y + rows

      return
    }

    if (y !== this.follow) {
      for (let set: i32 = 0; set < ring; set++) {
        this.marked[set] = -1
      }

      this.block = -1
    }

    this.follow = y + rows

    for (let row: i32 = 0; row < rows; row++) {
      const line: i32 = y + row
      const at: i32 = base + row * stride

      if (line >= wet) {
        this.flood(out, words, at, line)
      } else {
        this.dry(out, words, at, line, low, high)
      }
    }

    this.mark(out, base, y, rows, face)
    this.sprinkle(out, base, y, rows, face)
    this.seconds(out, base, y, rows, face)
  }

  // The dial and the boat, in pairs of pixels from `from` to `to`.
  dry(out: Uint16Array, words: Int32Array, at: i32, line: i32, from: i32, to: i32) {
    const face = this.face
    const boat = this.boat
    const { bandTop, half } = face

    if (from >= to) {
      return
    }

    if (line >= bandTop && line < bandTop + bandRows) {
      copy(words, (at >> 1) + from, face.shown.words, (line - bandTop) * half + from, to - from)
    } else {
      copy(words, (at >> 1) + from, face.groundWords, line * half + from, to - from)
    }

    if (boat !== null && line >= boat.top && line < boat.top + boatHeight) {
      this.lay(out, at, line - boat.top, boat, from * 2, to * 2)
    }
  }

  lay(out: Uint16Array, at: i32, row: i32, boat: Picture, start: i32, end: i32) {
    const from: i32 = row * boatWidth
    const x0: i32 = most(boat.lefts[row], start - boat.left)
    const x1: i32 = least(boat.rights[row], end - boat.left)

    if (x0 < x1) {
      const { color, cover, left } = boat

      Simd.blend565(out, at + left + x0, color, from + x0, cover, from + x0, x1 - x0)
    }
  }

  // One row of pixels where there may be water.
  flood(out: Uint16Array, words: Int32Array, at: i32, line: i32) {
    const r: i32 = line >> 1
    const last: i32 = (line & 1) === 1 ? r + 1 : r
    const ja: i32 = ((r + 2) / 3) | 0
    const jb: i32 = ((last + 2) / 3) | 0

    if (this.block < jb) {
      this.advance(ja, jb, line)
    }

    const a: i32 = this.spans[ja & turn]
    const b: i32 = this.spans[jb & turn]
    const la: i32 = ((r + 2) % (3 * ring)) * lineWidth + pad
    const lb: i32 = ((last + 2) % (3 * ring)) * lineWidth + pad
    const wet0: i32 = least(a & 15, b & 15)
    const wet1: i32 = most((a >> 4) & 15, (b >> 4) & 15)
    const solid0: i32 = most((a >> 8) & 15, (b >> 8) & 15)
    const solid1: i32 = least(a >> 12, b >> 12)

    const { high, low } = this
    const left: i32 = most(low, solid0 * 24 - 2)
    const right: i32 = least(high, solid1 * 24 - 2)

    if (solid0 < solid1 && left < right) {
      this.dry(out, words, at, line, low, left)
      this.dry(out, words, at, line, right, high)
      this.shore(out, at, wet0, solid0, la, lb)
      this.shore(out, at, solid1, wet1, la, lb)
      Simd.enlarge565(out, at + left * 2, this.tone, la + left, lb + left, right - left)
    } else {
      this.dry(out, words, at, line, low, high)
      this.shore(out, at, wet0, wet1, la, lb)
    }
  }

  // Tiles the dial may show through.
  shore(out: Uint16Array, at: i32, from: i32, to: i32, la: i32, lb: i32) {
    if (from >= to) {
      return
    }

    const left: i32 = most(this.low, from * 24 - 2)
    const right: i32 = least(this.high, to * 24 - 2)

    if (left >= right) {
      return
    }

    const start: i32 = at + left * 2
    // All three rows step off the vector unit's boundary together.
    const slip: i32 = start & 7

    Simd.enlarge565(this.line, slip, this.tone, la + left, lb + left, right - left)
    Simd.enlarge(this.veil, slip, this.cover, la + left, lb + left, right - left)
    Simd.blend565(out, start, this.line, slip, this.veil, slip, (right - left) * 2)
  }

  // Shades a batch of block rows for the pixels from `line` on, which lie between
  // rows ja and jb, but none that only pixels at rest would need.
  advance(ja: i32, jb: i32, line: i32) {
    const from: i32 = this.block < ja - 1 ? ja : this.block + 1
    const end: i32 = line < this.rest0 ? this.rest0 : this.tall
    const to: i32 = most(jb, least(from + batch - 1, (((end >> 1) + 2) / 3) | 0))
    // Nothing is above the first row, and nothing below the last. Water in the
    // row below fades into this one.
    const first: i32 = most(from, most(0, this.frame[0] - 2))
    const last: i32 = least(to, this.down - 2)

    this.block = to
    for (let j: i32 = from; j <= to; j++) {
      this.spans[j & turn] = nothing
    }

    for (let j: i32 = first; j <= last; j++) {
      this.survey(j)
    }

    for (let j: i32 = first; j <= last; j++) {
      this.run(j)
    }

    for (let j: i32 = first; j <= last; j++) {
      this.blank(j)
    }
  }

  // Finds what the cells of row j have. Below 16 of 255 there is nothing to see,
  // at least 64 hide what lies behind. Calm water is at least 16 steps deep and
  // almost free of foam.
  look(j: i32) {
    const set: i32 = j & turn

    if (this.marked[set] === j) {
      return
    }

    this.marked[set] = j
    if (this.stirred[j] !== this.picture) {
      this.mix(j)
    }

    const { bytes, marks, seen } = this
    const N: i32 = this.across
    const row: i32 = j * N
    const at: i32 = set * 96
    const gases: i32 = this.layout.plane(0) + row
    const thick: i32 = this.layout.plane(6) + row
    const depths: i32 = this.layout.plane(9) + row

    for (let i: i32 = 0; i < N; i++) {
      const water: i32 = bytes[thick + i]
      const thin: i32 = ((319 - water) >> 7) & 2
      const shallow: i32 = ((271 - bytes[depths + i]) >> 6) & 4
      const foam: i32 = ((bytes[gases + i] + 248) >> 5) & 8

      marks[at + i] = ((water + 240) >> 8) | ((thin | shallow) & seen[row + i]) | foam
    }
  }

  // Mixes the rows that are about to be painted, all at once: in between the other
  // steps, the code for it would push theirs out of the processor's cache every
  // time. The rows that rest are left for when somebody asks for them after all.
  stir() {
    const rest: i32 = (((this.rest0 >> 1) + 2) / 3) | 0
    const wake: i32 = (((this.rest1 >> 1) + 2) / 3) | 0

    this.picture++
    // The hand-written painter mixes each row when it gets there.
    if (this.native) {
      return
    }

    for (let j: i32 = most(0, this.frame[0] - 2); j < this.down; j++) {
      // A row of blocks takes from its own cells and from those below.
      if (j <= rest + 1 || j >= wake) {
        this.mix(j)
      }
    }
  }

  // How bright the water is in the row of cells from `row` on.
  mix(j: i32) {
    const N: i32 = this.across
    const cells: i32 = this.cells
    const row: i32 = j * N

    this.stirred[j] = this.picture
    const { bytes, deep, mixed } = this
    const sun = this.face.shown.sun
    const middle: i32 = row * 3 + N
    const ripples: i32 = rippleMix * cells + row
    const glints: i32 = glintMix * cells + row
    const caustics: i32 = causticMix * cells + row
    const calms: i32 = calmMix * cells + row
    const froths: i32 = frothMix * cells + row
    const specks: i32 = speckMix * cells + row
    const lenses: i32 = this.layout.plane(5) + row
    const churned: i32 = this.layout.plane(8) + row
    const depths: i32 = this.layout.plane(9) + row

    for (let i: i32 = 0; i < N; i++) {
      const d: i32 = bytes[depths + i]
      const shone: i32 = sun[middle + i]
      const lit: i32 = shone + 159
      const shine: i32 = deep[d + 512] & 8191
      const skin: i32 = deep[d + 768] & 255
      const beam: i32 = deep[d + 256] & 1023
      // What the lens leans to gathers more light.
      const lean: i32 = Math.max(0, Math.min(241, ((bytes[lenses + i] * 887) >> 8) - 319))
      const ambient: i32 = (shine * lean + (deep[d] & 8191) * 128) >> 7

      mixed[ripples + i] = (skin + 1) >> 1
      mixed[glints + i] = Math.min(227, (shine * lit + skin * 4260 + 4096) >> 14)
      // And so does moving water.
      mixed[caustics + i] = Math.min(
        227,
        (shine * (bytes[churned + i] + 148) + skin * 8520 + 4096) >> 14,
      )
      mixed[calms + i] = Math.min(227, (ambient * lit + beam * shone + skin * 6628 + 8192) >> 15)
    }

    const gases: i32 = this.layout.plane(0) + row

    for (let i: i32 = 0; i < N; i++) {
      const d: i32 = bytes[depths + i]

      mixed[froths + i] = ((deep[d + 1024] & 1023) * bytes[gases + i] + 256) >> 10
      mixed[specks + i] = ((deep[d + 1280] & 255) + 1) >> 1
    }
  }

  // Sorts the tiles of a block row by the work they need: nothing, calm water,
  // foam and edges as well, or the numerals below it too.
  survey(j: i32) {
    const { marks, markWords } = this
    const first: i32 = this.lefts[j]
    const last: i32 = this.rights[j] - 1
    const letters: i32 = this.face.shown.tiles[j]
    const above: i32 = (j & turn) * 96
    const below: i32 = ((j + 1) & turn) * 96
    let foam0: i32 = 10
    let foam1: i32 = 0
    let ink0: i32 = 10
    let ink1: i32 = 0
    let wet0: i32 = 10
    let wet1: i32 = 0
    let solid0: i32 = 10
    let solid1: i32 = 0
    let run: i32 = first
    let calm: i32 = 1

    this.look(j)
    this.look(j + 1)
    for (let t: i32 = first; t <= last; t++) {
      const a: i32 = (above >> 2) + t * 2
      const b: i32 = (below >> 2) + t * 2
      const cells: i32 = markWords[a] | markWords[a + 1] | markWords[b] | markWords[b + 1]
      // The cell after the tile counts as well.
      const all: i32 = cells | marks[above + t * 8 + 8] | marks[below + t * 8 + 8]
      const wet: boolean = (all & 0x01010101) !== 0
      const solid: boolean = wet && (all & 0x02020202) === 0
      const letter: boolean = wet && ((letters >> t) & 1) !== 0

      if (wet) {
        wet0 = least(wet0, t)
        wet1 = t + 1
        if (letter || (all & 0x0e0e0e0e) !== 0) {
          foam0 = least(foam0, t)
          foam1 = t + 1
        }
      }

      if (letter) {
        ink0 = least(ink0, t)
        ink1 = t + 1
      }

      // The rim of the glass cuts through the outer two.
      calm = (solid && !letter) || t === first || t === last ? calm : 0
      if (!solid) {
        run = t + 1
      } else if (t + 1 - run > solid1 - solid0) {
        solid0 = run
        solid1 = t + 1
      }
    }

    this.calm[j] = calm
    this.spans[j & turn] = wet0 | (wet1 << 4) | (solid0 << 8) | (solid1 << 12)
    this.extras[j & turn] = foam0 | (foam1 << 4) | (ink0 << 8) | (ink1 << 12)
  }

  // Leaves foam-coloured, fully clear samples beside the water of block row j for
  // a neighbour to fade into: up to where the water of a row above or below ends,
  // and a tile further.
  blank(j: i32) {
    const found: i32 = this.spans[j & turn]
    const above: i32 = this.spans[(j - 1) & turn]
    const wet0: i32 = found & 15
    const wet1: i32 = (found >> 4) & 15
    let from: i32 = this.lefts[j]
    let to: i32 = this.rights[j]

    // The row after the last of the batch is not known yet.
    if (j !== this.block) {
      const below: i32 = this.spans[(j + 1) & turn]

      from = most(from, least(wet0, least(above & 15, below & 15)))
      to = least(to, most(wet1, most((above >> 4) & 15, (below >> 4) & 15)) + 1)
    }

    if (wet0 < wet1) {
      this.clear(j, from, wet0)
      this.clear(j, wet1, to)
    } else {
      this.clear(j, from, to)
    }
  }

  clear(j: i32, from: i32, to: i32) {
    const tone = this.tonePairs
    const cover = this.coverPairs

    for (let part: i32 = 0; part < 3; part++) {
      const row: i32 = ((j & turn) * 3 + part) * (lineWidth >> 1)

      for (let k: i32 = row + from * 12; k < row + to * 12; k++) {
        tone[k] = -0x60a960aa
        cover[k] = 0
      }
    }
  }

  // Shades the tiles of block row j that have water. What only foam or numerals
  // need is worked out just for the tiles from the first to the last with any.
  run(j: i32) {
    const found: i32 = this.spans[j & turn]
    const t0: i32 = found & 15
    const t1: i32 = (found >> 4) & 15

    if (t0 >= t1) {
      return
    }

    const seen: boolean = this.cloud(j, t0, t1)

    for (let t: i32 = t0; t < t1; t += stretch) {
      this.part(j, t, least(t1, t + stretch), seen)
    }
  }

  // Tiles t0 to t1 of a row. `seen` says whether anyone looks at their opacity.
  part(j: i32, t0: i32, t1: i32, seen: boolean) {
    const bytes = this.bytes
    const more: i32 = this.extras[j & turn]
    const foam0: i32 = most(t0, more & 15)
    const foam1: i32 = least(t1, (more >> 4) & 15)
    const ink0: i32 = most(t0, (more >> 8) & 15)
    const ink1: i32 = least(t1, more >> 12)
    const foamy: boolean = foam0 < foam1
    const tiles: i32 = t1 - t0
    const cell: i32 = t0 * 8
    const count: i32 = tiles * 72
    const corner: i32 = (j * 3 - 2) * 256 + t0 * 24 - 2
    const N: i32 = this.across
    const cells: i32 = this.cells
    const place: i32 = j * N + cell
    const mixed = this.mixed
    const weight: i32 = this.frame[1] >> 2
    const grains: i32 = grainAt + (j & 1) * 360

    for (let track: i32 = 0; track < 2; track++) {
      const drift: i32 = this.frame[2 + track]

      this.spreadBytes(bytes, this.layout.plane(track * 2 + 1) + place, s0, tiles)
      this.spreadBytes(bytes, this.layout.plane(track * 2 + 2) + place, s1, tiles)
      this.ride(
        (corner + ((drift >>> 16) & 0xff00) + ((drift >> 8) & 255)) & 65535,
        track === 0 ? s2 : s3,
        count,
      )
    }

    if (foamy) {
      this.spreadBytes(bytes, this.layout.plane(0) + place, s4, tiles)
    }

    this.spreadBytes(mixed, rippleMix * cells + place, s5, tiles)
    this.spreadBytes(mixed, glintMix * cells + place, s6, tiles)
    this.spreadBytes(mixed, causticMix * cells + place, s7, tiles)
    this.spreadBytes(mixed, calmMix * cells + place, s8, tiles)
    this.spreadLight(bytes, this.layout.plane(lightPlane) + j * N * 3 + cell, s9, tiles)
    this.waves(weight, 32 - weight, count)
    this.glow(foamy ? s4 : zeroAt, count)
    this.spreadBytes(this.face.vignette, place, s11, tiles)
    if (!foamy) {
      this.tint(0, grains, count)
      this.store(j, t0, t1)

      return
    }

    const from: i32 = (foam0 - t0) * 72
    const to: i32 = (foam1 - t0) * 72
    const on: i32 = (foam0 - t0) * 8
    const some: i32 = foam1 - foam0

    this.spreadBytes(bytes, this.layout.plane(6) + place + on, s5 + from, some)
    this.spreadBytes(bytes, this.layout.plane(9) + place + on, s6 + from, some)
    this.spreadBytes(mixed, frothMix * cells + place + on, s7 + from, some)
    this.spreadBytes(mixed, speckMix * cells + place + on, s8 + from, some)
    this.foam(from, to - from)
    if (ink0 < ink1) {
      const ink: i32 = (ink0 - t0) * 72
      const end: i32 = (ink1 - t0) * 72
      const under: i32 = place + (ink0 - t0) * 8

      this.spreadBytes(bytes, this.layout.plane(5) + under, s5 + ink, ink1 - ink0)
      this.spreadBytes(bytes, this.layout.plane(7) + under, s7 + ink, ink1 - ink0)
      this.spreadBytes(bytes, this.layout.plane(8) + under, s4 + ink, ink1 - ink0)
      this.seek(corner - sway * 257, ink, end - ink)
      this.ink(ink, end - ink)
      this.dim(from, to - from)
      this.coat(from, grains, zeroAt, ink - from)
      this.coat(ink, grains, s9, end - ink)
      this.coat(end, grains, zeroAt, to - end)
    } else {
      this.dim(from, to - from)
      this.coat(from, grains, zeroAt, to - from)
    }

    this.tint(0, grains, from)
    this.tint(to, grains, count - to)
    this.store(j, t0, t1)
    if (seen) {
      this.uncover(j, t0, foam0, least(foam1, this.clear0))
      this.uncover(j, t0, most(foam0, this.clear1), foam1)
    }
  }

  // Nine samples between each cell, the ones to its right and below it, and the
  // one across. They lie in the middle of what they stand for, a sixth, a half and
  // five sixths of the way. The results are 36 times as large.
  spreadBytes(bytes: Uint8Array, above: i32, out: i32, tiles: i32) {
    const lanes = this.lanes
    const N: i32 = this.across
    const count: i32 = tiles * 8

    for (let i: i32 = 0; i < count; i++) {
      const a: i32 = bytes[above + i]
      const b: i32 = bytes[above + 1 + i]
      const c: i32 = bytes[above + N + i]
      const d: i32 = bytes[above + N + 1 + i]
      const upper: i32 = a + b
      const lower: i32 = c + d
      const right: i32 = b - a
      const under: i32 = d - c
      const middle: i32 = (upper + lower) * 9
      const across: i32 = (right + under) * 6
      const down: i32 = (lower - upper) * 6
      const twist: i32 = (under - right) * 4
      const first: i32 = middle - across
      const last: i32 = middle + across
      const less: i32 = down - twist
      const more: i32 = down + twist
      const at: i32 = out + (i >> 3) * 72 + (i & 7)

      lanes[at] = first - less
      lanes[at + 8] = first
      lanes[at + 16] = first + less
      lanes[at + 24] = middle - down
      lanes[at + 32] = middle
      lanes[at + 40] = middle + down
      lanes[at + 48] = last - more
      lanes[at + 56] = last
      lanes[at + 64] = last + more
    }
  }

  // Light has its three samples from cell to cell already, and is only spread
  // downwards, which makes it six times as large.
  spreadLight(bytes: Uint8Array, above: i32, out: i32, tiles: i32) {
    const lanes = this.lanes
    const N: i32 = this.across
    const count: i32 = tiles * 8

    // Where each of the six rows starts: a row is as long as the display asks,
    // which the loop must not have to multiply by.
    const second: i32 = above + N
    const third: i32 = second + N
    const fourth: i32 = third + N
    const fifth: i32 = fourth + N
    const sixth: i32 = fifth + N

    for (let i: i32 = 0; i < count; i++) {
      const at: i32 = out + (i >> 3) * 72 + (i & 7)
      const a: i32 = bytes[above + i]
      const b: i32 = bytes[second + i]
      const c: i32 = bytes[third + i]
      const d: i32 = bytes[fourth + i]
      const e: i32 = bytes[fifth + i]
      const f: i32 = bytes[sixth + i]

      lanes[at] = a * 5 + d
      lanes[at + 8] = (a + d) * 3
      lanes[at + 16] = d * 5 + a
      lanes[at + 24] = b * 5 + e
      lanes[at + 32] = (b + e) * 3
      lanes[at + 40] = e * 5 + b
      lanes[at + 48] = c * 5 + f
      lanes[at + 56] = (c + f) * 3
      lanes[at + 64] = f * 5 + c
    }
  }

  // The ripple at every sample, carried along by one of the two tracks. Eight
  // bits of both are fractions of a texel.
  ride(place: i32, out: i32, count: i32) {
    const { lanes, noise } = this

    for (let i: i32 = 0; i < count; i++) {
      const across: i32 = (lanes[s0 + i] & 16383) >> 8
      const at: i32 = (lanes[s1 + i] & 16128) + across + (lanes[rampAt + i] & 1023)

      lanes[out + i] = noise[place + at]
    }
  }

  // The ripples: a and b less their middles, g as it is. Both noises have ripple a
  // in their upper five bits, less 16, then six for ripple g and five for b.
  waves(weight: i32, rest: i32, count: i32) {
    const lanes = this.lanes

    for (let i: i32 = 0; i < count; i++) {
      const p: i32 = lanes[s2 + i]
      const q: i32 = lanes[s3 + i]

      lanes[s1 + i] = ((p & 2016) * (weight & 63) + (q & 2016) * (rest & 63)) >> 5
      lanes[s2 + i] = (p >> 11) * (weight & 63) + (q >> 11) * (rest & 63)
      lanes[s3 + i] = (p & 31) * (weight & 63) + (q & 31) * (rest & 63) - 512
    }
  }

  // How bright the water is.
  glow(gases: i32, count: i32) {
    const lanes = this.lanes

    for (let i: i32 = 0; i < count; i++) {
      const a: i32 = lanes[s2 + i]
      const b: i32 = lanes[s3 + i]
      const g: i32 = lanes[s1 + i]
      // How clear the water is for the light that comes down through it.
      const clear: i32 = Math.max(
        0,
        Math.min(1664, (a * 67 + b * 112 + g * 23 + lanes[gases + i] * 6 + 153088) >> 7),
      )
      // Bright lines where the ripple crosses its middle.
      const off: i32 = Math.max(-8191, Math.min(8191, (a * 1024 - b * 461 + g * 46 - 47104) >> 8))
      const line: i32 = Math.max(0, Math.min(256, (1024 - Math.abs(off) * 7) >> 2))

      // No product of ripple a or b can pass 28 bits, as their 16 allow for.
      lanes[s10 + i] = Math.max(
        0,
        Math.min(
          1020,
          ((lanes[s5 + i] & 16383) * a +
            (lanes[s6 + i] & 16383) * b +
            lanes[s7 + i] * line +
            lanes[s9 + i] * clear +
            lanes[s8 + i] * 712) >>
            12,
        ),
      )
    }
  }

  // Colour of deep, calm water: dark blue to turquoise, with some red in the
  // brightest light, all of it dimmed by the glass. The panel has only 32 reds
  // and blues and 64 greens. The thresholds spread what is rounded off.
  tint(from: i32, grains: i32, count: i32) {
    const lanes = this.lanes

    for (let i: i32 = 0; i < count; i++) {
      const light: i32 = lanes[s10 + from + i] & 1023
      const dim: i32 = lanes[s11 + from + i] & 8191
      const grain: i32 = lanes[grains + from + i] & 255
      const hot: i32 = Math.max(0, Math.min(1024, light * 3 - 1782))
      const red: i32 = (light * 82 + hot * 230 + 12032) >> 8
      const green: i32 = ((light * 199) >> 6) + 333
      const blue: i32 = ((light * 148) >> 6) + 281

      lanes[s0 + from + i] =
        (((red * dim + grain * 4096) >> 9) & 30720) |
        (((green * dim + grain * 2048) >> 14) & 2016) |
        ((blue * dim + grain * 4096) >> 20)
    }
  }

  // How much foam lies over each sample, and how opaque the water is there.
  foam(from: i32, count: i32) {
    const lanes = this.lanes

    for (let i: i32 = 0; i < count; i++) {
      const thick: i32 = lanes[s5 + from + i] & 16383
      const g: i32 = lanes[s1 + from + i] & 2047
      const deep: i32 = lanes[s6 + from + i] & 16383

      // Density rises over a cell or two, so with cells as large as these both
      // ramps are steeper than the look asks for in finer ones.
      lanes[s13 + from + i] = Math.max(0, Math.min(32, ((thick * 85 + g * 15) >> 10) - 114))
      const edge: i32 = Math.max(0, Math.min(256, 566 - ((thick * 55) >> 8)))
      const rim: i32 = Math.max(0, (6681600 - deep * 15008) >> 8)
      const thin: i32 = Math.max(0, (1465344 - deep * 3728) >> 8)

      lanes[s12 + from + i] = (edge * rim + (g - 512) * thin) >> 10
    }

    for (let i: i32 = 0; i < count; i++) {
      const g: i32 = lanes[s1 + from + i] & 2047
      const lace: i32 = ((g * 115 + lanes[s2 + from + i] * 154) >> 8) - 60
      const spark: i32 = Math.max(0, g - 1454)

      lanes[s12 + from + i] = Math.max(
        0,
        Math.min(
          256,
          (lace * lanes[s7 + from + i] +
            spark * lanes[s8 + from + i] +
            lanes[s12 + from + i] * 512) >>
            14,
        ),
      )
    }
  }

  // Finds the numerals through the moving water.
  seek(place: i32, from: i32, count: i32) {
    const lanes = this.lanes
    const glyph = this.face.shown.glyph

    for (let i: i32 = 0; i < count; i++) {
      const a: i32 = lanes[s2 + from + i]
      const b: i32 = lanes[s3 + from + i]
      const swell: i32 = (lanes[s4 + from + i] & 16383) + 9216
      const x: i32 = Math.max(-4095, Math.min(4095, (a * 1768 + b * 884) >> 9))
      const y: i32 = Math.max(
        -4095,
        Math.min(4095, (b * 1679 - a * 884 + lanes[s1 + from + i] * 220) >> 9),
      )
      const along: i32 = Math.max(
        -sway,
        Math.min(sway, ((x * swell + lanes[s5 + from + i] * 7296) >> 21) - 16),
      )
      const lower: i32 = Math.max(
        -sway,
        Math.min(sway, ((y * swell + lanes[s7 + from + i] * 7296) >> 21) - 16),
      )
      const at: i32 = (lower + sway) * 256 + along + sway + (lanes[rampAt + from + i] & 1023)

      lanes[s9 + from + i] = glyph[place + at]
    }
  }

  // How much of them is left: foam and churned water scatter them, and depth
  // takes them away. Light on top of a letter must not wash it out.
  ink(from: i32, count: i32) {
    const lanes = this.lanes

    for (let i: i32 = 0; i < count; i++) {
      const deep: i32 = lanes[s6 + from + i] & 16383
      const loose: i32 = Math.min(8172, ((lanes[s4 + from + i] & 16383) * 159 + deep * 2279) >> 8)
      const torn: i32 = Math.max(
        -1024,
        Math.min(
          1024,
          (lanes[s3 + from + i] * 230 -
            lanes[s2 + from + i] * 333 -
            lanes[s1 + from + i] * 112 +
            30208) >>
            9,
        ),
      )
      const left: i32 = Math.max(0, Math.min(256, ((loose * torn) >> 13) + 256))
      const dark: i32 = Math.max(2844, (2092032 - deep * 619) >> 8)
      const letter: i32 = lanes[s9 + from + i] & 255

      lanes[s9 + from + i] = (((letter * dark) >> 8) * left) >> 8
    }

    for (let i: i32 = 0; i < count; i++) {
      const open: i32 = Math.max(0, 246 - (((lanes[s12 + from + i] & 511) * 77) >> 8))
      const seen: i32 = Math.min(256, ((lanes[s9 + from + i] & 16383) * open) >> 13)
      const light: i32 = lanes[s10 + from + i] & 1023

      lanes[s9 + from + i] = seen
      lanes[s10 + from + i] = Math.min(light, 1020 - seen * 2)
    }
  }

  // The same colour as `tint` gives, not yet as few bits.
  dim(from: i32, count: i32) {
    const lanes = this.lanes

    for (let i: i32 = 0; i < count; i++) {
      const light: i32 = lanes[s10 + from + i] & 1023
      const dim: i32 = lanes[s11 + from + i] & 8191
      const hot: i32 = Math.max(0, Math.min(1024, light * 3 - 1782))

      lanes[s0 + from + i] = (((light * 82 + hot * 230 + 12032) >> 8) * dim) >> 15
      lanes[s4 + from + i] = ((((light * 199) >> 6) + 333) * dim) >> 14
      lanes[s5 + from + i] = ((((light * 148) >> 6) + 281) * dim) >> 15
    }
  }

  // Lays foam and numerals over it.
  coat(from: i32, grains: i32, inks: i32, count: i32) {
    const lanes = this.lanes

    for (let i: i32 = 0; i < count; i++) {
      const dim: i32 = lanes[s11 + from + i] & 8191
      const foam: i32 = Math.min(256, lanes[s12 + from + i] & 511)
      const open: i32 = 256 - foam
      const white: i32 = (dim * foam) >> 8
      const dark: i32 = (((dim * open) >> 8) * (lanes[inks + from + i] & 511)) >> 8
      const grain: i32 = lanes[grains + from + i] & 255
      const red: i32 = Math.min(
        31,
        ((lanes[s0 + from + i] & 2047) * open + white * 28 + dark * 17 + grain * 32) >> 13,
      )
      const green: i32 = Math.min(
        63,
        ((lanes[s4 + from + i] & 2047) * open + white * 63 + dark * 25 + grain * 32) >> 13,
      )
      const blue: i32 = Math.min(
        31,
        ((lanes[s5 + from + i] & 2047) * open + white * 30 + dark * 11 + grain * 32) >> 13,
      )

      // Red without its highest bit first, so that it fits a signed lane.
      lanes[s0 + from + i] = ((red * 2048 - 32768) ^ -32768) | (green * 32) | blue
    }
  }

  // Makes a row opaque, but for the tiles that nothing shows through in this row
  // or in one beside it: no row of pixels looks at their opacity.
  cloud(j: i32, t0: i32, t1: i32): boolean {
    // The row after the last of the batch is not known yet.
    const found: i32 = this.spans[j & turn]
    const above: i32 = this.spans[(j - 1) & turn]
    const below: i32 = j === this.block ? nothing : this.spans[(j + 1) & turn]
    const solid0: i32 = most((found >> 8) & 15, most((above >> 8) & 15, (below >> 8) & 15))
    const solid1: i32 = least(found >> 12, least(above >> 12, below >> 12))
    const some: boolean = solid0 < solid1
    const end: i32 = some ? solid0 : t1
    const start: i32 = some ? solid1 : t1

    this.clear0 = end
    this.clear1 = start
    // The last pixel before a tile fades into its first sample.
    this.cloak(j, t0 * 24, t0 < end && end < t1 ? end * 24 + 8 : end * 24)
    this.cloak(j, start * 24, t1 * 24)

    return t0 < end || start < t1
  }

  cloak(j: i32, from: i32, to: i32) {
    const covers = this.covers
    const row: i32 = (j & turn) * blockSize + from
    const count: i32 = to - from

    for (let at: i32 = row; at < row + blockSize; at += lineWidth) {
      for (let i: i32 = 0; i < count; i++) {
        covers[at + i] = 32
      }
    }
  }

  // Puts the opacity of the foamy tiles from t to `end` back into rows. The lanes
  // start at tile t0.
  uncover(j: i32, t0: i32, t: i32, end: i32) {
    if (t < end) {
      const veils: i32 = s13 + (t - t0) * 72
      const at: i32 = (j & turn) * blockSize + t * 24

      Simd.interleave(this.cover, at, lineWidth, this.lanes, veils, 8, 72, 24, 3, end - t, 3)
    }
  }

  // Puts samples back into rows.
  store(j: i32, t0: i32, t1: i32) {
    const start: i32 = (j & turn) * blockSize
    const tone = this.tone

    Simd.interleave(tone, start + t0 * 24, lineWidth, this.lanes, s0, 8, 72, 24, 3, t1 - t0, 3)
    // The last cell of all had none to blend into: that is past the glass.
    if (t1 * 8 === this.across) {
      for (let last: i32 = start + t1 * 24 - 3; last < start + blockSize; last += lineWidth) {
        tone[last + 1] = tone[last]
        tone[last + 2] = tone[last]
      }
    }
  }

  // The minute marks lie over the water.
  mark(out: Uint16Array, base: i32, y: i32, rows: i32, face: Face) {
    const marks = face.marks
    const first: i32 = y * this.stride - base
    const end: i32 = face.markRow[y + rows]

    for (let n: i32 = face.markRow[y]; n < end; n++) {
      const word: i32 = marks[n]
      const at: i32 = (word >> 7) - first
      const alpha: i32 = word & 63
      const below: i32 = out[at]
      const ink: i32 = (word & 64) === 0 ? 0x0780e01b : 0x06c0e817
      const mixed: i32 =
        ((((below | (below << 16)) & mask) * (32 - alpha) + ink * alpha) >>> 5) & mask

      out[at] = mixed | (mixed >>> 16)
    }
  }

  // The seconds between their two rules, and the dot that circles the dial.
  seconds(out: Uint16Array, base: i32, y: i32, rows: i32, face: Face) {
    const { second, secondLeft, secondTop } = face
    const stride: i32 = this.stride
    const from: i32 = most(y, secondTop)
    const to: i32 = least(y + rows, secondTop + secondRows)

    for (let line: i32 = from; line < to; line++) {
      const ink: i32 = (line - secondTop) * secondColumns
      const at: i32 = base + (line - y) * stride + secondLeft

      // Most of the box is empty.
      for (let x: i32 = 0; x < secondColumns; x++) {
        const cover: i32 = second[ink + x]

        if (cover > 0) {
          blend(out, at + x, x < 32 || x > 78 ? 0xe5ae : 0xff9a, cover)
        }
      }
    }

    this.disc(out, base, y, rows, this.dotX, this.dotY, 994, 32, 0xfd6a)
  }

  // A soft disc: centre in 1/16 pixel, radius in 1/256 pixel, opacity of 32.
  // `base` is where in `out` the picture's row `y` would start.
  disc(
    out: Uint16Array,
    base: i32,
    y: i32,
    rows: i32,
    cx: i32,
    cy: i32,
    radius: i32,
    alpha: i32,
    color: i32,
  ) {
    const reach: i32 = (radius >> 4) + 8
    const y0: i32 = most(y, (cy - reach) >> 4)
    const y1: i32 = least(y + rows - 1, (cy + reach) >> 4)

    // Most discs lie outside the strip.
    if (y0 > y1) {
      return
    }

    const low: i32 = this.low
    const high: i32 = this.high
    const stride: i32 = this.stride
    const x0: i32 = most(low * 2, (cx - reach) >> 4)
    const x1: i32 = least(high * 2 - 1, (cx + reach) >> 4)
    // Straightens distance around the radius, where the edge is.
    const bend: i32 = (524288 / radius) | 0

    for (let py: i32 = y0; py <= y1; py++) {
      const dy: i32 = (py << 4) + 8 - cy

      for (let px: i32 = x0; px <= x1; px++) {
        const dx: i32 = (px << 4) + 8 - cx
        const inside: i32 = 128 + (radius >> 1) - (((dx * dx + dy * dy) * bend) >> 12)

        if (inside > 0) {
          blend(
            out,
            base + (py - y) * stride + px,
            color,
            inside >= 256 ? alpha : (alpha * inside) >> 8,
          )
        }
      }
    }
  }

  // Airborne drops and rising bubbles, as small soft discs.
  sprinkle(out: Uint16Array, base: i32, y: i32, rows: i32, face: Face) {
    const frame = this.frame
    const { dropsAt, pearlsAt } = this.layout
    const { twiceX, twiceY } = face.bezel
    const drops: i32 = frame[7]
    const low: i32 = Math.max(0, y - 14) >> 3
    const high: i32 = Math.min(63, (y + rows + 3) >> 3)
    // Middles further out than this reach no row of the strip.
    const above: i32 = y * 16 - 36
    const below: i32 = (y + rows) * 16 + 36

    for (let bucket: i32 = low; bucket <= high; bucket++) {
      for (let n: i32 = this.first[bucket]; n >= 0; n = this.next[n]) {
        const word: i32 = n < drops ? frame[dropsAt + n] : frame[pearlsAt + n - drops]
        const cy: i32 = (word >> 18) & 8191

        if (cy < above || cy > below) {
          continue
        }

        if (n < drops) {
          const cx: i32 = (word >> 4) & 16383
          const dx: i32 = (cx >> 3) - twiceX
          const dy: i32 = (cy >> 3) - twiceY
          const glass: i32 = face.glass[((dx * dx + dy * dy) >> 7) & 2047] >> 3
          const lit: i32 = ((0x07e0e81f * glass) >>> 5) & mask

          // Radii from 0.43 to 1.48 pixels.
          this.disc(out, base, y, rows, cx, cy, 109 + (word & 15) * 22, 28, lit | (lit >>> 16))
        } else {
          this.disc(out, base, y, rows, (word >> 5) & 8191, cy, 190, word & 31, 0xcfdd)
        }
      }
    }
  }
}

function copy(to: Int32Array, at: i32, from: Int32Array, start: i32, count: i32) {
  for (let i: i32 = 0; i < count; i++) {
    to[at + i] = from[start + i]
  }
}

// The processor compares integers; Math.min and Math.max work in double.
function least(a: i32, b: i32): i32 {
  return a < b ? a : b
}

function most(a: i32, b: i32): i32 {
  return a > b ? a : b
}

export function blend(out: Uint16Array, at: i32, color: i32, alpha: i32) {
  if (alpha <= 0) {
    return
  }

  if (alpha >= 32) {
    out[at] = color

    return
  }

  const below: i32 = out[at]
  const mixed: i32 =
    ((((below | (below << 16)) & mask) * (32 - alpha) +
      ((color | (color << 16)) & mask) * alpha) >>>
      5) &
    mask

  out[at] = mixed | (mixed >>> 16)
}
