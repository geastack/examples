// A particle-in-cell liquid inside the round bezel, in 16-bit integers.
//
// Particles carry position, velocity and foam. Every step scatters them onto a
// staggered grid, makes that velocity field incompressible, and moves the
// particles with the difference (FLIP), so waves steepen, overturn and break
// without any surface profile being prescribed.
//
// One cell is six display pixels: three shading samples, or 7.725 units of the
// 600-unit dial the scene is drawn in. `S` converts between the two.
//
// The loops over particles and cells are written for a vector unit: plain runs
// of 16-bit numbers, clamped where they could pass 16 bits. What a unit like
// that cannot do, looking up the cell a particle is in, has loops of its own.
//
// Velocities are per tick, a sixtieth of a second, whatever a step covers: a
// step of `pace` ticks moves the water and wears off its memory accordingly.
import { Simd } from '@geastack/core'
import { boatWords } from './boat'
import { Bezel, cell, margin } from './bezel'

// All that moves the water, in native/ocean_motion.S and ocean_water.S.
// Returns how many of the passes of a step it did.
declare function oceanStep(water: Water, tilt: f32, lift: f32): i32
// The same for what the light does in it, for the loose water and for the boat,
// in native/ocean_light.S, ocean_drops.S and ocean_motion.S.
declare function oceanOptics(water: Water, frame: Int32Array): i32

export const S: f32 = 3600 / 466
// Eight particles fill two cells. Weights are in eighths of a cell, so one
// particle adds 64 and a full cell holds 256.
export const capacity: i32 = 8192
const LOW: i32 = -32768
const HIGH: i32 = 32767
// Particles in hand at once, and where the numbers about them are.
const block: i32 = 256
const depthOf: i32 = 768
const markOf: i32 = 1024
// The highest particles so far.
const highOf: i32 = 3328
// What the water works in. The chip has little memory of its own, and all else
// comes through a cache that the picture fills at the same time. So one block
// of it is, in turn, what the particles leave at the faces of one direction, the
// rows that the pressure is being worked out for, and what the faces gain. The
// particles in hand come after that, in so many lanes, and then what a masked
// index could reach: no less than this.
const spareSize: i32 = 3752
const leastChip: i32 = 16640
const longGrid: i32 = 6500
// Everything about the pressure is kept in as many rows as the most sweeps are
// behind: twice that, the row above them and a band.
const mostSweeps: i32 = 13
const windowRows: i32 = 36
// Over-relaxation: a cell gives way 1.72 / 4 of what it takes in too much.
const eager: i32 = 28180
// Particles reach the grids at random. A mask that every cell fits in proves
// the index to be inside, neighbours included, so no access needs a test; the
// grids are that much longer than their cells.
const inside: i32 = 8191
const faceSize: i32 = 8320

const rimSize: i32 = 512
const anyRim: i32 = 511
const leftOf: i32 = 512
const rightOf: i32 = 1024
const aboveOf: i32 = 1536
const belowOf: i32 = 2048
const openOf: i32 = 2560
const easeOf: i32 = 3072
const leastOf: i32 = 3584
// Rows the solver works on before it goes on to the next pass.
const band: i32 = 8
// How far the pictures behind a band are shifted, and how the water shears there.
const leanX: i32 = 0
const shearX: i32 = 640
const leanY: i32 = 1280
const shearY: i32 = 1920
// Pressures have this many fractional bits less than velocities, or the bottom
// of the bowl would pass 16 bits.
const fine: i32 = 2
// Prototype velocities are in 5-unit cells per step.
const k: f32 = 5 / S

// Frame layout, in words. The buffer changes hands instead of being copied.
// After 64 words of numbers come the cells, plane by plane, one byte for each:
// see `fields` for the first ten, which are carried out to the glass. The last
// three are a sixteenth of the light from above at the three samples between a
// cell's centre and the next one's, side by side in each row.
export const cellsAt: i32 = 64
const carried: i32 = 10

export const lightPlane: i32 = 10

// Strikes that fit into one request.
export const taps: i32 = 8
export const maxDrops: i32 = 640
export const maxPearls: i32 = 64
export const maxLaid: i32 = 28
// The words of a row that the hand-written painter gets shaded ahead.
const laidWords: i32 = 592
// The planes of a frame: those of the cells and three of light.
const planes: i32 = 13

// What a cell knows, in lanes of 16 bits: a plane each. The weight around it,
// 256 when it is full, comes first, with room for masked indices. Then how deep
// it lies, how dense it is, how far the water moves in a step, in 1/4096 cell
// across and down, and what turns its weight into a density.
const depthAt: i32 = 8320

// Where everything lies for a grid of so many cells: in a frame, in the grid
// and on the chip.
export class Layout {
  // Cells in a row, rows, and all of them.
  across: i32
  down: i32
  cells: i32
  // Samples of light in a row, three to a cell, and the bytes of all of them.
  shaft: i32
  sunBytes: i32
  // In a frame, in words: the drops, the bubbles, the boat's picture, and the
  // rows that are shaded ahead, where a line of the cache starts.
  dropsAt: i32
  pearlsAt: i32
  boatAt: i32
  laidAt: i32
  frameWords: i32

  constructor(bezel: Bezel) {
    this.across = bezel.cellsX
    this.down = bezel.cellsY
    this.cells = this.across * this.down
    this.shaft = 3 * this.across
    this.sunBytes = this.shaft * this.down
    this.dropsAt = cellsAt + ((planes * this.cells) >> 2)
    this.pearlsAt = this.dropsAt + maxDrops
    this.boatAt = this.pearlsAt + maxPearls
    this.laidAt = (this.boatAt + boatWords + 15) & -16
    this.frameWords = this.laidAt + maxLaid * laidWords
  }

  // Where a plane of the frame starts, in bytes.
  plane(n: i32): i32 {
    return cellsAt * 4 + n * this.cells
  }
}
// Densities are 128 for a full cell. Below this there is more air than water.
const thin: i32 = 58
// This many cells of air side by side are sky wherever they are: a crest can
// reach right across the narrow top of the glass, or close over a hollow.
const wide: i32 = 8
// Slopes the light can meet: 32 steps to a third of a cell per cell, up to 4.
const flattest: i32 = 12288
const steepest: i32 = 24575

function wipe(array: Int16Array, from: i32, to: i32, value: i32) {
  for (let i: i32 = from; i < to; i++) {
    array[i] = value
  }
}

// A row of cells, or the nearest one that takes part, of `rows`.
function rowAt(row: i32, first: i32, rows: i32): i32 {
  return row < first ? first : row > rows ? rows : row
}

// The cell that a place is in, of a grid `across` cells wide.
function cellAt(x: f32, y: f32, across: i32): i32 {
  return (y | 0) * across + (x | 0)
}

function around(angle: f32): f32 {
  return angle > 6.2831853 ? angle - 6.2831853 : angle
}

// The processor has single precision only; Math.min and Math.max work in double.
function clamp(x: f32, low: f32, high: f32): f32 {
  return x < low ? low : x > high ? high : x
}

// A ranged TypedArray.fill converts its bounds through double.
function flood(array: Int32Array, from: i32, to: i32, value: i32) {
  for (let i: i32 = from; i < to; i++) {
    array[i] = value
  }
}

// A slowly wandering value: the sum of smoothly interpolated random sequences.
class Wander {
  from = new Float32Array(5)
  to = new Float32Array(5)
  at = new Float32Array(5)

  next(rate: f32, water: Water): f32 {
    let sum: f32 = 0
    let weight: f32 = 1
    let speed: f32 = rate / 128

    for (let i: i32 = 0; i < 5; i++) {
      this.at[i] += speed
      while (this.at[i] >= 1) {
        this.at[i] -= 1
        this.from[i] = this.to[i]
        this.to[i] = water.random() - 0.5
      }

      const x: f32 = this.at[i]
      const from: f32 = this.from[i]

      sum += weight * (from + (this.to[i] - from) * x * x * (3 - 2 * x))
      weight *= 0.63
      speed *= 2
    }

    return sum
  }
}

export class Water {
  // Positions from the middle, in 1/512 cell, velocities in 1/512 cell a tick,
  // and foam up to 1023.
  // Every pass runs through all of them, several times a step: where the chip
  // has room of its own for them, none of those runs waits for the cache.
  x: Int16Array
  y: Int16Array
  u: Int16Array
  v: Int16Array
  foam: Int16Array
  count: i32 = 0
  // Whether the hand-written passes do the particles.
  native = false
  // The cells: how many in a row, how many rows, all of them, and those that
  // have a row underneath.
  layout: Layout
  across: i32
  down: i32
  cells: i32
  last: i32
  // The middle of the sea, which positions count from, in 1/512 cell from the
  // corner of the grid.
  centerX: i32
  centerY: i32
  // Where on the chip the particles in hand are, in lanes.
  spareAt: i32
  // The lanes that everything about the pressure in one row takes, and all the
  // rows in hand.
  windowSize: i32
  // The row the calm sea stands at.
  standing: f32 = 44.7
  chip: Int16Array
  lanes: Int16Array
  words: Int32Array
  picked = new Int16Array(block)
  // What the particles leave at the faces across one direction: weight and
  // momentum side by side, summed by one addition.
  sums: Int32Array
  // 2^20 by a weight, which divides by it. Less than half a particle counts as
  // half a one.
  share = new Int16Array(2048)
  // Velocities of the faces with 12 fractional bits, at the left and the top of
  // each cell, and what a particle there gives up of its own.
  faceU = new Int16Array(faceSize)
  faceV = new Int16Array(faceSize)
  baseU: Int16Array
  baseV: Int16Array
  // How much more leaves each cell than enters, and the pressure that evens it
  // out, for some rows at a time. The cells are the squares of a chess board:
  // while one colour changes, the other holds still.
  press: Int16Array
  pressed: Int16Array
  lack: Int16Array
  wetRed: Int16Array
  wetBlack: Int16Array
  openRed: Int16Array
  openBlack: Int16Array
  // Where the whole cells of each row begin and end, for the assembly.
  whole: Int16Array
  grid: Int16Array
  // Where its planes start: density, how far the water moves across and down,
  // and what turns a weight into a density.
  densityAt: i32
  driftX: i32
  driftY: i32
  shareAt: i32
  // How far the ripples were carried, right and down for either of two records,
  // in units that `ride` makes a seventh of a texel. 128 is not at all.
  tracks: Uint8Array
  // Each cell's share of foam, and which rows spread some to themselves and to
  // the next.
  air = new Int32Array(8320)
  foamy = new Int32Array(128)
  // The fraction of each face and cell that is open inside the bezel, of 64.
  faceX = new Uint8Array(faceSize)
  faceY = new Uint8Array(faceSize)
  room = new Uint8Array(faceSize)
  // The columns of each row that water can reach.
  lefts: Int32Array
  rights: Int32Array
  bottom: Int32Array
  surface = new Int32Array(128)
  // The same, counted from the middle.
  skin = new Int16Array(128)
  // Cells the glass cuts, red ones first: where each is, how open its left,
  // right, top and bottom face is, all of them together, how much it gives way,
  // and the weight that makes it count as water. One of these after the other.
  rims = new Int16Array(rimSize * 8)
  allRims: i32 = 0
  // 1 for those that hold water.
  wetRims = new Int16Array(rimSize)
  // Cells past the glass that water could still be counted in.
  shore = new Int16Array(rimSize)
  shores: i32 = 0
  // The first of both in each row, for the red cells and then for the black.
  rimRows: Int16Array
  shoreRows: Int16Array
  // Cells above this one have been empty since they were last wiped.
  empty: i32 = 0
  // How far a column is from the middle, and what the bezel does to it there.
  ramp: Int16Array
  wind: Int16Array
  // What a crowded cell pushes outwards, from which weight on, and what lasts of
  // a velocity, of 512.
  crowd: i32 = 0
  full: i32 = 0
  keep: i32 = 0
  // What pushes the water sideways and down in this step.
  forceU: i32 = 0
  forceV: i32 = 0
  // Where the first of the rows in hand is in the whole grid.
  top0: i32 = 0
  // Cells cut by the glass or just past it, above the nearest whole cell.
  edge: Int32Array
  edges: i32 = 0
  // Light that arrives at each sample now, and what is left of it over time.
  rays: Uint8Array
  // Samples of light in a row, all of them, and the last place of 256 to a
  // sample that light may still fall on.
  shaft: i32
  shaftsAt: i32
  shaftEnd: i32
  kernel = new Int16Array(128)
  // Where a row keeps each of its samples, and how far light moves sideways in
  // two rows below each slope, in 1/256 sample.
  slots: Int16Array
  leans = new Int16Array(800)
  // How steeply it bends at each depth.
  steep = new Int16Array(2048)
  // What the patterns remember, by how fast the water wears them down.
  memory = new Int16Array(128)
  // Cells that air can be in, and the gas in each.
  hollow: Int16Array
  // Whether a row has air that no way from above leads to.
  closed: Uint8Array
  gas: Int16Array
  gassy: Int32Array
  // The clock face as obstacles, one byte per shading sample.
  wall = new Uint8Array(256 * 72)
  wallTop: i32 = 69
  wallRows: i32 = 72
  // How much light they let through to each sample of the light from above.
  sun: Uint8Array
  // What depends on depth alone, 256 steps of 1.78 dial units each.
  // What reaches each depth of the light from above, of 776.
  beam = new Int16Array(256)
  // Particles in free flight.
  flying = new Int32Array(256)
  flights: i32 = 0
  drops: i32 = 0
  pearlX = new Float32Array(maxPearls)
  pearlY = new Float32Array(maxPearls)
  pearlR = new Float32Array(maxPearls)
  pearlAge = new Float32Array(maxPearls)
  pearls: i32 = 0
  sift: i32 = 0
  top: i32 = 1
  // Rows from the top that held neither water nor depth in the last picture.
  dry: i32 = 0
  tick: i32 = 0
  // Ticks the current step covers, and where the two patterns are in their
  // cycle of 44.
  pace: f32 = 1
  cycle: f32 = 0
  offset0: i32 = 0
  offset1: i32 = 0
  // Angles of the two steady pushes, 26 and 22.5 a minute. Kept within a turn:
  // after days of adding up a clock would be too coarse.
  swing: f32 = 0
  swell: f32 = 0
  tilt: f32 = 0
  lift: f32 = 1
  seed: i32 = 4912
  sway = new Wander()
  push = new Wander()
  pull = new Wander()
  boatX: f32 = 355
  // The outline of the sea. Positions are 512 to a cell: the box its corners
  // are drawn around, their radius, and from where on a particle may be past it.
  bezel: Bezel
  coreX: i32 = 0
  coreY: i32 = 0
  radius: i32 = 19881
  perRadius: f32 = 1 / 19881
  brink: i32 = 24113
  // How far the glass is from the middle in the twenty rows around the calm
  // surface, in 1/256 cell, and the first of those rows.
  chords = new Int16Array(20)
  shoveTop: i32 = 36
  // The same outline for the bubbles, in cells: the box, and the radius squared.
  pearlBoxX: f32 = 0
  pearlBoxY: f32 = 0
  pearlReach: f32 = 1507.7752
  // Where the boat drifts back to, and between which places it stays.
  home: f32 = 330
  port: f32 = 95
  starboard: f32 = 505
  boatY: f32 = 325
  boatVx: f32 = 0
  boatVy: f32 = 0
  roll: f32 = 0
  spin: f32 = 0

  constructor(perCell: number, bezel: Bezel = new Bezel(466, 466, -1)) {
    const layout = new Layout(bezel)
    const N: i32 = layout.across
    const rows: i32 = layout.down
    const cells: i32 = layout.cells
    // No fewer lanes than a masked index could reach.
    // And on a grid longer than the first watch's, room for what the faces gain
    // without going round.
    const chipSize: i32 =
      cells > longGrid ? 3 * cells + N + 1024 : Math.max(leastChip, 2 * cells + spareSize)
    const windowSize: i32 = windowRows * N

    this.bezel = bezel
    this.layout = layout
    this.across = N
    this.down = rows
    this.cells = cells
    this.last = cells - N
    this.centerX = Math.round(((bezel.midX + margin) * 512) / cell)
    this.centerY = Math.round(((bezel.midY + margin) * 512) / cell)
    this.spareAt = 2 * cells
    this.windowSize = windowSize
    this.chip = Simd.lanes(chipSize)
    // After the sums, which are read at random, and the positions first: every
    // pass reads those. In pairs, since a board lends only a few pieces and
    // rarely has a large one free.
    const places = Simd.lanes(2 * capacity)
    const speeds = Simd.lanes(2 * capacity)

    this.x = new Int16Array(places.buffer, places.byteOffset, capacity)
    this.y = new Int16Array(places.buffer, places.byteOffset + capacity * 2, capacity)
    this.u = new Int16Array(speeds.buffer, speeds.byteOffset, capacity)
    this.v = new Int16Array(speeds.buffer, speeds.byteOffset + capacity * 2, capacity)
    this.foam = new Int16Array(capacity)
    this.lanes = new Int16Array(this.chip.buffer, this.spareAt * 2, chipSize - this.spareAt)
    this.words = new Int32Array(this.chip.buffer, this.spareAt * 2, (chipSize - this.spareAt) / 2)
    this.sums = new Int32Array(this.chip.buffer)
    this.baseU = new Int16Array(cells + 128)
    this.baseV = new Int16Array(cells + 128)
    this.press = new Int16Array(this.chip.buffer, 0, windowSize)
    this.pressed = new Int16Array(this.chip.buffer, windowSize * 2, windowSize)
    this.lack = new Int16Array(this.chip.buffer, windowSize * 4, windowSize)
    this.wetRed = new Int16Array(this.chip.buffer, windowSize * 6, windowSize)
    this.wetBlack = new Int16Array(this.chip.buffer, windowSize * 8, windowSize)
    this.openRed = new Int16Array(cells + 128)
    this.openBlack = new Int16Array(cells + 128)
    this.whole = new Int16Array(2 * rows)
    this.densityAt = depthAt + cells
    this.driftX = this.densityAt + cells
    this.driftY = this.driftX + cells
    this.shareAt = this.driftY + cells
    this.grid = new Int16Array(this.shareAt + cells)
    this.tracks = new Uint8Array(4 * cells)
    this.lefts = new Int32Array(rows)
    this.rights = new Int32Array(rows)
    this.bottom = new Int32Array(N)
    this.rimRows = new Int16Array(2 * rows)
    this.shoreRows = new Int16Array(2 * rows)
    this.ramp = new Int16Array(N)
    this.wind = new Int16Array(N)
    this.edge = new Int32Array(6 * (N + rows))
    this.shaft = layout.shaft
    this.shaftsAt = layout.sunBytes
    this.shaftEnd = (layout.shaft - 5) * 256
    this.rays = new Uint8Array(this.shaftsAt * 2)
    this.slots = new Int16Array(layout.shaft + 24)
    this.hollow = new Int16Array(cells)
    this.closed = new Uint8Array(rows)
    this.gas = new Int16Array(cells + 128)
    this.gassy = new Int32Array(rows)
    this.sun = new Uint8Array(this.shaftsAt)
    this.coreX = (bezel.coreX * 85.3333) | 0
    this.coreY = (bezel.coreY * 85.3333) | 0
    this.radius = Math.round(bezel.corner * 85.3333)
    this.perRadius = 1 / this.radius
    // What the quarters leave out is up to 11 here.
    this.brink = bezel.first ? 24113 : (((this.radius - 5.4) * (this.radius - 5.4)) / 16384) | 0
    this.pearlBoxX = this.coreX / 512
    this.pearlBoxY = this.coreY / 512
    this.pearlReach = (this.radius / 512) * (this.radius / 512)
    // The boat keeps to the middle of a sea that is narrower than the first.
    const reach: f32 = bezel.first ? 1 : bezel.halfX / 233
    const amid: f32 = (bezel.midX * 600) / 466

    this.boatX = amid + 55 * reach
    this.home = amid + 30 * reach
    this.port = amid - 205 * reach
    this.starboard = amid + 205 * reach
    // The calm sea stands a little below the middle, as far as the glass is tall.
    const middle: f32 = this.centerY / 512

    this.standing = calmRow(bezel)
    this.shoveTop = Math.max(1, Math.min(rows - 21, (this.standing | 0) - 8))
    for (let j: i32 = this.shoveTop; j < this.shoveTop + 20; j++) {
      const off: f32 = j + 0.5 - middle
      const chord: f32 = bezel.first ? Math.sqrt(1508 - off * off) : bezel.chord(off, 0, false)

      this.chords[j - this.shoveTop] = (chord * 256) | 0
    }

    this.carve()
    this.fill(perCell)
    this.bendLight()
    for (let p: i32 = 0; p < 16; p++) {
      for (let i: i32 = 0; i < 5; i++) {
        const x = (i - 1.5 - (p + 0.5) / 16) * 2.5751
        const w = Math.max(0, 1 - (x * x) / 36)

        // Three rays leave each cell, where the prototype sends 1.545.
        this.kernel[p * 8 + i] = Math.round(w * w * 0.78 * 0.515 * 256)
      }
    }
  }

  // Sunlight bends once, at the surface it enters.
  bendLight() {
    const eta = 1 / 1.333
    // The direction the light arrives from.
    const ix = -0.4062653
    const iy = 0.9137552

    for (let n: i32 = 0; n < this.leans.length; n++) {
      const slope = (n * 32 - flattest) / 3072
      const ny = 1 / Math.sqrt(1 + slope * slope)
      const nx = -slope * ny
      const cosine = Math.max(0, ix * nx + iy * ny)
      const normal = Math.sqrt(1 - eta * eta * (1 - cosine * cosine)) - eta * cosine

      this.leans[n] = Math.round(((eta * ix + normal * nx) / (eta * iy + normal * ny)) * 1536)
    }

    for (let sample: i32 = 1; sample < this.shaft; sample++) {
      // The kernel reaches two samples to either side.
      this.slots[sample + 2] = ((sample - 1) % 3) * this.across + (((sample - 1) / 3) | 0)
    }

    for (let d: i32 = 0; d < 2048; d++) {
      // 50 * 5 / (1 + depth * 0.247), with 12 fractional bits.
      this.steep[d] = Math.round(1024000 / (64 + d))
    }

    for (let at: i32 = 0; at < this.cells; at++) {
      this.hollow[at] = this.room[at] > 16 ? 1 : 0
    }

    for (let i: i32 = 0; i < 256; i++) {
      this.beam[i] = beamAt(i * 1.7778)
    }
  }

  shuffle(): i32 {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0

    return this.seed
  }

  random(): f32 {
    const bits: i32 = this.shuffle() >>> 8

    return bits / 16777216
  }

  carve() {
    const bezel = this.bezel
    const N: i32 = this.across
    const rows: i32 = this.down
    const cells: i32 = this.cells
    const shareAt: i32 = this.shareAt
    // The middle of the sea, in cells, and that of the cells next to it.
    const midX: f32 = this.centerX / 512
    const midY: f32 = this.centerY / 512
    const amidX: f32 = midX - 0.5
    const amidY: f32 = midY - 0.5

    for (let j: i32 = 1; j < rows - 1; j++) {
      const half: f32 = bezel.chord(j - amidY, 2, false)

      this.lefts[j] = Math.max(1, Math.ceil(amidX - half))
      this.rights[j] = Math.min(N, Math.floor(amidX + half) + 1)
      for (let i: i32 = 1; i < N - 1; i++) {
        const at: i32 = j * N + i
        const x: f32 = i - midX
        const y: f32 = j - midY
        const middleX: f32 = x + 0.5
        const middleY: f32 = y + 0.5
        const inside: f32 = bezel.room(middleX, middleY, 0) + 0.5

        this.faceX[at] = (64 * opening(bezel.chord(x, 0, true), middleY) + 0.5) | 0
        this.faceY[at] = (64 * opening(bezel.chord(y, 0, false), middleX) + 0.5) | 0
        this.room[at] = (64 * clamp(inside, 0, 1) + 0.5) | 0
        if (this.room[at] > 33) {
          this.bottom[i] = j
        }
      }
    }

    for (let w: i32 = 1; w < 2048; w++) {
      this.share[w] = Math.min(HIGH, Math.round(1048576 / w))
    }

    for (let i: i32 = 0; i < N; i++) {
      this.ramp[i] = Math.abs(i * 256 - (this.centerX >> 1))
    }

    for (let at: i32 = N + 1; at < cells - N - 1; at++) {
      const room = this.room
      const filled: i32 = 4 * room[at] + room[at - 1] + room[at + 1] + room[at - N] + room[at + N]

      // From the weighted mass to a density where 128 is a full cell. There are
      // 3.8 particles for each cell the water fills.
      // No more than a lane of 16 bits holds, which a cell just past a quarter
      // full would exceed.
      this.grid[shareAt + at] = filled > 67 ? ((2202010 + (filled >> 1)) / filled) | 0 : 32767
    }

    this.carveRims(0)
    this.carveRims(1)
    for (let at: i32 = 0; at < cells; at++) {
      const row: i32 = (at / N) | 0
      const x: f32 = at - row * N - amidX
      const y: f32 = row - amidY
      const deep: f32 = bezel.room(x, y, 0)

      if (deep < 0.6 && deep > -2.4) {
        // The nearest place a little inside: towards the box the corners are
        // drawn around.
        const boxX: f32 = clamp(x, -bezel.coreX / 6, bezel.coreX / 6)
        const boxY: f32 = clamp(y, -bezel.coreY / 6, bezel.coreY / 6)
        const far: f32 = Math.sqrt((x - boxX) * (x - boxX) + (y - boxY) * (y - boxY))
        const back: f32 = (bezel.corner / 6 - 1.1) / far
        const down: i32 = (boxY + (y - boxY) * back + midY) | 0
        const across: i32 = (boxX + (x - boxX) * back + midX) | 0
        const from: i32 = down * N + across

        if (this.edges < this.edge.length) {
          this.edge[this.edges++] = (at << 16) | from
        }
      }
    }

    // By the lower row of the two cells, from which on both are known.
    const found = this.edge.slice(0, this.edges)
    let sorted: i32 = 0

    for (let end: i32 = N; end <= cells; end += N) {
      for (let n: i32 = 0; n < this.edges; n++) {
        const to: i32 = found[n] >> 16
        const from: i32 = found[n] & 65535
        const lower: i32 = to > from ? to : from

        if (lower >= end - N && lower < end) {
          this.edge[sorted++] = found[n]
        }
      }
    }
  }

  // Sorts the cells of one colour into whole ones and those the glass cuts.
  carveRims(colour: i32) {
    const open = colour === 0 ? this.openRed : this.openBlack
    const N: i32 = this.across
    const rows: i32 = this.down

    this.rimRows[colour * rows] = this.allRims
    this.shoreRows[colour * rows] = this.shores
    for (let j: i32 = 1; j < rows; j++) {
      this.rimRows[colour * rows + j] = this.allRims
      this.shoreRows[colour * rows + j] = this.shores
      if (j === rows - 1) {
        break
      }

      for (let i: i32 = 1 + ((j + colour) & 1); i < N - 1; i += 2) {
        const at: i32 = j * N + i
        const space: i32 = this.room[at]
        // A narrow face lets less through, and what has built up behind it
        // moves less for it.
        const l: i32 = (this.faceX[at] * this.faceX[at]) >> 6
        const r: i32 = (this.faceX[at + 1] * this.faceX[at + 1]) >> 6
        const a: i32 = (this.faceY[at] * this.faceY[at]) >> 6
        const b: i32 = (this.faceY[at + N] * this.faceY[at + N]) >> 6
        const all: i32 = l + r + a + b

        if (all === 256) {
          open[at] = eager
          this.whole[2 * j] = this.whole[2 * j + 1] === 0 ? i : Math.min(this.whole[2 * j], i)
          this.whole[2 * j + 1] = Math.max(this.whole[2 * j + 1], i + 1)
        } else if (space > 8 && all > 0 && this.allRims < rimSize) {
          const rim: i32 = this.allRims++

          this.rims[rim] = at
          this.rims[rim + leftOf] = l
          this.rims[rim + rightOf] = r
          this.rims[rim + aboveOf] = a
          this.rims[rim + belowOf] = b
          this.rims[rim + openOf] = all
          this.rims[rim + easeOf] = (112722 / (all > 16 ? all : 16)) | 0
          this.rims[rim + leastOf] = (86 * (space > 32 ? space : 32)) >> 6
        } else if (all > 0 && this.shores < rimSize) {
          this.shore[this.shores++] = at
        }
      }
    }
  }

  fill(perCell: number) {
    const gap: f32 = 1 / Math.sqrt(perCell)
    // The water is calmer the deeper it is.
    const calm: f32 = Math.exp(-gap / 8.4)
    const bezel = this.bezel
    const N: i32 = this.across
    const rows: i32 = this.down
    const midX: f32 = this.centerX / 512
    const midY: f32 = this.centerY / 512
    const top = new Float32Array(N + 1)
    const calmAt: f32 = this.standing

    for (let i: i32 = 0; i <= N; i++) {
      top[i] = calmAt + 3.2 * (this.random() - 0.5)
      this.surface[Math.min(N - 1, i)] = (calmAt | 0) << 9
    }

    for (let x: f32 = 1 + gap / 2; x < N - 1; x += gap) {
      const i: i32 = x | 0
      const f: f32 = x - i
      const level: f32 = top[i] + (top[i + 1] - top[i]) * f * f * (3 - 2 * f)
      let speed: f32 = 0.56 * k * Math.sqrt(calm)

      for (let y: f32 = level + gap / 2; y < rows - 1; y += gap, speed *= calm) {
        const px: f32 = x + (this.random() - 0.5) * 0.22 * gap
        const py: f32 = y + (this.random() - 0.5) * 0.22 * gap

        if (bezel.room(px - midX, py - midY, 0) < 0 || this.count >= capacity) {
          continue
        }

        this.x[this.count] = ((px * 512) | 0) - this.centerX
        this.y[this.count] = ((py * 512) | 0) - this.centerY
        this.u[this.count] = (speed * 512) | 0
        this.count++
      }
    }
  }

  // Punches the water down and outwards around a point of the 600-unit dial.
  strike(x: f32, y: f32, strength: f32) {
    const N: i32 = this.across
    const cx: f32 = x / S + 1.1667
    let cy: f32 = y / S + 1.1667
    let best: f32 = 1e6
    let hit: f32 = cx

    // A tap on dry glass strikes the nearest wetted part of the rim.
    for (let i: i32 = 1; i < N - 1; i++) {
      const level: f32 = this.surface[i] / 512

      if (level >= this.bottom[i] - 1) {
        continue
      }

      const away: f32 = cx - i
      const over: f32 = level > cy ? level - cy : 0
      const score: f32 = away * away + 0.18 * over * over

      if (score < best) {
        best = score
        hit = i
      }
    }

    const column: i32 = hit | 0
    const highest: f32 = this.surface[column] / 512 + 1.3

    cy = clamp(cy, highest, this.bottom[column] - 0.5)
    const skew: f32 = this.random() - 0.5
    const left: i32 = ((hit - 18) * 512) | 0
    const right: i32 = ((hit + 18) * 512) | 0
    const high: i32 = ((cy - 14) * 512) | 0
    const low: i32 = ((cy + 14) * 512) | 0

    for (let n: i32 = 0; n < this.count; n++) {
      const px: i32 = this.x[n] + this.centerX
      const py: i32 = this.y[n] + this.centerY

      if (px < left || px > right || py < high || py > low) {
        continue
      }

      const dx: f32 = px / 512 - hit
      const dy: f32 = py / 512 - cy
      const reach: f32 = dx * dx * -0.0253807 - dy * dy * 0.0290698
      const a: f32 = Math.exp(reach) * strength
      const spread: f32 = dx * dx * -0.1592357
      const crown: f32 = Math.exp(spread)
      const jx: f32 = (this.random() - 0.5) * 0.63
      const jy: f32 = (this.random() - 0.5) * 1.6
      const u: f32 = this.u[n] / 512 + a * (dx * 0.38 + k * (skew + jx))
      const v: f32 = this.v[n] / 512 + a * (k * (2.5 * crown - 1.9 + jy) + skew * dx * 0.12)
      const old: f32 = this.foam[n]
      const made: f32 = clamp(a * 2 * this.random(), 0, 1) * 1023

      this.u[n] = limit(u * 512) | 0
      this.v[n] = limit(v * 512) | 0
      this.foam[n] = made > old ? made | 0 : this.foam[n]
    }
  }

  step(tilt: f32, lift: f32, pace: f32) {
    this.pace = pace
    this.tick++
    if (this.native && oceanStep(this, tilt, lift) === 4) {
      return
    }

    const ease: f32 = 1 - Math.exp(pace * -0.0833816)

    this.swing = around(this.swing + pace * 0.045)
    this.swell = around(this.swell + pace * 0.03927)
    this.tilt += (tilt - this.tilt) * ease
    this.lift += (lift - this.lift) * ease
    this.force()
    // Longer steps push harder, which takes more sweeps to balance.
    const sweeps: i32 = Math.min(mostSweeps, (4.5 + pace * pace) | 0)

    this.scatter()
    this.solve(sweeps)
    this.skim()
    this.advect()
  }

  // Sums up one direction of the particles' velocities, from cell `row` on, and
  // their foam the second time. Each particle leaves its weight at the four
  // faces around it, in eighths of a cell each way, and with it that share of
  // its speed, as momentum / 32. The grid starts `left` and `up` of the middle.
  collect(speed: Int16Array, row: i32, left: i32, up: i32, foamy: boolean) {
    const N: i32 = this.across
    const cells: i32 = this.cells
    const { chip, count, sums, x, y } = this
    const beside: i32 = left & HIGH
    const above: i32 = up & HIGH
    // A cell is a pair: the weight, then the momentum.
    const below: i32 = N * 2

    flood(sums, row, cells, 0)
    for (let i: i32 = 0; i < count; i++) {
      const across: i32 = (x[i] + beside) >> 6
      const high: i32 = (y[i] + above) >> 6
      const r: i32 = across & 7
      const s: i32 = high & 7
      // The masks tell the compiler how large the numbers can be, which it
      // has to know to do this eight particles at a time.
      const at: i32 = (((high >> 3) * (N & 127) + (across >> 3)) & inside) * 2
      const w: i32 = speed[i]
      const last: i32 = r * s
      const ahead: i32 = r * 8 - last
      const under: i32 = s * 8 - last
      const first: i32 = 64 - r * 8 - under

      chip[at] = Math.max(LOW, Math.min(HIGH, chip[at] + first))
      chip[at + 1] = Math.max(
        LOW,
        Math.min(HIGH, chip[at + 1] + Math.max(LOW, Math.min(HIGH, (w * first + 16) >> 5))),
      )
      chip[at + 2] = Math.max(LOW, Math.min(HIGH, chip[at + 2] + ahead))
      chip[at + 3] = Math.max(
        LOW,
        Math.min(HIGH, chip[at + 3] + Math.max(LOW, Math.min(HIGH, (w * ahead + 16) >> 5))),
      )
      chip[at + below] = Math.max(LOW, Math.min(HIGH, chip[at + below] + under))
      chip[at + below + 1] = Math.max(
        LOW,
        Math.min(HIGH, chip[at + below + 1] + Math.max(LOW, Math.min(HIGH, (w * under + 16) >> 5))),
      )
      chip[at + below + 2] = Math.max(LOW, Math.min(HIGH, chip[at + below + 2] + last))
      chip[at + below + 3] = Math.max(
        LOW,
        Math.min(HIGH, chip[at + below + 3] + Math.max(LOW, Math.min(HIGH, (w * last + 16) >> 5))),
      )
    }

    if (foamy) {
      for (let n: i32 = 0; n < count; n += block) {
        this.aerate(n, count - n < block ? count - n : block)
      }
    }
  }

  // Shares out the foam of a block over the cells. Most of the water carries
  // none worth showing.
  aerate(from: i32, count: i32) {
    const N: i32 = this.across
    // Half a cell before the middle of the sea, less the cell before the grid.
    const left: i32 = this.centerX - 224
    const up: i32 = this.centerY - 224
    const { air, foam, foamy, lanes, picked, x, y } = this

    for (let i: i32 = 0; i < count; i++) {
      lanes[markOf + i] = foam[from + i] > 23 ? 1 : 0
    }

    const marked: i32 = this.pick((count + 1) >> 1)

    for (let m: i32 = 0; m < marked; m++) {
      const i: i32 = picked[m]

      if (i >= count) {
        continue
      }

      const n: i32 = (from + i) & inside
      const across: i32 = (x[n] + left) >> 6
      const down: i32 = (y[n] + up) >> 6
      const hr: i32 = across & 7
      const hs: i32 = down & 7
      const c: i32 = ((down >> 3) * (N & 127) + (across >> 3)) & inside
      const much: i32 = foam[n]
      const low: i32 = much * hs
      const high: i32 = much * 8 - low
      const ahead: i32 = high * hr
      const below: i32 = low * hr

      air[c] += high * 8 - ahead
      air[c + 1] += ahead
      air[c + (N & 127)] += low * 8 - below
      air[c + (N & 127) + 1] += below
      foamy[(down >> 3) & 127] = 1
    }
  }

  // Turns the sums into velocities and adds a force where there is water.
  average(face: Int16Array, base: Int16Array, force: i32, from: i32) {
    const cells: i32 = this.cells
    const { chip, share } = this
    const keep: i32 = this.keep

    for (let i: i32 = from; i < cells; i++) {
      const weight: i32 = chip[i * 2]
      const old: i32 = Math.max(
        LOW,
        Math.min(HIGH, (chip[i * 2 + 1] * share[weight & 2047] + 2048) >> 12),
      )

      face[i] = Math.max(LOW, Math.min(HIGH, old + (weight > 0 ? force : 0)))
      base[i] = Math.max(LOW, Math.min(HIGH, (old * keep + 255) >> 9))
    }
  }

  // The velocities at the faces, the water in each cell, and the foam.
  scatter() {
    const N: i32 = this.across
    const cells: i32 = this.cells
    const last: i32 = this.last
    const spareAt: i32 = this.spareAt
    const { air, chip, foamy, grid } = this
    // Nothing reads the rows above.
    const row: i32 = (this.top < 2 ? 0 : this.top - 2) * N
    // Particles read the shut faces around the round glass too, so the
    // outermost rows are turned into velocities as well.
    const first: i32 = (this.top < 2 ? 1 : this.top - 1) * N

    // Only the rows that held foam need clearing.
    for (let j: i32 = 0; j < this.down; j++) {
      if (foamy[j] !== 0) {
        foamy[j] = 0
        flood(air, j * N, (j + 2) * N, 0)
      }
    }

    // The faces across lie half a cell before the middles of the cells.
    const beside: i32 = this.centerX + 32
    const before: i32 = this.centerX - 224
    const above: i32 = this.centerY + 32
    const higher: i32 = this.centerY - 224

    this.collect(this.u, row, beside, higher, false)
    this.average(this.faceU, this.baseU, this.forceU, first)
    this.shove()
    // The last cell has none beside it.
    chip[spareAt] = 0
    for (let i: i32 = first; i < cells; i++) {
      grid[i] = Math.max(0, Math.min(HIGH, chip[i * 2] + chip[i * 2 + 2]))
    }

    this.collect(this.v, row, before, above, true)
    this.average(this.faceV, this.baseV, this.forceV, first)
    for (let i: i32 = first; i < last; i++) {
      grid[i] = (grid[i] + chip[i * 2] + chip[i * 2 + 2 * N]) >> 2
    }

    for (let i: i32 = last; i < cells; i++) {
      grid[i] = (grid[i] + chip[i * 2]) >> 2
    }

    this.shut()
  }

  // What pushes the water in this step.
  force() {
    const N: i32 = this.across
    const pace: f32 = this.pace
    const wander: f32 = this.sway.next(1.6 * pace, this)
    // The bowl sways about 25 times a minute by itself. Steady pushes close to
    // that build up waves, and the wandering part keeps them from repeating. All
    // of it is weak: the big waves are for a hand to make. Short steps swallow
    // more of a push this weak, so it is as strong in them as in long ones.
    const swing: f32 = Math.cos(this.swing)
    const swell: f32 = Math.cos(this.swell)
    const sway: f32 = 0.00735 * wander + 0.003 * swing + 0.0021 * swell
    const force: f32 = 4096 * k * pace
    const left: f32 = 0.65 + this.push.next(1.67 * pace, this)
    const right: f32 = 0.56 + this.pull.next(2.05 * pace, this)
    // Of the particle's own velocity 0.957 survives a tick; the rest is the
    // grid's.
    const lasting: f32 = Math.exp(pace * -0.0439519)

    this.forceU = (4096 * k * (this.tilt * 0.048 * pace + sway)) | 0
    this.forceV = (force * 0.086 * this.lift) | 0
    this.keep = (lasting * 512 + 0.5) | 0
    // In a tick, crowded cells lose 0.88 of what they hold too much. A longer
    // step must not push it out twice.
    const spread: f32 = 1 - Math.exp(pace * -2.1202635)

    this.crowd = ((63.636 * spread) / pace) | 0
    // A little less than a full cell, for the bowl to stand as high as it should.
    this.full = 248
    for (let i: i32 = 0; i < N; i++) {
      this.wind[i] =
        i * 512 < this.centerX ? (force * 0.085 * left) | 0 : -((force * 0.085 * right) | 0)
    }
  }

  // The bezel shoves the water near its surface, towards the middle.
  shove() {
    const N: i32 = this.across
    const { chip, faceU, ramp, wind } = this
    const first: i32 = this.top < 2 ? 1 : this.top - 1

    const from: i32 = this.shoveTop

    for (let j: i32 = first > from ? first : from; j < from + 20; j++) {
      const row: i32 = j * N
      const shore: i32 = this.chords[j - from]

      for (let i: i32 = 0; i < N; i++) {
        const near: i32 = Math.max(0, Math.min(HIGH, 256 - (((shore - ramp[i]) * 9) >> 6)))
        const push: i32 = Math.max(LOW, Math.min(HIGH, (wind[i] * near) >> 8))
        const more: i32 = chip[(row + i) * 2] > 0 ? push : 0

        faceU[row + i] = Math.max(LOW, Math.min(HIGH, faceU[row + i] + more))
      }
    }
  }

  // Nothing passes the outermost faces.
  shut() {
    const N: i32 = this.across
    const cells: i32 = this.cells
    const last: i32 = this.last
    const { faceU, faceV } = this
    const first: i32 = this.top < 2 ? 1 : this.top - 1

    for (let j: i32 = first; j < this.down; j++) {
      faceU[j * N + 1] = 0
      faceU[j * N + N - 1] = 0
    }

    if (first === 1) {
      wipe(faceV, N, 2 * N, 0)
    }

    wipe(faceV, last, cells, 0)
  }

  // Evens out what flows into the cells and out of them.
  solve(sweeps: i32) {
    const N: i32 = this.across
    const windowSize: i32 = this.windowSize
    const pressedAt: i32 = this.windowSize
    const first: i32 = this.top < 2 ? 1 : this.top - 1

    wipe(this.grid, this.empty, first * N, 0)
    this.empty = first * N
    wipe(this.chip, 0, 5 * windowSize, 0)

    // All of this goes over the same few arrays again and again, which are more
    // than the chip has room for. So a band of rows goes through every pass
    // before the next one starts. A pass that looks at the row below stays a row
    // behind the one before it, and every sweep does.
    const lag: i32 = 2 * sweeps + 1
    // Rows in hand: those that a pass still changes, and one above them.
    const rows: i32 = lag + 1 + band

    const all: i32 = this.down

    for (let row: i32 = first; row <= all + lag; row += band) {
      const top: i32 = row - lag - 1

      this.top0 = top * N
      this.fill0(rowAt(row, first, all), rowAt(row + band, first, all))
      this.measure(rowAt(row - 1, first, all), rowAt(row + band - 1, first, all))
      for (let n: i32 = 2; n <= lag; n++) {
        const from: i32 = rowAt(row - n, first, all)
        const to: i32 = rowAt(row + band - n, first, all)

        if (from < to && (n & 1) === 0) {
          this.sweep(this.press, this.pressed, this.wetRed, (from - top) * N, (to - top) * N)
          this.sweepRims(0, pressedAt, 0, from, to)
        } else if (from < to) {
          this.sweep(this.pressed, this.press, this.wetBlack, (from - top) * N, (to - top) * N)
          this.sweepRims(pressedAt, 0, all, from, to)
        }
      }

      this.release(rowAt(row - lag, first, all), rowAt(row + band - lag, first, all))
      this.settle(rowAt(row - lag - 1, first, all), rowAt(row + band - lag - 1, first, all))
      this.move(this.press, rows)
      this.move(this.pressed, rows)
      this.move(this.lack, rows)
      this.move(this.wetRed, rows)
      this.move(this.wetBlack, rows)
    }
  }

  // Makes room for the next band, a band at a time: no copy overlaps itself.
  move(array: Int16Array, rows: i32) {
    const N: i32 = this.across
    const kept: i32 = (rows - band) * N

    for (let to: i32 = 0; to < kept; to += band * N) {
      const from: i32 = to + band * N
      const some: i32 = kept - to < band * N ? kept - to : band * N

      for (let i: i32 = 0; i < some; i++) {
        array[to + i] = array[from + i]
      }
    }

    wipe(array, kept, rows * N, 0)
  }

  // Which cells of rows `from` to `to` hold water, and a first guess at the
  // pressure.
  fill0(from: i32, to: i32) {
    const N: i32 = this.across

    if (from >= to) {
      return
    }

    const { grid, openBlack, openRed, press, wetBlack, wetRed } = this
    const push: i32 = this.forceV >> fine
    const top: i32 = this.top0
    const start: i32 = from * N - top
    const end: i32 = to * N - top

    for (let i: i32 = start; i < end; i++) {
      const wet: i32 = grid[top + i]

      wetRed[i] = wet > 86 ? openRed[top + i] : 0
      wetBlack[i] = wet > 86 ? openBlack[top + i] : 0
    }

    // The weight of the water above is most of the pressure there will be.
    for (let i: i32 = start; i < end; i++) {
      press[i] = grid[top + i] > 86 ? Math.max(LOW, Math.min(HIGH, press[i - N] - push)) : 0
    }
  }

  // What is out of balance in rows `from` to `to`. Crowded cells push outwards.
  measure(from: i32, to: i32) {
    const N: i32 = this.across

    if (from >= to) {
      return
    }

    const { faceU, faceV, lack, press, shore, shoreRows } = this
    const spare = this.pressed
    const mass = this.grid
    const crowd: i32 = this.crowd
    const full: i32 = this.full
    const top: i32 = this.top0
    const start: i32 = from * N - top
    const end: i32 = to * N - top

    const all: i32 = this.down

    for (let colour: i32 = 0; colour <= all; colour += all) {
      const past: i32 = shoreRows[colour + Math.min(to, all - 1)]

      for (let n: i32 = shoreRows[colour + from]; n < past; n++) {
        press[shore[n] - top] = 0
      }
    }

    for (let i: i32 = start; i < end; i++) {
      const more: i32 = Math.max(LOW, Math.min(HIGH, mass[top + i] - full))
      const over: i32 = Math.max(LOW, Math.min(HIGH, (more * crowd) >> 2))
      const around: i32 = Math.min(
        Math.min(mass[top + i - 1], mass[top + i + 1]),
        Math.min(mass[top + i - N], mass[top + i + N]),
      )

      // Thin water draws in, unless there is air beside it.
      spare[i] = around > 128 ? over : Math.max(0, over)
    }

    for (let i: i32 = start; i < end; i++) {
      lack[i] = Math.max(
        LOW,
        Math.min(
          HIGH,
          (faceU[top + i + 1] - faceU[top + i] + faceV[top + i + N] - faceV[top + i] - spare[i]) >>
            fine,
        ),
      )
    }

    this.measureRims(from, to, 0)
    this.measureRims(from, to, all)
  }

  // The same for the cells the glass cuts.
  measureRims(from: i32, to: i32, colour: i32) {
    const N: i32 = this.across
    const lackAt: i32 = 2 * this.windowSize
    const { chip, faceU, faceV, faceX, faceY, rims, room, wetRims } = this
    const mass = this.grid
    const crowd: i32 = this.crowd
    const full: i32 = this.full
    const lowest: i32 = this.down - 1
    const past: i32 = this.rimRows[colour + Math.min(to, lowest)]
    const lack: i32 = lackAt - this.top0

    for (let n: i32 = this.rimRows[colour + from]; n < past; n++) {
      const rim: i32 = n & anyRim
      const at: i32 = rims[rim] & inside
      const wet: boolean = mass[at] > rims[rim + leastOf]

      wetRims[rim] = wet ? 1 : 0
      if (wet) {
        const over: i32 = mass[at] - ((room[at] * full) >> 6)
        const flow: i32 =
          faceX[at + 1] * faceU[at + 1] -
          faceX[at] * faceU[at] +
          faceY[at + (N & 127)] * faceV[at + (N & 127)] -
          faceY[at] * faceV[at]
        const all: i32 = ((flow >> 6) - (over > 0 ? (over * crowd) >> 2 : 0)) >> fine

        chip[(lack + at) & 16383] = all > HIGH ? HIGH : all < LOW ? LOW : all
      }
    }
  }

  // One colour gives way, and the other one is copied.
  sweep(old: Int16Array, now: Int16Array, wet: Int16Array, from: i32, end: i32) {
    const N: i32 = this.across
    const lack = this.lack

    for (let i: i32 = from; i < end; i++) {
      const here: i32 = old[i]
      const off: i32 = Math.max(
        LOW,
        Math.min(
          HIGH,
          (old[i - 1] + old[i + 1] + old[i - N] + old[i + N] - here * 4 + lack[i] + 2) >> 2,
        ),
      )

      now[i] = Math.max(LOW, Math.min(HIGH, here + ((off * wet[i]) >> 14)))
    }
  }

  // What lies beside a cell is of the other colour, which holds still. The
  // pressures there are at `old` in the chip, and the new ones go to `now`.
  sweepRims(old: i32, now: i32, colour: i32, from: i32, to: i32) {
    const N: i32 = this.across
    const lackAt: i32 = 2 * this.windowSize
    const { chip, rimRows, rims, wetRims } = this
    const lowest: i32 = this.down - 1
    const past: i32 = rimRows[colour + Math.min(to, lowest)]
    const top: i32 = this.top0
    const above: i32 = old - top - N
    const place: i32 = now - top
    const lack: i32 = lackAt - top

    for (let n: i32 = rimRows[colour + from]; n < past; n++) {
      const rim: i32 = n & anyRim

      if (wetRims[rim] === 0) {
        continue
      }

      const at: i32 = rims[rim]
      const a: i32 = (above + at) & 16383
      const here: i32 = chip[a + (N & 127)]
      const off: i32 =
        rims[rim + leftOf] * chip[a + (N & 127) - 1] +
        rims[rim + rightOf] * chip[a + (N & 127) + 1] +
        rims[rim + aboveOf] * chip[a] +
        rims[rim + belowOf] * chip[a + ((2 * N) & 254)] -
        rims[rim + openOf] * here +
        chip[(lack + at) & 16383] * 64
      const next: i32 = here + (((off >> 6) * rims[rim + easeOf]) >> 10)

      chip[(place + at) & 16383] = Math.max(LOW, Math.min(HIGH, next))
    }
  }

  // The pressure moves the water through the faces that are open.
  release(from: i32, to: i32) {
    const N: i32 = this.across

    if (from >= to) {
      return
    }

    const { faceU, faceV, faceX, faceY, press } = this
    const top: i32 = this.top0
    const start: i32 = from * N - top
    const end: i32 = to * N - top

    for (let i: i32 = start; i < end; i++) {
      const step: i32 = Math.max(LOW, Math.min(HIGH, press[i] - press[i - 1]))
      const push: i32 = Math.max(LOW, Math.min(HIGH, (step * faceX[top + i]) >> (6 - fine)))

      faceU[top + i] = Math.max(LOW, Math.min(HIGH, faceU[top + i] + push))
    }

    for (let i: i32 = start; i < end; i++) {
      const step: i32 = Math.max(LOW, Math.min(HIGH, press[i] - press[i - N]))
      const push: i32 = Math.max(LOW, Math.min(HIGH, (step * faceY[top + i]) >> (6 - fine)))

      faceV[top + i] = Math.max(LOW, Math.min(HIGH, faceV[top + i] + push))
    }
  }

  // How fast the water in each cell moves.
  settle(from: i32, to: i32) {
    const N: i32 = this.across
    const driftX: i32 = this.driftX
    const driftY: i32 = this.driftY

    if (from >= to) {
      return
    }

    const { faceU, faceV, grid } = this
    const end: i32 = to * N

    for (let i: i32 = from * N; i < end; i++) {
      grid[driftX + i] = (faceU[i] + faceU[i + 1]) >> 1
      grid[driftY + i] = (faceV[i] + faceV[i + N]) >> 1
    }
  }

  // Finds the surface.
  skim() {
    const N: i32 = this.across
    const mass = this.grid
    const surface = this.surface
    const calm: f32 = 1 - Math.exp(this.pace * -0.1278334)
    const ease: i32 = (calm * 256) | 0

    for (let i: i32 = 1; i < N - 1; i++) {
      const bed: i32 = this.bottom[i]
      const near: i32 = (surface[i] >> 9) + 3
      let y: i32 = near < bed ? near : bed

      // From where it was: thin spots open and close in the depth.
      while (y < bed && mass[(y * N + i) & inside] <= 70) {
        y++
      }

      if (mass[(y * N + i) & inside] <= 70) {
        surface[i] = bed << 9
        continue
      }

      while (y > 3 && mass[(y * N + i) & inside] > 70) {
        y--
      }

      surface[i] += ((((y + 1) << 9) - surface[i]) * ease) >> 8
    }
  }

  // What a particle at each face gains, both directions, for all to look up.
  gains() {
    const cells: i32 = this.cells
    const { baseU, baseV, chip, faceU, faceV } = this
    const first: i32 = this.empty

    wipe(chip, 0, first, 0)
    wipe(chip, cells, cells + first, 0)
    for (let i: i32 = first; i < cells; i++) {
      chip[i] = Math.max(LOW, Math.min(HIGH, faceU[i] - baseU[i]))
    }

    for (let i: i32 = first; i < cells; i++) {
      chip[cells + i] = Math.max(LOW, Math.min(HIGH, faceV[i] - baseV[i]))
    }
  }

  // Moves on one direction of the velocities, whose gains start `at`: each
  // particle keeps its own and gains what the four faces around it did. The
  // grid starts `left` and `up` of the middle.
  quicken(speed: Int16Array, at: i32, n: i32, count: i32, left: i32, up: i32) {
    const N: i32 = this.across
    const { chip, x, y } = this
    const keep: i32 = this.keep
    const beside: i32 = left & HIGH
    const above: i32 = up & HIGH

    for (let i: i32 = 0; i < count; i++) {
      const across: i32 = (x[n + i] + beside) >> 6
      const high: i32 = (y[n + i] + above) >> 6
      const r: i32 = across & 7
      const s: i32 = high & 7
      const cell: i32 = ((high >> 3) * (N & 127) + (across >> 3)) & inside
      const last: i32 = r * s
      const ahead: i32 = r * 8 - last
      const under: i32 = s * 8 - last
      const first: i32 = 64 - r * 8 - under

      speed[n + i] = Math.max(
        LOW,
        Math.min(
          HIGH,
          (speed[n + i] * keep +
            chip[at + cell] * first +
            chip[at + cell + 1] * ahead +
            chip[at + cell + N] * under +
            chip[at + cell + N + 1] * last +
            256) >>
            9,
        ),
      )
    }
  }

  // How deep each particle is, and how fast its foam goes down there.
  fade(n: i32, count: i32, fading: i32) {
    const { foam, lanes, skin, x, y } = this
    const middle: i32 = this.centerX

    for (let i: i32 = 0; i < count; i++) {
      const deep: i32 = Math.max(
        LOW,
        Math.min(HIGH, y[n + i] - skin[((x[n + i] + middle) >> 9) & 127]),
      )
      const rate: i32 = Math.max(0, Math.min(77, ((deep - 331) * 17) >> 9)) + 29
      const much: i32 = foam[n + i] & 1023

      lanes[depthOf + i] = deep
      lanes[markOf + i] = deep < 1325 ? 1 : 0
      foam[n + i] = much - ((much * ((rate * fading) >> 8) + 512) >> 10)
    }
  }

  // The water close to the surface takes in air, and the numerals, which stand
  // in it, throw it upwards. For the `marked` particles listed of the block at
  // `n`: a few hundred in a step, so all it needs is at hand before the first.
  splash(n: i32, some: i32, marked: i32) {
    const { foam, grid, lanes, picked, u, v, wall, x, y } = this
    const N: i32 = this.across
    const centerX: i32 = this.centerX
    const centerY: i32 = this.centerY
    const wallTop: i32 = this.wallTop
    const wallRows: i32 = this.wallRows

    for (let m: i32 = 0; m < marked; m++) {
      const i: i32 = picked[m]

      if (i >= some) {
        continue
      }

      const at: i32 = n + i
      const d: i32 = lanes[depthOf + i]
      const px: i32 = x[at] + centerX
      const py: i32 = y[at] + centerY
      let du: i32 = u[at]
      let dv: i32 = v[at]
      let air: i32 = foam[at]
      // Fast water at the surface entrains air. Waves on this grid carry it a
      // fifth slower than on the finer one of the prototype: 0.16 of a cell
      // squared does here what 0.26 did there, and what is above counts for
      // more.
      const speed: i32 = du * du + dv * dv

      if (d < 994 && speed > 17600) {
        const made: i32 = (((speed - 17600) >> 7) * 13) >> 3

        air = made > air ? made : air
      }

      const line: i32 = (((py - 683) * 3) >> 9) - wallTop

      if (line >= 0 && line < wallRows) {
        const c: i32 = line * 256 + (((px - 683) * 3) >> 9)

        if (wall[c] > 128) {
          const edge: i32 = wall[c + 2] - wall[c - 2]

          if (edge * du > 0) {
            dv -= ((du < 0 ? -du : du) * 37) >> 6
            du = (du * -12) >> 6
            air += (speed * 5) >> 9
            u[at] = du
            v[at] = dv
          }
        }
      }

      if (d < 0 && grid[((py >> 9) * N + (px >> 9)) & inside] < 88) {
        air = 1023
      }

      foam[at] = air > 1023 ? 1023 : air
    }
  }

  slide(along: Int16Array, speed: Int16Array, n: i32, count: i32, ticks: i32) {
    for (let i: i32 = 0; i < count; i++) {
      const pace: i32 = Math.max(-1023, Math.min(1023, speed[n + i]))

      speed[n + i] = pace
      along[n + i] = Math.max(LOW, Math.min(HIGH, along[n + i] + ((pace * ticks) >> 8)))
    }
  }

  // Lists the particles of a block that are marked and returns how many. Few
  // are, so two at a time are asked.
  pick(pairs: i32): i32 {
    const { picked, words } = this
    let marked: i32 = 0

    for (let pair: i32 = 0; pair < pairs; pair++) {
      const both: i32 = words[512 + pair]

      if (both !== 0) {
        picked[marked & 255] = pair * 2
        marked += both & 1
        picked[marked & 255] = pair * 2 + 1
        marked += both >> 16
      }
    }

    return marked
  }

  // Marks those that are near the surface or may be past the glass, and keeps
  // the highest of them all.
  reach(n: i32, count: i32) {
    const { lanes, x, y } = this

    for (let i: i32 = 0; i < count; i++) {
      lanes[highOf + i] = Math.min(lanes[highOf + i], y[n + i])
    }

    const { brink, coreX, coreY } = this

    for (let i: i32 = 0; i < count; i++) {
      const px: i32 = x[n + i]
      const py: i32 = y[n + i]
      // From the box that the corners are drawn around.
      const ox: i32 = (px - Math.max(-coreX, Math.min(coreX, px))) >> 2
      const oy: i32 = (py - Math.max(-coreY, Math.min(coreY, py))) >> 2
      const near: i32 = lanes[depthOf + i] < 1325 ? 1 : 0

      lanes[markOf + i] = Math.min(HIGH, (ox * ox + oy * oy) >> 10) > brink ? 1 : near
    }
  }

  // Takes away the outward momentum only, so water runs along the glass, and
  // lists what has left the water, after the `flights` listed already. For the
  // `marked` particles listed of the block at `n`. Returns how many fly now.
  turn(n: i32, some: i32, marked: i32, flights: i32): i32 {
    const { flying, foam, grid, lanes, picked, skin, u, v, x, y } = this
    const N: i32 = this.across
    const centerX: i32 = this.centerX
    const centerY: i32 = this.centerY
    const coreX: i32 = this.coreX
    const coreY: i32 = this.coreY
    const westX: i32 = -coreX
    const northY: i32 = -coreY
    const radius: i32 = this.radius
    const reach: i32 = radius * radius
    const perRadius: f32 = this.perRadius

    for (let m: i32 = 0; m < marked; m++) {
      const i: i32 = picked[m]

      if (i >= some) {
        continue
      }

      const at: i32 = n + i
      const d: i32 = lanes[depthOf + i]
      const sx: i32 = x[at]
      const sy: i32 = y[at]
      // The nearest place in the box that the corners are drawn around: the
      // glass is one radius from there.
      const boxX: i32 = sx < westX ? westX : sx > coreX ? coreX : sx
      const boxY: i32 = sy < northY ? northY : sy > coreY ? coreY : sy
      const px: i32 = sx - boxX
      const py: i32 = sy - boxY
      const squared: i32 = px * px + py * py

      if (squared > reach) {
        const du: f32 = u[at]
        const dv: f32 = v[at]
        const ox: f32 = px
        const oy: f32 = py
        // It is never far past the glass, so two steps of Newton's method find
        // one over the length, starting from the radius.
        const wide: f32 = squared
        const guess: f32 = (wide * perRadius + radius) * 0.5
        const rough: f32 = perRadius * (2 - guess * perRadius)
        const off: f32 = wide * rough * rough
        const each: f32 = rough * (1.5 - off * 0.5)
        const far: f32 = wide * each
        const nx: f32 = ox * each
        const ny: f32 = oy * each
        const push: f32 = du * nx + dv * ny
        const outward: f32 = push < 0 ? 0 : push
        const over: f32 = 0.32 * (far - radius)
        const inset: f32 = radius - (over > 307 ? 307 : over)

        x[at] = (nx * inset + boxX) | 0
        y[at] = (ny * inset + boxY) | 0
        u[at] = (du - 1.22 * outward * nx) | 0
        v[at] = (dv - 1.22 * outward * ny) | 0
        if (d < 1657) {
          const made: i32 = (outward * 2.2) | 0
          const air: i32 = foam[at]

          foam[at] = made > 1023 ? 1023 : made > air ? made : air
        }
      }

      if (d < 1100 && flights < 256) {
        const column: i32 = (x[at] + centerX) >> 9
        const row: i32 = y[at]

        if (row < skin[column & 127] && grid[(((row + centerY) >> 9) * N + column) & inside] < 93) {
          flying[flights++] = at
        }
      }
    }

    return flights
  }

  advect() {
    const N: i32 = this.across
    const cells: i32 = this.cells
    const { lanes, skin, surface, x, y } = this
    const count = this.count
    const pace: f32 = this.pace
    const ticks: i32 = (pace * 256) | 0
    // Longer steps carry less foam down, so what there is has to last.
    const fading: i32 = (pace * (1.3 - 0.3 * pace) * 256) | 0
    let flights: i32 = 0
    let top: i32 = HIGH

    // The faces across lie half a cell before the middles of the cells.
    const centerX: i32 = this.centerX
    const centerY: i32 = this.centerY
    const beside: i32 = centerX + 32
    const before: i32 = centerX - 224
    const above: i32 = centerY + 32
    const higher: i32 = centerY - 224

    this.gains()
    wipe(lanes, highOf, highOf + block, HIGH)
    for (let i: i32 = 0; i < N; i++) {
      skin[i] = surface[i] - centerY
    }

    for (let n: i32 = 0; n < count; n += block) {
      const some: i32 = count - n < block ? count - n : block
      const pairs: i32 = (some + 1) >> 1

      this.quicken(this.u, 0, n, some, beside, higher)
      this.quicken(this.v, cells, n, some, before, above)
      this.fade(n, some, fading)
      this.splash(n, some, this.pick(pairs))
      this.slide(x, this.u, n, some, ticks)
      this.slide(y, this.v, n, some, ticks)
      this.reach(n, some)
      flights = this.turn(n, some, this.pick(pairs), flights)
    }

    for (let i: i32 = 0; i < block; i++) {
      top = lanes[highOf + i] < top ? lanes[highOf + i] : top
    }

    this.flights = flights
    top = (top + this.centerY) >> 9
    this.top = top < 3 ? 2 : top - 1
  }

  // Everything the picture needs, sampled at the cell centres. `bytes` is the
  // frame seen as bytes.
  optics(frame: Int32Array, bytes: Uint8Array) {
    if (this.native && oceanOptics(this, frame) === 4) {
      this.dry = this.top

      return
    }

    this.turnOver()
    this.densities()
    this.distances()
    this.fields(frame, bytes)
    this.light(bytes)
    this.spray(frame)
    this.bubbles(frame)
    this.dry = this.top
    this.sail()
    frame[0] = this.top
    const turn: f32 = this.cycle * 0.1427997
    const swing: f32 = Math.cos(turn)

    frame[1] = (64.5 - 64 * swing) | 0
    frame[2] = this.offset0
    frame[3] = this.offset1
    frame[4] = (this.boatX * 256) | 0
    frame[5] = (this.boatY * 256) | 0
    frame[6] = (this.roll * 65536) | 0
    frame[7] = this.drops
    frame[8] = this.pearls
    frame[9] = this.tick
  }

  densities() {
    const N: i32 = this.across
    const cells: i32 = this.cells
    const last: i32 = this.last
    const densityAt: i32 = this.densityAt
    const shareAt: i32 = this.shareAt
    const { chip, grid, hollow } = this
    const from: i32 = this.top * N
    // How far down the open air may have come since the last step, and by how
    // much water further down may thin out: it can tear between two steps, and
    // the hole would be there all at once.
    const reach: i32 = (this.pace * 16 + 8) | 0
    const ease: i32 = (this.pace * 8) | 0

    // The rows above those were clear in the last picture, and still are.
    wipe(grid, densityAt + this.dry * N, densityAt + from, 0)
    // Density from the mass, half of it from the neighbours'.
    for (let i: i32 = from; i < last; i++) {
      const all: i32 = Math.max(
        0,
        Math.min(HIGH, grid[i] * 4 + grid[i - 1] + grid[i + 1] + grid[i - N] + grid[i + N]),
      )

      chip[cells + i] = Math.max(0, Math.min(255, (all * grid[shareAt + i]) >> 16))
    }

    // Marks the air with how deep it lay, less that reach: with 1 where it was
    // open, or as good as open, before.
    for (let i: i32 = from; i < last; i++) {
      const now: i32 = chip[cells + i]
      const deep: i32 = grid[depthAt + i]
      const old: i32 = grid[densityAt + i]
      const lower: i32 = Math.max(LOW, Math.min(HIGH, old - ease))
      const upper: i32 = Math.max(LOW, Math.min(HIGH, old + ease))
      const eased: i32 = Math.max(lower, Math.min(upper, now))
      const under: i32 = Math.max(1, Math.min(HIGH, deep - reach))
      const open: i32 = now < thin ? hollow[i] : 0

      chip[i] = open > 0 ? under : 0
      grid[densityAt + i] = deep > reach ? eased : now
    }
  }

  // Distance to the open air, 16 to a cell.
  distances() {
    const N: i32 = this.across
    const last: i32 = this.last
    const grid = this.grid
    const from: i32 = this.top * N
    const beside = this.chip

    this.findAir()
    // Sideways first, as far as three cells.
    for (let i: i32 = from; i < last; i++) {
      const near: i32 = Math.min(HIGH, Math.min(grid[depthAt + i - 1], grid[depthAt + i + 1]) + 16)
      const next: i32 = Math.min(HIGH, Math.min(grid[depthAt + i - 2], grid[depthAt + i + 2]) + 32)
      const far: i32 = Math.min(HIGH, Math.min(grid[depthAt + i - 3], grid[depthAt + i + 3]) + 48)

      beside[i] = Math.min(Math.min(grid[depthAt + i], near), Math.min(next, far))
    }

    // Then down from row to row, and back up below a breaking crest.
    for (let i: i32 = from; i < last; i++) {
      const above: i32 = Math.min(HIGH, grid[depthAt + i - N] + 16)
      const across: i32 = Math.min(
        HIGH,
        Math.min(grid[depthAt + i - N - 1], grid[depthAt + i - N + 1]) + 23,
      )

      grid[depthAt + i] = Math.min(Math.min(beside[i], above), across)
    }

    for (let j: i32 = this.down - 3; j >= this.top; j--) {
      const row: i32 = depthAt + j * N
      const end: i32 = row + N

      for (let i: i32 = row; i < end; i++) {
        const below: i32 = Math.min(HIGH, grid[i + N] + 16)
        const across: i32 = Math.min(HIGH, Math.min(grid[i + N + 1], grid[i + N - 1]) + 23)

        grid[i] = Math.min(Math.min(grid[i], below), across)
      }
    }
  }

  // Sets the depth to 0 in the air and to 1600 in the water. Only air connected
  // to the sky counts: a narrow pocket under a breaking crest lets no light in.
  findAir() {
    const N: i32 = this.across
    const cells: i32 = this.cells
    const last: i32 = this.last
    const { closed, grid } = this
    const airy = this.chip
    const top: i32 = this.top
    let found: i32 = 1

    wipe(grid, depthAt + this.dry * N, depthAt + top * N, 0)
    wipe(grid, depthAt + top * N, depthAt + cells, 1600)
    closed.fill(0)
    // Down to where there is only water, but not just that of a crest.
    const rows: i32 = this.down

    for (let j: i32 = top; j < rows - 1 && (found !== 0 || j <= rows >> 1); j++) {
      found = this.open(j, -N)
      closed[j] = found >> 1
    }

    // Air under an overhang is reached from below.
    for (let j: i32 = rows - 2; j >= top; j--) {
      if (closed[j] !== 0) {
        this.open(j, N)
      }
    }

    // A pocket that has just grown wide lights up over a few steps.
    for (let i: i32 = top * N; i < last; i++) {
      grid[depthAt + i] = grid[depthAt + i] === 0 ? Math.max(0, airy[i] - 1) : 1600
    }
  }

  // Opens the air of a row that was open before, that is wide, or that the row
  // `by` away leads to, and what lies beside that. Returns 1 for any, and 2 more
  // if some stays shut.
  open(j: i32, by: i32): i32 {
    const N: i32 = this.across
    const grid = this.grid
    const airy = this.chip
    const from: i32 = j * N + this.lefts[j]
    const to: i32 = j * N + this.rights[j]
    let left: i32 = 1
    let across: i32 = 0
    let found: i32 = 0

    for (let at: i32 = from; at < to; at++) {
      if (airy[at] === 0) {
        left = 1
        across = 0
        continue
      }

      across++
      if (
        left === 0 ||
        airy[at] === 1 ||
        across === wide ||
        grid[depthAt + at + by] === 0 ||
        grid[depthAt + at] === 0
      ) {
        left = 0
        found = 1
        grid[depthAt + at] = 0
      }
    }

    left = 1
    for (let at: i32 = to - 1; at >= from; at--) {
      if (grid[depthAt + at] === 0) {
        left = 0
      } else if (airy[at] === 0) {
        left = 1
      } else if (left === 0) {
        grid[depthAt + at] = 0
      } else {
        found |= 2
      }
    }

    return found
  }

  fields(frame: Int32Array, bytes: Uint8Array) {
    const N: i32 = this.across
    const cells: i32 = this.cells
    const last: i32 = this.last
    const driftX: i32 = this.driftX
    const driftY: i32 = this.driftY
    const memory = this.memory
    const top: i32 = this.top
    const ticks: i32 = (this.pace * 256) | 0
    // The second order of a loss that sets in several times.
    const again: i32 = (this.pace * (this.pace - 1) * 128) | 0
    const pull: i32 = (this.pace * 21) | 0
    // What is rounded off goes up in some steps and down in others, so that slow
    // water carries the ripples along too: 0, 8, 4, 12, 2 and so on, of 16.
    const turn: i32 = this.tick
    const mirrored: i32 = (turn & 1) * 8 + (turn & 2) * 2 + ((turn & 4) >> 1) + ((turn & 8) >> 3)
    const odds: i32 = mirrored * 256 + 128

    for (let wear: i32 = 0; wear < 119; wear++) {
      memory[wear] = 256 - ((wear * ticks) >> 8) + ((wear * wear * again) >> 16)
    }

    // The two rows above the water may hold an older frame.
    for (let n: i32 = 0; n < carried; n++) {
      const at: i32 = cellsAt + n * (cells >> 2)

      flood(frame, at + (top - 2) * (N >> 2), at + top * (N >> 2), 0)
    }

    const lit: i32 = this.layout.plane(lightPlane) >> 2
    const shaft: i32 = this.shaft >> 2

    flood(frame, lit + (top - 2) * shaft, lit + top * shaft, 0)
    this.measureGas(top)
    let edge: i32 = 0

    // A few rows at a time, so that what they hand on stays in the cache.
    const lowest: i32 = this.down - 1

    for (let row: i32 = top; row < lowest; row += band) {
      const from: i32 = row * N
      const count: i32 = Math.min(band * N, last - from)

      this.shift(bytes, this.layout.plane(5), 1, driftX, driftY, from, count, leanX, shearX)
      this.shift(bytes, this.layout.plane(7), N, driftY, driftX, from, count, leanY, shearY)
      this.churn(bytes, from, count)
      for (let n: i32 = 0; n < 4; n++) {
        const along: i32 = (n & 1) === 0 ? driftX : driftY

        this.follow(
          bytes,
          n * cells + from,
          along + from,
          this.layout.plane(n + 1) + from,
          -pull,
          odds,
          count,
        )
      }

      // A cell at the rim takes after one up to four rows further down.
      edge = this.carry(bytes, edge, row + band < lowest ? from + band * N : cells)
    }
  }

  // Two overlapping records of where the water came from. Each is wiped
  // while the other one shows, so the pattern stretches but never resets.
  turnOver() {
    const cells: i32 = this.cells
    const before: f32 = this.cycle

    this.cycle += this.pace
    if (this.cycle >= 44) {
      this.cycle -= 44
      this.restart(0)
      this.offset0 = this.shuffle()
    } else if (before < 22 && this.cycle >= 22) {
      this.restart(cells * 2)
      this.offset1 = this.shuffle()
    }
  }

  restart(from: i32) {
    const cells: i32 = this.cells
    const tracks = this.tracks

    for (let i: i32 = from; i < from + cells * 2; i++) {
      tracks[i] = 128
    }
  }

  measureGas(top: i32) {
    const N: i32 = this.across
    const { air, foamy, gas, gassy, grid } = this

    const lowest: i32 = this.down - 1

    for (let j: i32 = top; j < lowest; j++) {
      const row: i32 = j * N

      if (foamy[j] !== 0 || foamy[j - 1] !== 0) {
        gassy[j] = 1
        const end: i32 = row + N

        wipe(gas, row, end, 0)
        for (let at: i32 = row; at < end; at++) {
          const foam: i32 = air[at]

          if (foam > 0) {
            const parts: i32 = grid[at]
            const much: i32 = (foam / (parts < 32 ? 32 : parts)) >> 2

            gas[at] = much > 255 ? 255 : much
          }
        }
      } else if (gassy[j] !== 0) {
        gassy[j] = 0
        wipe(gas, row, row + N, 0)
      }
    }
  }

  // The slope of the depth and the shear, between neighbours `by` apart.
  // Together they are how far what lies behind is shifted, in 1/8 sample.
  shift(
    bytes: Uint8Array,
    to: i32,
    by: i32,
    along: i32,
    across: i32,
    from: i32,
    count: i32,
    lean: i32,
    shear: i32,
  ) {
    const { grid, lanes, steep } = this
    const deep: i32 = depthAt + from
    const over: i32 = across + from
    const flow: i32 = along + from
    const out: i32 = to + from

    for (let i: i32 = 0; i < count; i++) {
      lanes[lean + i] = Math.max(LOW, Math.min(HIGH, grid[deep + i + by] - grid[deep + i - by]))
      lanes[shear + i] = Math.max(-HIGH, Math.min(HIGH, grid[over + i + by] - grid[over + i - by]))
    }

    for (let i: i32 = 0; i < count; i++) {
      const slope: i32 = lanes[lean + i]
      const turn: i32 = Math.max(-HIGH, lanes[shear + i])
      const far: i32 = Math.max(
        -127,
        Math.min(
          127,
          (slope * steep[grid[deep + i] & 2047] + turn * 48 + grid[flow + i] * 116) >> 14,
        ),
      )

      bytes[out + i] = far + 128
      lanes[lean + i] = Math.abs(far)
      lanes[shear + i] = Math.abs(turn)
    }
  }

  // Gas, density, how churned the water is, how deep, and how fast it wears the
  // patterns down.
  churn(bytes: Uint8Array, from: i32, count: i32) {
    const densityAt: i32 = this.densityAt
    const { gas, grid, lanes, memory } = this
    const gasses: i32 = this.layout.plane(0) + from
    const densities: i32 = this.layout.plane(6) + from
    const churned: i32 = this.layout.plane(8) + from
    const depths: i32 = this.layout.plane(9) + from
    const dense: i32 = densityAt + from
    const below: i32 = depthAt + from

    for (let i: i32 = 0; i < count; i++) {
      const much: i32 = gas[from + i]

      bytes[gasses + i] = much & 255
      bytes[churned + i] = Math.max(
        0,
        Math.min(255, lanes[leanX + i] * 11 + lanes[leanY + i] * 7 + much * 2),
      )
    }

    for (let i: i32 = 0; i < count; i++) {
      bytes[densities + i] = grid[dense + i] & 255
      // In units of 1.78 on the dial, as `Shade` reads them, less the way from
      // a cell's edge to its centre.
      bytes[depths + i] = Math.max(0, Math.min(255, (grid[below + i] * 35 - 101) >> 7))
    }

    for (let i: i32 = 0; i < count; i++) {
      const deep: i32 = Math.min(30, (grid[below + i] * 11) >> 6)
      const wear: i32 = Math.min(
        109,
        (lanes[shearX + i] * 46 + lanes[shearY + i] * 46 + deep * 4096) >> 12,
      )

      lanes[leanX + i] = memory[(wear + 9) & 127]
    }
  }

  // Where the water of one pattern came from, in one direction.
  follow(bytes: Uint8Array, track: i32, along: i32, to: i32, pull: i32, odds: i32, count: i32) {
    const { grid, lanes, tracks } = this

    for (let i: i32 = 0; i < count; i++) {
      const keep: i32 = lanes[leanX + i] & 511
      const from: i32 = (tracks[track + i] - 128) * 16
      const now: i32 =
        Math.max(-127, Math.min(127, (from * keep + grid[along + i] * pull + odds) >> 12)) + 128

      tracks[track + i] = now
      bytes[to + i] = now
    }
  }

  // Carries the water out to the glass, where cells are partly outside it, from
  // the pair `n` on as far as both cells are known. Returns the first one left.
  carry(bytes: Uint8Array, n: i32, known: i32): i32 {
    const N: i32 = this.across
    const cells: i32 = this.cells
    const edge = this.edge
    const start: i32 = this.layout.plane(0)
    const first: i32 = this.top * N

    while (n < this.edges) {
      const pair: i32 = edge[n]
      const to: i32 = pair >> 16
      const from: i32 = pair & 65535

      if (to >= known || from >= known) {
        break
      }

      if (to >= first - 2 * N && from >= first) {
        for (let at: i32 = start; at < start + carried * cells; at += cells) {
          bytes[at + to] = bytes[at + from]
        }
      }

      n++
    }

    return n
  }

  // Sunlight runs straight below the surface. Neighbouring rays that converge
  // brighten the water below a crest.
  light(bytes: Uint8Array) {
    const N: i32 = this.across
    const shaftWidth: i32 = this.shaft
    const { chip, kernel, leans, slots, surface } = this
    const top: i32 = this.top
    // Half of the rows each step.
    const phase: i32 = this.tick & 1
    const fade: f32 = Math.exp(this.pace * -0.3566749)
    const left: i32 = (fade * 256) | 0

    const rows: i32 = this.down
    const shaftEnd: i32 = this.shaftEnd

    wipe(chip, (top >> 1) * shaftWidth, (rows >> 1) * shaftWidth, 0)

    for (let i: i32 = 2; i < N - 3; i++) {
      const a: i32 = surface[i - 1]
      const here: i32 = surface[i]
      const b: i32 = surface[i + 1]
      const c: i32 = surface[i + 2]

      for (let part: i32 = 0; part < 3; part++) {
        // In 1/512 cell, and the slope in 1/3072 cell for each cell.
        const level: i32 = here + (((b - here) * part * 21846) >> 16)
        const slope: i32 = (b - a) * 3 + (c - here - b + a) * part

        // Too steep for the light to get in.
        if (slope < -6908) {
          continue
        }

        const from: i32 = slope + flattest < steepest ? slope + flattest : steepest
        const lean: i32 = leans[from >> 5]
        const pace: i32 = lean + (((leans[(from >> 5) + 1] - lean) * (from & 31)) >> 5)
        // Rows are cell centres; columns are samples with a three-sample margin.
        let row: i32 = (level + 256) >> 9

        if (row < top) {
          row = top
        }

        row += (row ^ phase) & 1
        let x: i32 = (i * 3 + part + 1) * 256 + (((row * 512 + 256 - level) * pace) >> 10)

        let start: i32 = (row >> 1) * shaftWidth

        for (; row < rows; row += 2) {
          if (x < 768 || x > shaftEnd) {
            break
          }

          const sample: i32 = (x >> 8) & 255
          const p: i32 = (x >> 1) & 120

          chip[(start + slots[sample]) & 16383] += kernel[p]
          chip[(start + slots[sample + 1]) & 16383] += kernel[p + 1]
          chip[(start + slots[sample + 2]) & 16383] += kernel[p + 2]
          chip[(start + slots[sample + 3]) & 16383] += kernel[p + 3]
          chip[(start + slots[sample + 4]) & 16383] += kernel[p + 4]
          start += shaftWidth
          x += pace
        }
      }
    }

    for (let j: i32 = top; j < rows; j++) {
      if ((j & 1) === phase) {
        this.renew(j)
      }

      this.linger(bytes, j, left, 256 - left)
    }
  }

  // Keeps the light that fell on row j this time, 249 at the most.
  renew(j: i32) {
    const shaftWidth: i32 = this.shaft
    const { chip, rays } = this
    const from: i32 = (j >> 1) * shaftWidth
    const to: i32 = j * shaftWidth

    for (let i: i32 = 0; i < shaftWidth; i++) {
      rays[to + i] = (Math.max(0, Math.min(665, chip[from + i])) * 3 + 4) >> 3
    }
  }

  // Lets the light fade over a few steps, and works out how much of it comes past
  // the numerals and down to each depth.
  linger(bytes: Uint8Array, j: i32, left: i32, fresh: i32) {
    const N: i32 = this.across
    const shaftWidth: i32 = this.shaft
    const shaftsAt: i32 = this.shaftsAt
    const { beam, lanes, rays, sun } = this
    const depths: i32 = this.layout.plane(9) + j * N

    for (let i: i32 = 0; i < N; i++) {
      const d: i32 = bytes[depths + i]

      lanes[leanX + i] = beam[d]
    }

    for (let from: i32 = j * shaftWidth; from < (j + 1) * shaftWidth; from += N) {
      const to: i32 = this.layout.plane(lightPlane) + from

      for (let i: i32 = 0; i < N; i++) {
        const now: i32 = rays[from + i]
        const old: i32 = rays[shaftsAt + from + i]
        const seen: i32 = Math.max(0, Math.min(249, (now * fresh + old * left + 128) >> 8))
        const past: i32 = (sun[from + i] * seen) >> 7

        rays[shaftsAt + from + i] = seen
        bytes[to + i] = (past * (lanes[leanX + i] & 1023) + 1024) >> 11
      }
    }
  }

  // The continuous body of water under the keel, ignoring airborne spray.
  level(x: f32): f32 {
    const N: i32 = this.across
    const densityAt: i32 = this.densityAt
    const gx: f32 = x / S + 0.6667
    const i: i32 = gx | 0
    const f: f32 = gx - i
    const grid = this.grid
    const open: f32 = 1 - f
    const bed: i32 = this.bottom[i] - 1
    const near: i32 = (this.surface[i] >> 9) + 3
    let y: i32 = near < bed ? near : bed
    let here: f32 = grid[densityAt + y * N + i] * open + grid[densityAt + y * N + i + 1] * f

    while (y < bed && here < 61) {
      y++
      here = grid[densityAt + y * N + i] * open + grid[densityAt + y * N + i + 1] * f
    }

    let below: f32 = here

    while (y > 2 && here > 61) {
      y--
      below = here
      here = grid[densityAt + y * N + i] * open + grid[densityAt + y * N + i + 1] * f
    }

    const step: f32 = below - here
    const part: f32 = (61 - here) / (step < 0.3 ? 0.3 : step)

    return (y - 0.6667 + (part < 0 ? 0 : part > 1 ? 1 : part)) * S + 5
  }

  sail() {
    const N: i32 = this.across
    const driftX: i32 = this.driftX
    const l: f32 = this.level(this.boatX - 23)
    const r: f32 = this.level(this.boatX + 23)
    const middle: f32 = this.level(this.boatX)
    const dip: f32 = clamp(((l + r) * 0.5 - middle) * 0.33, 0, 6)
    const waterline: f32 = (l + 2 * middle + r) * 0.25 - 3.5 - dip
    const rows: i32 = this.down
    const lowest: i32 = rows - 2
    const row: i32 = clamp(waterline / S + 1.3, 0, lowest) | 0
    const column: i32 = (this.boatX / S + 0.6667) | 0
    const current: f32 = this.grid[driftX + row * N + column] / (4096 * k)

    const wide: f32 = this.level(this.boatX + 34) - this.level(this.boatX - 34)
    const rise: f32 = 0.014130435 * (r - l) + 0.0051470588 * wide
    const slope: f32 = Math.atan(rise)
    const lean: f32 = clamp(slope * 0.84, -0.4, 0.4)
    // The springs are too stiff for more than a tick at a time.
    const parts: i32 = this.pace > 2 ? 3 : this.pace > 1 ? 2 : 1
    const part: f32 = this.pace / parts
    const { home, port, starboard } = this
    const float: f32 = Math.exp(part * -0.6733446)
    const steady: f32 = Math.exp(part * -0.5276327)

    for (let n: i32 = 0; n < parts; n++) {
      this.boatVx += part * (0.06 * (current * 2.15 - this.boatVx) + 0.0016 * (home - this.boatX))
      this.boatX = clamp(this.boatX + part * this.boatVx, port, starboard)
      this.boatVy = float * this.boatVy + 0.285 * part * (waterline - this.boatY)
      this.boatY += part * this.boatVy
      this.spin = steady * this.spin + 0.095 * part * (lean - this.roll)
      this.roll += part * this.spin
    }
  }

  // Airborne particles: y << 18 | x << 4 | size, positions in 1/16 pixel.
  // Each is a parcel of water, so it is drawn as three drops flying together.
  spray(frame: Int32Array) {
    const N: i32 = this.across
    const mass = this.grid
    const flying = this.flying
    let drops: i32 = 0

    for (let f: i32 = 0; f < this.flights && drops < maxDrops - 3; f++) {
      const n: i32 = flying[f]
      const x: i32 = this.x[n] + this.centerX
      const y: i32 = this.y[n] + this.centerY
      const px: i32 = ((x - 597) * 3) >> 4
      const py: i32 = ((y - 597) * 3) >> 4
      const mix: i32 = Math.imul(n, 40503)

      for (let part: i32 = 0; part < 3; part++) {
        const dx: i32 = part === 0 ? 0 : ((mix >> (part * 6)) & 127) - 64
        const dy: i32 = part === 0 ? 0 : ((mix >> (part * 5 + 2)) & 127) - 64
        // 16 / 3 of a unit here for each 1/16 pixel.
        const cell: i32 = ((y + ((dy * 341) >> 6)) >> 9) * N + ((x + ((dx * 341) >> 6)) >> 9)

        if (py + dy >= 0 && px + dx >= 0 && mass[cell & inside] < 93) {
          frame[this.layout.dropsAt + drops++] =
            ((py + dy) << 18) | ((px + dx) << 4) | ((n + part * 5) % 13)
        }
      }
    }

    this.drops = drops
  }

  // Small pockets of air dragged down by a breaking crest, rising again.
  bubbles(frame: Int32Array) {
    const N: i32 = this.across
    const driftX: i32 = this.driftX
    const driftY: i32 = this.driftY
    const grid = this.grid
    const { pearlBoxX, pearlBoxY, pearlReach } = this
    const centerX: i32 = this.centerX
    const centerY: i32 = this.centerY
    const midX: f32 = centerX * (1 / 512)
    const midY: f32 = centerY * (1 / 512)
    // The processor has no double precision, which a bare fraction asks for.
    const perCell: f32 = 1 / 512
    const along: f32 = 0.8 / 4096
    const rise: f32 = 0.11
    const least: f32 = 0.55
    const more: f32 = 0.058
    const edge: f32 = 1.1667
    const pace: f32 = this.pace
    const between: i32 = (488 / pace) | 0

    // Looks at one particle in 61 each tick, at others each step, and always at
    // eight in a row: they come from the memory together.
    this.sift = (this.sift + 296) % 488
    for (let run: i32 = this.sift % between; run < this.count; run += between) {
      const end: i32 = run + 8 < this.count ? run + 8 : this.count

      for (let n: i32 = run; n < end && this.pearls < maxPearls; n++) {
        if (this.foam[n] <= 430 || this.v[n] <= 92) {
          continue
        }

        const px: i32 = this.x[n] + centerX
        const py: i32 = this.y[n] + centerY
        const x: f32 = px * perCell
        const y: f32 = py * perCell
        const d: i32 = grid[depthAt + cellAt(x, y, N)]

        if (d > 10 && d < 62) {
          const p = this.pearls++

          this.pearlX[p] = x
          this.pearlY[p] = y
          this.pearlR[p] = least + (n % 15) * more
          this.pearlAge[p] = 0
        }
      }
    }

    for (let p: i32 = this.pearls - 1; p >= 0; p--) {
      const cell: i32 = cellAt(this.pearlX[p], this.pearlY[p], N)
      const u: f32 = grid[driftX + cell] * along
      const v: f32 = grid[driftY + cell] * along
      const x: f32 = this.pearlX[p] + u * pace
      const y: f32 = this.pearlY[p] + (v - rise * this.pearlR[p]) * pace

      this.pearlX[p] = x
      this.pearlY[p] = y
      this.pearlAge[p] += pace
      // How far past the box that the corners of the glass are drawn around.
      const ox: f32 = Math.max(0, Math.abs(x - midX) - pearlBoxX)
      const oy: f32 = Math.max(0, Math.abs(y - midY) - pearlBoxY)

      if (
        this.pearlAge[p] > 60 ||
        ox * ox + oy * oy > pearlReach ||
        grid[depthAt + cellAt(x, y, N)] < 7
      ) {
        const last: i32 = --this.pearls

        this.pearlX[p] = this.pearlX[last]
        this.pearlY[p] = this.pearlY[last]
        this.pearlR[p] = this.pearlR[last]
        this.pearlAge[p] = this.pearlAge[last]
      }
    }

    for (let p: i32 = 0; p < this.pearls; p++) {
      const age: i32 = this.pearlAge[p] | 0
      // Fades in over 7 steps and out over 15, to 17 parts of 32.
      const fresh: i32 = ((17 * age) / 7) | 0
      const stale: i32 = ((17 * (60 - age)) / 15) | 0
      const fade: i32 = fresh < stale ? fresh : stale
      const alpha: i32 = fade < 0 ? 0 : fade > 17 ? 17 : fade
      const x: i32 = clamp((this.pearlX[p] - edge) * 96, 0, 8191) | 0
      const y: i32 = clamp((this.pearlY[p] - edge) * 96, 0, 8191) | 0

      frame[this.layout.pearlsAt + p] = (y << 18) | (x << 5) | alpha
    }
  }
}

// The row of cells that the calm sea stands at: a little below the middle, as
// far as the glass is tall. There are particles for as much water as the first
// glass holds, so a wider sea stands lower.
export function calmRow(bezel: Bezel): f32 {
  const middle: f32 = Math.round(((bezel.midY + margin) * 512) / cell) / 512
  let level: f32 = middle + 4.7 * (bezel.first ? 1 : bezel.halfY / 233)
  let wet: f32 = 0

  for (let j: i32 = bezel.cellsY - 2; j > (level | 0) && !bezel.first; j--) {
    const row: f32 = 2 * bezel.chord(j + 0.5 - middle, 0, false)

    if (wet + row > 1985) {
      level = j + 1 > level ? j + 1 : level
      break
    }

    wet += row
  }

  return level
}

// The light from above that is left at a depth of so many units, of 776.
export function beamAt(depth: number): i32 {
  const through = 1 / (1 + (depth / 118) * (depth / 118))

  return Math.round(776 * through * Math.max(0, 1 - depth / 315))
}

// How much of a face a cell long is open, between `chord` either way of the
// middle, when its own middle is `y` from there.
function opening(chord: f32, y: f32): f32 {
  const high: f32 = y + 0.5 < chord ? y + 0.5 : chord
  const low: f32 = y - 0.5 > -chord ? y - 0.5 : -chord

  return clamp(high - low, 0, 1)
}

function limit(x: f32): f32 {
  return x > 1023 ? 1023 : x < -1023 ? -1023 : x
}
