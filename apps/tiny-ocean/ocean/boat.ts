import { Outline } from './shape'

// What the brush does, by hand in native/ocean_boat.S. Each returns 0 if it
// can not.
declare function oceanWipe(brush: Brush, picture: Picture): i32
declare function oceanOutline(brush: Brush, shape: Outline, a: f32, b: f32, e: f32, f: f32): i32
declare function oceanFill(brush: Brush, picture: Picture, ink: i32): i32

// The boat, drawn afresh each frame because it never stops rolling: smooth
// outlines are filled into a small picture that the water then covers. The
// worker draws it, into the memory of the frame that it belongs to.
// It takes 83 by 83, however far it rolls.
export const boatWidth: i32 = 84
export const boatHeight: i32 = 84
const scale: f32 = 466 / 600

// Spread RGB565: green, red and blue with five spare bits each for weights.
export function spread(r: i32, g: i32, b: i32) {
  return ((g >> 2) << 21) | ((r >> 3) << 11) | (b >> 3)
}

const mask: i32 = 0x07e0f81f
// All of these arrays are a power of two long, so that a masked index needs no
// other check.
const pixels: i32 = 8192
const inside: i32 = 8191
const rows: i32 = 127
// An edge may touch the two cells past the last pixel of its row.
const stride: i32 = boatWidth + 2
// Where the picture ends, as the brush counts.
const mostX: i32 = boatWidth << 24
const mostY: i32 = boatHeight * 256

// Colour, opacity, both ends of each row, and the place.
export const boatWords: i32 = pixels / 2 + pixels / 2 + 128 + 128 + 2

// The boat's picture in a frame, for whoever has the frame.
export class Picture {
  // RGB565, and its opacity of 32.
  color: Uint16Array
  cover: Uint16Array
  // Where each row of it starts and ends.
  lefts: Int32Array
  rights: Int32Array
  place: Int32Array
  left: i32 = 0
  top: i32 = 0

  constructor(frame: Int32Array, at: i32) {
    const start = frame.byteOffset + at * 4

    this.color = new Uint16Array(frame.buffer, start, pixels)
    this.cover = new Uint16Array(frame.buffer, start + pixels * 2, pixels)
    this.lefts = new Int32Array(frame.buffer, start + pixels * 4, 128)
    this.rights = new Int32Array(frame.buffer, start + pixels * 4 + 512, 128)
    this.place = new Int32Array(frame.buffer, start + pixels * 4 + 1024, 2)
    this.left = this.place[0]
    this.top = this.place[1]
  }

  move(left: i32, top: i32) {
    this.left = left
    this.top = top
    this.place[0] = left
    this.place[1] = top
  }
}

// Fills outlines with exact coverage, in 1/65536 of a pixel. Where an edge
// crosses a row, each cell takes how much more of it the shape covers than of
// the one before it. The running sum along the row is then what it covers.
class Brush {
  // Lent for as long as a picture takes, and all zero between two shapes.
  cells: Int32Array = new Int32Array(0)
  // The rows touched by a shape, and the cells touched in each.
  y0: i32 = boatHeight
  y1: i32 = 0
  lefts = new Int32Array(128)
  rights = new Int32Array(128)
  // Whether the hand-written passes do it.
  native = false
  // 1024 over an opacity, rounded up: ink on nothing is all ink.
  shares = new Int32Array(64)

  constructor() {
    this.lefts.fill(stride)
    for (let n: i32 = 1; n < 64; n++) {
      this.shares[n] = Math.ceil(1024 / n)
    }
  }

  clear() {
    this.cells.fill(0, 0, stride * boatHeight)
  }

  // Adds an outline through the matrix (a -b e / b a f).
  add(shape: Outline, a: f32, b: f32, e: f32, f: f32) {
    if (this.native && oceanOutline(this, shape, a, b, e, f) !== 0) {
      return
    }

    const { ends, points } = shape
    // Columns in 1/2^24: by 2^9 here, and by the 2^15 that are left when
    // rounding.
    const across: f32 = a * 512
    const along: f32 = b * 512
    const from: f32 = e * 512
    let start: i32 = 0

    for (let k: i32 = 0; k < ends.length; k++) {
      const end: i32 = ends[k]
      let fromX: i32 = 0
      let fromY: i32 = 0

      // The last point comes before the first one.
      for (let i: i32 = start - 1; i < end; i++) {
        const n: i32 = i < start ? end - 1 : i
        const px: f32 = points[n * 2]
        const py: f32 = points[n * 2 + 1]
        // No further than the picture goes.
        const toX: i32 = Math.max(
          0,
          Math.min(mostX, ((across * px - along * py + from) * 32768) | 0),
        )
        const toY: i32 = Math.max(0, Math.min(mostY, ((b * px + a * py + f) * 256) | 0))

        if (i >= start) {
          this.line(fromX, fromY, toX, toY)
        }

        fromX = toX
        fromY = toY
      }

      start = end
    }
  }

  // Columns in 1/2^24, rows in 1/256, and whole numbers all the way: the chip
  // has no division for the others.
  line(ax: i32, ay: i32, bx: i32, by: i32) {
    if (ay === by) {
      return
    }

    // Always downwards.
    const turn: i32 = ay < by ? 1 : -1
    const low: i32 = ay < by ? by : ay
    const wide: i32 = ay < by ? bx - ax : ax - bx
    let y: i32 = ay < by ? ay : by
    let here: i32 = ay < by ? ax : bx
    const tall: i32 = low - y
    const columns: i32 = ((wide < 0 ? -wide : wide) >> 16) & 65535
    // How much of a row, in 1/65536, it goes down in a column, and how far
    // sideways in 1/256 of a row.
    const steep: i32 = Math.min(((tall << 16) / Math.max(1, columns)) | 0, 1 << 30)
    const pace: i32 = (wide / tall) | 0
    let row: i32 = y >> 8

    if (row < this.y0) {
      this.y0 = row
    }

    while (y < low) {
      const part: i32 = Math.min(256 - (y & 255), low - y)
      const there: i32 = here + pace * part
      const l: i32 = here < there ? here : there
      const r: i32 = here < there ? there : here
      const first: i32 = l >> 24
      const last: i32 = r >> 24
      const at: i32 = (row * stride + first) & inside
      const whole: i32 = part << 8

      const least: i32 = this.lefts[row & rows]
      const most: i32 = this.rights[row & rows]

      if (first < least) {
        this.lefts[row & rows] = first
      }

      if (last + 2 > most) {
        this.rights[row & rows] = last + 2
      }

      if (first === last) {
        const past: i32 = (part * (((l >> 8) & 65535) + ((r >> 8) & 65535))) >> 9
        const here0: i32 = this.cells[at]
        const here1: i32 = this.cells[(at + 1) & inside]

        this.cells[at] = here0 + (whole - past) * turn
        this.cells[(at + 1) & inside] = here1 + past * turn
      } else {
        this.cross(at, last - first, whole, l & 16777215, (r >> 9) & 32767, steep, turn)
      }

      here = there
      y += part
      row++
    }

    if (row > this.y1) {
      this.y1 = row
    }
  }

  // An edge that crosses `more` columns in a row covers of each the average of
  // how far down it is on either side. It enters `from` into its first cell,
  // in 1/2^24, and ends `to` into its last one, in 1/32768.
  cross(at: i32, more: i32, whole: i32, from: i32, to: i32, steep: i32, turn: i32) {
    const cells = this.cells
    const open: i32 = 16777216 - from
    // steep * open / 2^25, in pieces that fit.
    const high: i32 = steep >> 15
    const low: i32 = steep & 32767
    const far: i32 = open >> 12
    const near: i32 = open & 4095
    const down: i32 =
      (high * far * 4 + ((high * near * 8 + low * far + ((low * near) >> 12)) >> 13)) << 1
    let climbed: i32 = down < whole ? down : whole
    let before: i32 = ((open >> 9) * (climbed >> 1)) >> 15

    cells[at] += before * turn
    for (let i: i32 = 1; i < more; i++) {
      const now: i32 = climbed + (steep >> 1)

      cells[(at + i) & inside] += (now - before) * turn
      before = now
      climbed += steep
    }

    const left: i32 = climbed < whole ? (whole - climbed) >> 1 : 0
    const bare: i32 = (to * left) >> 15
    const end: i32 = (at + more) & inside

    cells[end] += (whole - bare - before) * turn
    cells[end + 1] += bare * turn
  }

  // Paints what has been added, over what is there.
  fill(picture: Picture, ink: i32) {
    if (this.native && oceanFill(this, picture, ink) !== 0) {
      return
    }

    const { cells, rights, lefts, shares } = this
    const { color, cover } = picture
    const seenLefts = picture.lefts
    const seenRights = picture.rights
    const last: i32 = this.y1
    const whole: i32 = (ink | (ink >>> 16)) & 0xffff

    for (let y: i32 = this.y0; y < last; y++) {
      const from: i32 = lefts[y & rows]
      const past: i32 = rights[y & rows]
      const to: i32 = past < boatWidth ? past : boatWidth
      const first: i32 = y * stride
      const start: i32 = y * boatWidth
      let sum: i32 = 0
      let alpha: i32 = 0

      for (let i: i32 = from; i < to; i++) {
        const cell: i32 = (first + i) & inside
        const at: i32 = (start + i) & inside
        const change: i32 = cells[cell]

        if (change !== 0) {
          cells[cell] = 0
          sum += change
          const depth: i32 = ((sum < 0 ? -sum : sum) + 1024) >> 11

          alpha = depth > 32 ? 32 : depth
        }

        if (alpha === 32) {
          color[at] = whole
          cover[at] = 32
        } else if (alpha > 0) {
          const under: i32 = (cover[at] * (32 - alpha)) >> 5
          const both: i32 = under + alpha
          // How much of what the two cover is this ink's.
          const part: i32 = (alpha * shares[both & 63]) >> 5
          const below: i32 = color[at]
          const mixed: i32 =
            ((((below | (below << 16)) & mask) * (32 - part) + ink * part) >>> 5) & mask

          color[at] = mixed | (mixed >>> 16)
          cover[at] = both
        }
      }

      cells[(first + boatWidth) & inside] = 0
      cells[(first + boatWidth + 1) & inside] = 0
      if (from < seenLefts[y & rows]) {
        seenLefts[y & rows] = from
      }

      if (to > seenRights[y & rows]) {
        seenRights[y & rows] = to
      }

      lefts[y & rows] = stride
      rights[y & rows] = 0
    }

    this.y0 = boatHeight
    this.y1 = 0
  }
}

export class Boat {
  picture: Picture
  brush = new Brush()
  hull = new Outline('M-39 -11Q-12 -7 41 -15L29 1Q25 6 13 7L-26 6', 3)
  sail = new Outline('M-3 -73Q-12 -50 -35 -21Q-22 -23 -3 -20', 3)
  jib = new Outline('M3 -65Q24 -47 33 -23L3 -20', 3)
  hem = new Outline('M-28 -31L-3 -30L-3 -20Q-22 -23 -35 -21', 3)
  luff = new Outline('M3 -65Q15 -45 22 -22L33 -23Q24 -47 3 -65', 3)
  band = new Outline('M-34 -6L35 -10L26 1L-29 1', 1)
  rail = new Outline('M-38 -12.5Q-12 -8.5 40 -16.5L40 -13.5Q-12 -5.5 -38 -9.5', 3)
  mast = new Outline('M-1.5 -83L1.5 -83L1.5 -9L-1.5 -9', 1)
  port = new Outline('M1.8 0L0.9 1.6L-0.9 1.6L-1.8 0L-0.9 -1.6L0.9 -1.6', 1)
  flag = new Outline('M0 -82L-18 -79L0 -74', 1)
  flagEdge = new Outline('M0 -82L-18 -79L0 -74', 1)
  hullEdge = new Outline('', 1)
  sailEdge = new Outline('', 1)
  jibEdge = new Outline('', 1)
  a: f32 = 1
  b: f32 = 0
  e: f32 = 0
  f: f32 = 0

  // It is drawn with the help of `cells`, whatever is in them.
  constructor(picture: Picture, cells: Int32Array) {
    this.picture = picture
    this.brush.cells = cells
    this.hullEdge = this.hull.grown(1.5)
    this.sailEdge = this.sail.grown(1.5)
    this.jibEdge = this.jib.grown(1.5)
  }

  // Position on the 600-unit dial, roll in radians, time in seconds.
  draw(picture: Picture, x: f32, y: f32, roll: f32, time: f32) {
    const cos: f32 = Math.cos(roll)
    const sin: f32 = Math.sin(roll)
    const px: f32 = x * scale
    const py: f32 = y * scale

    this.picture = picture
    // The mast leans over, so centre the picture on its middle.
    picture.move((px + sin * 29 - boatWidth / 2) | 0, (py - cos * 29 - boatHeight / 2) | 0)
    this.a = cos * scale
    this.b = sin * scale
    this.e = px - picture.left
    this.f = py - picture.top
    if (!this.brush.native || oceanWipe(this.brush, picture) === 0) {
      this.wipe()
      this.brush.clear()
    }

    const flutter: f32 = Math.sin(time * 12)

    this.flag.points[3] = -79 + flutter * 2
    const dark = spread(34, 29, 23)

    this.paint(this.mast, dark)
    this.flagEdge.grow(this.flag, 1.5)
    this.paint(this.flagEdge, dark)
    this.paint(this.flag, spread(255, 103, 64))
    this.paint(this.sailEdge, dark)
    this.paint(this.sail, spread(255, 173, 69))
    this.paint(this.hem, spread(239, 98, 45))
    this.paint(this.jibEdge, dark)
    this.paint(this.jib, spread(255, 240, 200))
    this.paint(this.luff, spread(231, 198, 139))
    this.paint(this.hullEdge, dark)
    this.paint(this.hull, spread(72, 37, 26))
    this.paint(this.band, spread(197, 73, 39))
    this.paint(this.rail, spread(255, 220, 140))
    for (let i: i32 = 0; i < 3; i++) {
      this.place(this.port, -20 + i * 11, -5 - i * 0.45)
    }

    this.brush.fill(picture, spread(255, 240, 200))
  }

  // Clears what the last picture in this memory covered.
  wipe() {
    const { cover, rights, lefts } = this.picture

    for (let y: i32 = 0; y < boatHeight; y++) {
      const row: i32 = y * boatWidth
      const end: i32 = row + rights[y & rows]

      for (let at: i32 = row + lefts[y & rows]; at < end; at++) {
        cover[at & inside] = 0
      }

      lefts[y & rows] = boatWidth
      rights[y & rows] = 0
    }
  }

  paint(shape: Outline, ink: i32) {
    this.place(shape, 0, 0)
    this.brush.fill(this.picture, ink)
  }

  place(shape: Outline, x: f32, y: f32) {
    const a: f32 = this.a
    const b: f32 = this.b

    this.brush.add(shape, a, b, this.e + a * x - b * y, this.f + b * x + a * y)
  }
}
