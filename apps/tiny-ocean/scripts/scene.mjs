// The ocean face without a display: the same modules, painted into an array in
// the strips a board would ask for.
import { Bezel } from '../ocean/bezel.ts'
import { Boat, Picture } from '../ocean/boat.ts'
import { Noise } from '../ocean/noise.ts'
import { Face, glyphRows } from '../ocean/face.ts'
import { Shade } from '../ocean/shade.ts'
import { Water } from '../ocean/water.ts'

export class Scene {
  constructor(time, date, rows = 24, pace = 1, bezel = new Bezel(466, 466, -1)) {
    this.face = new Face(bezel)
    this.face.show(time, date)
    this.shade = new Shade(this.face)
    const noise = new Noise()

    noise.fill()
    this.shade.noise = noise.texels
    this.water = new Water(4, bezel)
    const { glyphTop } = this.face
    const { boatAt, frameWords } = this.water.layout

    this.bezel = bezel
    this.water.wall = this.face.shown.glyph.slice(glyphTop * 256, (glyphTop + glyphRows) * 256)
    this.water.wallTop = glyphTop
    this.water.wallRows = glyphRows
    this.water.sun = this.face.shown.sun
    this.frame = new Int32Array(frameWords)
    this.bytes = new Uint8Array(this.frame.buffer)
    this.picture = new Picture(this.frame, boatAt)
    this.boat = new Boat(this.picture, this.water.sums)
    this.pace = pace
    // Rows as the painter writes them for this display.
    this.stride = bezel.stride
    this.pixels = new Uint16Array(bezel.tall * bezel.stride)
    this.rows = rows
    this.steps = 0
    this.second = 12
    // The name below the seconds.
    this.engine = 'TS'
  }

  step(tilt = 0) {
    this.water.step(tilt, 1, this.pace)
    this.water.optics(this.frame, this.bytes)
    this.steps++
    const { boatX, boatY, roll } = this.water

    this.boat.draw(this.picture, boatX, boatY, roll, (this.steps * this.pace) / 60)
  }

  draw() {
    const { face, frame, pixels, rows, shade, stride } = this

    face.drawSecond(Math.floor(this.second), this.engine)
    shade.begin(frame, this.second)
    const { tall } = this.bezel

    for (let y = 0; y < tall; y += rows) {
      const count = Math.min(rows, tall - y)

      const strip = pixels.subarray(y * stride, (y + count) * stride)
      const words = new Int32Array(strip.buffer, strip.byteOffset, strip.length / 2)

      shade.paint(strip, words, y, count)
    }

    return pixels
  }
}
