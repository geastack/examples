import { size } from './face'

// The same by hand, native/ocean_lens.S. Returns how many rows it did.
declare function oceanLens(
  lens: Lens,
  picture: Int32Array,
  older: Int32Array,
  out: Uint16Array,
  y: i32,
  rows: i32,
): i32

// The scene is drawn 466 pixels wide, which its water, its light and its
// numerals are all built around. For a round display of another width the
// worker paints the whole picture (scene.worker.ts), and every pixel of the
// display then takes the four around its place in there.

// Such a picture goes round between the two with these words before its pixels:
// those of a frame, which row pairs changed, the minute and its milliseconds to
// draw, and which of the pictures it is.
export const pixelsAt: i32 = 64
export const pictureWords: i32 = pixelsAt + ((size * size) >> 1)
export const changedAt: i32 = 32
export const minuteAt: i32 = 40
export const momentAt: i32 = 41
export const nameAt: i32 = 42
export const pictures: i32 = 4

// Red and blue below, green above, with room between them.
const mask: i32 = 0x07e0f81f

export class Lens {
  width: i32
  // One row between two of the picture, its channels apart from each other.
  line = new Int32Array(size)
  // For every row or column of the display: the one of the picture before it,
  // and how much of 32 the next one gets.
  before: Int32Array
  share: Int32Array
  // The first column of each row that the round glass shows.
  near: Int32Array
  // Rows to send, as in Shade.
  changed = new Int32Array(8)
  native = false

  constructor(width: i32) {
    this.width = width
    this.before = new Int32Array(width)
    this.share = new Int32Array(width)
    this.near = new Int32Array(width)
    const middle = width / 2

    for (let n: i32 = 0; n < width; n++) {
      const place = Math.max(0, Math.min(size - 1.01, ((n + 0.5) * size) / width - 0.5))
      const off = n + 0.5 - middle

      this.before[n] = Math.floor(place)
      this.share[n] = Math.round((place - Math.floor(place)) * 32)
      this.near[n] = Math.max(0, Math.floor(middle - Math.sqrt(middle * middle - off * off)) - 1)
    }
  }

  // Widens each pair of rows by those that a changed one shines into.
  follow(picture: Int32Array) {
    for (let n: i32 = 0; n < 8; n += 2) {
      const from: i32 = picture[changedAt + n]
      const to: i32 = picture[changedAt + n + 1]

      this.changed[n] = from < to ? Math.max(0, Math.floor((from * this.width) / size) - 1) : 0
      this.changed[n + 1] =
        from < to ? Math.min(this.width, Math.ceil((to * this.width) / size) + 1) : 0
    }
  }

  // Rows [y, y + rows) of the display. Water that rested in this picture is in the
  // one before it, `older`. Only core 1 of the ESP32-S31 has a vector
  // unit, and a task that uses it stays there. So this is made of loops that the
  // compiler has no vectors for, and runs beside the worker, not in its way.
  paint(picture: Int32Array, older: Int32Array, out: Uint16Array, y: i32, rows: i32) {
    if (this.native && oceanLens(this, picture, older, out, y, rows) === rows) {
      return
    }

    const pixels = new Uint16Array(picture.buffer, pixelsAt * 4)
    const rested = new Uint16Array(older.buffer, pixelsAt * 4)
    const rest0: i32 = picture[changedAt + 1]
    const rest1: i32 = picture[changedAt + 2]

    for (let row: i32 = 0; row < rows; row++) {
      const above: i32 = this.before[y + row]
      const resting: boolean = above >= rest0 && above < rest1

      this.blend(resting ? rested : pixels, out, row * this.width, y + row)
    }
  }

  blend(pixels: Uint16Array, out: Uint16Array, to: i32, row: i32) {
    const { before, line, share, width } = this
    const at: i32 = before[row] * size
    const near: i32 = this.near[row]
    const far: i32 = width - near
    const low: i32 = share[row]
    const high: i32 = 32 - low
    const right: i32 = before[far - 1] + 2

    for (let x: i32 = before[near]; x < right; x++) {
      const a: i32 = pixels[at + x]
      const b: i32 = pixels[at + size + x]

      line[x] =
        ((Math.imul((a | (a << 16)) & mask, high) + Math.imul((b | (b << 16)) & mask, low)) >>> 5) &
        mask
    }

    out.fill(0, to, to + near)
    out.fill(0, to + far, to + width)

    for (let x: i32 = near; x < far; x++) {
      const column: i32 = before[x]
      const part: i32 = share[x]
      const mixed: i32 =
        ((Math.imul(line[column], 32 - part) + Math.imul(line[column + 1], part)) >>> 5) & mask

      out[to + x] = mixed | (mixed >>> 16)
    }
  }
}
