const octaves: i32 = 8
// Room for the values of all octaves of the finest kind.
const mostValues: i32 = 151552

// Tiling noise of 256 texels a side, twice over so that a step off its end
// leads on into its start. Red, green and blue channels hold three unrelated
// kinds of ripple, in the proportions of the full-size face. All in whole
// numbers, as the processor would take seconds over it otherwise.
export class Noise {
  texels = new Int16Array(131072)
  sums = new Int32Array(65536)
  values = new Int16Array(mostValues)
  // Where the values of each octave start, how many there are across and down,
  // and what they weigh in 1/4096.
  starts = new Int32Array(octaves)
  across = new Int32Array(octaves)
  down = new Int32Array(octaves)
  weights = new Int32Array(octaves)
  // 3x^2 - 2x^3 for 1/256 steps of x, in 1/4096.
  bend = new Int32Array(256)
  // Octaves with fewer values than there are texels. After them come the values
  // of all others, added up.
  coarse: i32 = 0

  constructor() {
    for (let i: i32 = 0; i < 256; i++) {
      this.bend[i] = (i * i * (768 - 2 * i)) >> 12
    }
  }

  fill() {
    this.lay(5, 8, 4912, 16, 31, 11)
    this.lay(10, 11, 8231, 16, 31, 0)
    this.lay(30, 35, 1777, 32, 63, 5)
    const texels = this.texels

    for (let i: i32 = 0; i < 65536; i++) {
      // Red less its middle, so that the sign of a texel is part of it.
      const texel: i32 = texels[i] ^ -32768

      texels[i] = texel
      texels[i + 65536] = texel
    }
  }

  // Adds one kind, spread around `middle`, as the bits from `shift` on.
  lay(columns: i32, rows: i32, seed: i32, middle: i32, most: i32, shift: i32) {
    this.scatter(columns, rows, seed)
    for (let y: i32 = 0; y < 256; y++) {
      this.fine(y)
      for (let o: i32 = 0; o < this.coarse; o++) {
        this.row(o, y)
      }
    }

    this.level(middle, most, shift)
  }

  // Octaves finer than two texels are held back: a sample would average them
  // out, not show them.
  scatter(columns: i32, rows: i32, seed: i32) {
    const values = this.values
    const sums = this.sums
    let start: i32 = 0
    let weight: f32 = 4096

    this.coarse = 0
    sums.fill(0)
    for (let o: i32 = 0; o < octaves; o++) {
      const calm: f32 = columns < 128 ? 1 : columns < 200 ? 0.6 : 0.22
      const part: i32 = (weight * calm) | 0

      if (columns < 256 || rows < 256) {
        const end: i32 = start + columns * rows

        this.starts[o] = start
        this.across[o] = columns
        this.down[o] = rows
        this.weights[o] = part
        this.coarse++
        for (let i: i32 = start; i < end; i++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) | 0
          values[i] = (seed >>> 16) - 32768
        }

        start = end
      } else {
        for (let i: i32 = 0; i < 65536; i++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) | 0
          sums[i] += ((seed >>> 16) - 32768) * part
        }
      }

      weight *= 0.63
      columns = columns > 127 ? 256 : columns * 2
      rows = rows > 127 ? 256 : rows * 2
    }

    this.starts[octaves - 1] = start
    for (let i: i32 = 0; i < 65536; i++) {
      values[start + i] = sums[i] >> 8
    }
  }

  // Rows slant by one texel, so that stepping off the end of one leads on into
  // the next without a seam.
  fine(y: i32) {
    const values = this.values
    const sums = this.sums
    const from: i32 = y * 256
    const a: i32 = this.starts[octaves - 1] + from
    const b: i32 = this.starts[octaves - 1] + ((from + 256) & 65535)

    for (let x: i32 = 0; x < 256; x++) {
      const v: i32 = (x * x * (768 - 2 * x)) >> 12
      const here: i32 = values[a + x]
      const turn: i32 = (values[b + x] - here) * v

      sums[from + x] = here * 256 + (turn >> 4)
    }
  }

  row(octave: i32, y: i32) {
    const values = this.values
    const sums = this.sums
    const bend = this.bend
    const columns: i32 = this.across[octave]
    const rows: i32 = this.down[octave]
    const start: i32 = this.starts[octave]
    const weight: i32 = this.weights[octave]
    const from: i32 = y * 256
    // 1/65536 of a row and 1/256 of a column.
    let low: i32 = from * rows
    let along: i32 = 0

    for (let x: i32 = 0; x < 256; x++) {
      const j: i32 = low >> 16
      const i: i32 = along >> 8
      const a: i32 = start + j * columns
      const b: i32 = j + 1 < rows ? a + columns : start
      const k: i32 = i + 1 < columns ? i + 1 : 0
      const s: i32 = (low >> 4) & 4095
      const flat: i32 = 12288 - 2 * s
      const steep: i32 = (s * s) >> 12
      const rise: i32 = steep * flat
      const v: i32 = rise >> 12
      const u: i32 = bend[along & 255]
      const a0: i32 = values[a + i]
      const b0: i32 = values[b + i]
      const a1: i32 = (values[a + k] - a0) * u
      const b1: i32 = (values[b + k] - b0) * u
      const top: i32 = a0 * 256 + (a1 >> 4)
      const base: i32 = b0 * 256 + (b1 >> 4)
      const turn: i32 = ((base - top) >> 8) * v
      const value: i32 = (top + (turn >> 4)) >> 8

      sums[from + x] += value * weight
      low += rows
      along += columns
    }
  }

  // The coarsest octave has few values, so the mean and the spread are set.
  level(middle: i32, most: i32, shift: i32) {
    const sums = this.sums
    const texels = this.texels
    let mean = 0
    let square = 0

    for (let y: i32 = 0; y < 256; y++) {
      const from: i32 = y * 256
      let part: i32 = 0
      let power: i32 = 0

      for (let x: i32 = 0; x < 256; x++) {
        const word: i32 = sums[from + x] >> 8
        // Few enough bits that the squares of a row can be added up.
        const short: i32 = word >> 9

        part += word
        power += short * short
      }

      mean += part / 65536
      square += power * 4
    }

    // With 24 fractional bits.
    const rise = ((0.22 * middle) / Math.sqrt(square - mean * mean)) * 16777216
    const turn: i32 = Math.round(rise)
    const offset: i32 = Math.round((middle + 0.5) * 16777216 - mean * rise)

    for (let i: i32 = 0; i < 65536; i++) {
      const scaled: i32 = (sums[i] >> 8) * turn
      const whole: i32 = (scaled + offset) >> 24

      texels[i] |= (whole < 0 ? 0 : whole > most ? most : whole) << shift
    }
  }
}
