// The outline of the sea, worked out once from the display it is shown on.
//
// The water is a grid of cells of six pixels, and the picture is what that grid
// shows: all of it but the seven pixels along each of its sides, where the
// glass ends. The round watch that the scene was made for has 80 by 80 cells
// and a picture of 466 by 466 pixels. Any other display gets as many cells as
// it takes to cover it, in sixteens across and in pairs down, and shows the
// middle of that picture pixel for pixel.
//
// A round display shows a circle of it. Any other shows a rectangle with the
// corners of its panel.
//
// The grid has no more than 80 cells across and 86 down, and no fewer than 32
// either way. A display that is wider than 466 pixels has the sea in the middle
// of its columns. One that is taller than 502 has it at the bottom, and the
// rows above it hold the top of the dial and no water: only the dial and what
// lies on it follow the display that far up, and the water turns back at the
// top of the picture. A display of fewer than 178 pixels either way shows the
// middle of a sea that size.

// The watch the scene was made for, and half of it.
const whole: f32 = 466
const middle: f32 = 233
// Its round glass holds the water a little inside its own edge: 19881 / 512 cells.
const bowl: f32 = 232.98047
// A corner is at least this round, in pixels. The water finds its way back from
// past the glass by starting from this radius, which holds only while a step
// carries it less than three quarters of it.
const tightest: f32 = 40

// Pixels to a cell, and how many of the grid lie before the picture.
export const cell: i32 = 6
export const margin: i32 = 7
// Cells across and down, at the most and at the least.
const widest: i32 = 80
const tallest: i32 = 86
const fewest: i32 = 32

// How many words describe a display where they travel: its width, its height
// and its corners, and then the first row of samples that the numerals stand in.
export const bezelWords: i32 = 4

export class Bezel {
  // The display: its width and height, and its corners: -1 for a round one, or
  // their radius in its pixels.
  across: i32
  down: i32
  corners: i32
  // Whether the sea is a circle.
  round: boolean
  // The cells of the water, and the pixels of the picture.
  cellsX: i32
  cellsY: i32
  wide: i32
  tall: i32
  // Where on the display the picture begins. Either may be negative: the
  // display then shows the picture from further in.
  left: i32
  top: i32
  // How many rows of the display above the picture hold the top of the dial,
  // and how far above the middle of the sea the middle of the dial is for that.
  lift: i32
  rise: f32
  // The middle of the sea in pixels of the picture, and twice that.
  midX: f32
  midY: f32
  twiceX: i32
  twiceY: i32
  // Half its width and height and the radius of its corners, and the box that
  // the corners are drawn around.
  halfX: f32
  halfY: f32
  corner: f32
  coreX: f32
  coreY: f32
  // Whether it is the glass of the watch the scene was made for.
  first: boolean
  // What the painter writes: rows of as many pixels as the display has, which
  // start at column `shift` of the picture, and of each row the pairs of
  // pixels from `low` up to `high`.
  stride: i32
  shift: i32
  low: i32
  high: i32

  constructor(across: i32, down: i32, corners: i32) {
    this.across = across
    this.down = down
    this.corners = corners
    // A square display that says nothing about its corners is the round watch.
    this.round = corners < 0 || (corners === 0 && across === down)
    // A round sea is no larger than the first one: its grid has no more cells
    // across than that.
    const least: i32 = across < down ? across : down
    const circle: i32 = least < whole ? least : whole
    const seaX: i32 = this.round ? circle : across
    const seaY: i32 = this.round ? circle : down

    this.cellsX = bound((((((seaX + 2 * margin + cell - 1) / cell) | 0) + 15) >> 4) << 4, widest)
    this.cellsY = bound((((seaY + 2 * margin + cell - 1) / cell) | 0) + 1, tallest) & ~1
    this.wide = this.cellsX * cell - 2 * margin
    this.tall = this.cellsY * cell - 2 * margin
    // The vector painter starts a row on an even pair of pixels, so the sea may
    // sit up to two pixels off the middle of the picture.
    this.shift = ((this.wide - across) >> 1) & ~3
    this.left = -this.shift
    // A round sea lies in the middle of a display that is too tall for it.
    this.lift = this.round || down <= this.tall ? 0 : down - this.tall
    this.top = this.lift > 0 ? this.lift : -((this.tall - down) >> 1)
    this.rise = this.lift * 0.5
    this.midX = this.shift + across * 0.5
    this.midY = this.lift > 0 ? this.tall * 0.5 : down * 0.5 - this.top
    this.twiceX = (this.midX * 2) | 0
    this.twiceY = (this.midY * 2) | 0
    // No further than the display shows, and no further than the picture goes.
    const roomX: f32 = this.midX < this.wide - this.midX ? this.midX : this.wide - this.midX
    const roomY: f32 = this.midY < this.tall - this.midY ? this.midY : this.tall - this.midY
    const sideX: f32 = across * 0.5 < roomX ? across * 0.5 : roomX
    const sideY: f32 = this.lift > 0 || down * 0.5 > roomY ? roomY : down * 0.5

    this.first = false
    if (this.round) {
      const radius: f32 = sideX < sideY ? sideX : sideY

      this.first = radius === middle
      this.halfX = this.first ? bowl : radius - (middle - bowl)
      this.halfY = this.halfX
      this.corner = this.halfX
    } else {
      const most: f32 = sideX < sideY ? sideX : sideY

      this.halfX = sideX
      this.halfY = sideY
      this.corner = corners < tightest ? tightest : corners > most ? most : corners
    }

    this.coreX = this.halfX - this.corner
    this.coreY = this.halfY - this.corner
    this.stride = across + (across & 1)
    this.low = this.shift > 0 ? this.shift >> 1 : 0
    this.high = this.shift + across < this.wide ? (this.shift + across) >> 1 : this.wide >> 1
  }

  // How far inside the outline of the dial a point is, as `inside` counts. The
  // dial is taller than the sea on a display that is taller than the picture.
  sight(x: f32, y: f32): f32 {
    const up: f32 = y + this.rise
    const qx: f32 = (x < 0 ? -x : x) - this.coreX
    const qy: f32 = (up < 0 ? -up : up) - this.coreY - this.rise

    if (qx > 0 && qy > 0) {
      return this.corner - Math.sqrt(qx * qx + qy * qy)
    }

    return this.corner - (qx > qy ? qx : qy)
  }

  // How far inside the outline a point is, in pixels, negative past it. `x`
  // and `y` count from the middle of the sea.
  inside(x: f32, y: f32): f32 {
    const qx: f32 = (x < 0 ? -x : x) - this.coreX
    const qy: f32 = (y < 0 ? -y : y) - this.coreY

    if (qx > 0 && qy > 0) {
      return this.corner - Math.sqrt(qx * qx + qy * qy)
    }

    return this.corner - (qx > qy ? qx : qy)
  }

  // The same for the outline `more` cells further out, in cells of the water
  // from the middle of the sea.
  room(x: f32, y: f32, more: f32): f32 {
    return (this.inside(x * 6, y * 6) + more * 6) / 6
  }

  // Half of what the outline, `more` cells further out, spans along one
  // direction at `off` cells from the middle in the other.
  chord(off: f32, more: f32, upright: boolean): f32 {
    const away: f32 = off < 0 ? -off : off
    const here: f32 = (upright ? this.halfX : this.halfY) / 6 + more
    const other: f32 = (upright ? this.halfY : this.halfX) / 6 + more
    const corner: f32 = this.corner / 6 + more
    const past: f32 = away - (here - corner)

    if (away >= here) {
      return 0
    }

    return past <= 0 ? other : other - corner + Math.sqrt(corner * corner - past * past)
  }

  // How far from the middle of the dial its outline lies in the direction
  // (`dx`, `dy`), a unit vector, once it is moved in by `inset` pixels.
  ray(dx: f32, dy: f32, inset: f32): f32 {
    if (this.round) {
      return (this.first ? middle : this.halfX + (middle - bowl)) - inset
    }

    let near: f32 = 0
    let far: f32 = this.halfX + this.halfY + this.rise

    for (let i: i32 = 0; i < 18; i++) {
      const at: f32 = (near + far) * 0.5

      if (this.sight(at * dx, at * dy - this.rise) > inset) {
        near = at
      } else {
        far = at
      }
    }

    return near
  }

  // The square of how far a pixel is from the middle of the glass of the first
  // watch, which darkens towards its rim as this one does towards its edge.
  // `dx` and `dy` count from the middle of the sea in half pixels, and so does
  // the answer.
  rim(dx: i32, dy: i32): i32 {
    if (this.first) {
      return dx * dx + dy * dy
    }

    const far: i32 = (whole - 2 * this.sight(dx * 0.5, dy * 0.5)) | 0
    const out: i32 = far < 0 ? 0 : far > 511 ? 511 : far

    return out * out
  }

  // Where a point of the display lies in the picture.
  placeX(x: number): number {
    return x - this.left
  }

  placeY(y: number): number {
    return y - this.top
  }
}

// A count of cells that the grid can have.
function bound(count: i32, most: i32): i32 {
  return count < fewest ? fewest : count > most ? most : count
}
