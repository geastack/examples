import type { Bezel } from './bezel'
import type { Face } from './face'
import type { Shade } from './shade'

// A display that is not the picture's own size shows the part of the picture
// that lies behind it, pixel for pixel. The painter writes those columns
// straight into the rows of the display. Rows of a tall display above the
// picture show the top of the dial, which the face keeps apart, and the dot of
// the seconds when it passes. What lies past the outline is black.
export class Pane {
  // The display's width and height, and how many pixels a row has that the
  // painter writes: one more where the width is odd.
  width: i32 = 0
  down: i32 = 0
  stride: i32 = 0
  // The row and the column of the display that the picture begins at, and how
  // many rows the picture has.
  top: i32 = 0
  shift: i32 = 0
  tall: i32 = 0
  // Whether the rows above the picture hold the top of the dial.
  sky: boolean = false
  // How many pixels the outline of the dial hides at either end of each row of
  // the display: the painter shades a little past it, and a display wider than
  // the picture has nothing there.
  hidden: Int32Array
  // Rows of the display to send, as in Shade.
  changed = new Int32Array(8)
  // Rows of an even width, for a display that has an odd one.
  spare = new Uint16Array(0)
  spareWords = new Int32Array(0)

  constructor(bezel: Bezel) {
    const shift: i32 = bezel.shift
    const width: i32 = bezel.across
    const top: i32 = bezel.top
    const middle: f32 = bezel.midX - 0.5

    this.width = width
    this.down = bezel.down
    this.stride = bezel.stride
    this.top = top
    this.shift = shift
    this.tall = bezel.tall
    this.sky = bezel.lift > 0
    // The glass of a round sea, which is no wider than the first watch's.
    const glass: f32 = (bezel.wide < bezel.tall ? bezel.wide : bezel.tall) * 0.5
    const ringed: boolean =
      bezel.round && glass < (bezel.across < bezel.down ? bezel.across : bezel.down) * 0.5

    this.hidden = new Int32Array(bezel.down)
    for (let row: i32 = 0; row < bezel.down; row++) {
      const y: f32 = row - top + 0.5 - bezel.midY
      let count: i32 = 0

      // Nobody sees past the rim of a round display, so only what the picture
      // does not reach is left out there, and what lies past the glass of a sea
      // that is smaller than the display.
      while (
        count * 2 < width &&
        (shift + count < 0 ||
          row < top - bezel.lift ||
          row >= top + bezel.tall ||
          (ringed && (shift + count - middle) * (shift + count - middle) + y * y > glass * glass) ||
          (!bezel.round && bezel.sight(shift + count - middle, y) < 0))
      ) {
        count++
      }

      this.hidden[row] = count
    }
  }

  // Which rows of the display the rows that `shade` repaints are.
  follow(shade: Shade) {
    const { changed, down, tall, top } = this

    for (let i: i32 = 0; i < 8; i++) {
      const row: i32 = shade.changed[i] + top

      changed[i] = row < 0 ? 0 : row > down ? down : row
    }

    // A picture that is painted from its first row on has a new dial, and so
    // have the rows above it and below it.
    if (shade.changed[0] === 0 && shade.changed[1] > 0) {
      changed[0] = 0
      if (shade.changed[3] === tall) {
        changed[3] = down
      }
    }
  }

  // Paints rows [y, y + rows) of the display. `words` is the same memory, two
  // pixels at a time.
  paint(shade: Shade, face: Face, pixels: Uint16Array, words: Int32Array, y: i32, rows: i32) {
    const { stride, width } = this

    if (stride === width) {
      this.fill(shade, face, pixels, words, y, rows)

      return
    }

    if (this.spare.length < rows * stride) {
      this.spare = new Uint16Array(rows * stride)
      this.spareWords = new Int32Array(this.spare.buffer)
    }

    const spare = this.spare

    this.fill(shade, face, spare, this.spareWords, y, rows)
    for (let row: i32 = 0; row < rows; row++) {
      for (let x: i32 = 0; x < width; x++) {
        pixels[row * width + x] = spare[row * stride + x]
      }
    }
  }

  // The same for rows of `stride` pixels.
  fill(shade: Shade, face: Face, pixels: Uint16Array, words: Int32Array, y: i32, rows: i32) {
    const { hidden, shift, stride, tall, top, width } = this
    const above: i32 = y < top ? (y + rows < top ? rows : top - y) : 0
    const end: i32 = top + tall
    const some: i32 = (y + rows < end ? y + rows : end) - y - above

    if (above > 0 && this.sky) {
      const sky = face.sky
      const wide: i32 = face.wide
      const from: i32 = shift > 0 ? shift : 0
      const to: i32 = shift + width < wide ? shift + width : wide

      for (let row: i32 = 0; row < above; row++) {
        const source: i32 = (y + row) * wide
        const target: i32 = row * stride - shift

        for (let x: i32 = from; x < to; x++) {
          pixels[target + x] = sky[source + x]
        }
      }

      shade.disc(pixels, -shift, y - top, above, shade.dotX, shade.dotY, 994, 32, 0xfd6a)
    }

    if (some > 0) {
      shade.paint(pixels, words, y + above - top, some, above * stride)
    }

    // Black past the outline, and where the picture does not reach.
    for (let row: i32 = 0; row < rows; row++) {
      const count: i32 = hidden[y + row]
      const first: i32 = row * stride

      for (let x: i32 = 0; x < count; x++) {
        pixels[first + x] = 0
        pixels[first + width - 1 - x] = 0
      }
    }
  }
}
