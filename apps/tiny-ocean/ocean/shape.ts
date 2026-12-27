// Outlines filled with exact pixel coverage.

export class Outline {
  points = new Float32Array(0)
  // One past the last point of each contour.
  ends = new Int32Array(0)

  // Reads absolute `M`, `L` and `Q` commands. Curves become `steps` lines.
  constructor(path: string, steps: i32) {
    const points: number[] = []
    const ends: number[] = []
    const numbers: number[] = []
    let command: i32 = 0
    let at: i32 = 0

    while (at <= path.length) {
      const code: i32 = at < path.length ? path.charCodeAt(at) : 77

      if (code > 64) {
        if (command === 81) {
          const n = points.length
          const x = points[n - 2]
          const y = points[n - 1]

          for (let i: i32 = 1; i <= steps; i++) {
            const t = i / steps
            const a = (1 - t) * (1 - t)
            const b = 2 * t * (1 - t)

            points.push(a * x + b * numbers[0] + t * t * numbers[2])
            points.push(a * y + b * numbers[1] + t * t * numbers[3])
          }
        } else if (command > 0) {
          points.push(numbers[0], numbers[1])
        }

        if (code === 77 && points.length > 0) {
          ends.push(points.length / 2)
        }

        command = code
        numbers.length = 0
        at++
        continue
      }

      if (code === 32) {
        at++
        continue
      }

      let sign = 1
      let value = 0
      let scale = 0

      if (code === 45) {
        sign = -1
        at++
      }

      while (at < path.length) {
        const digit: i32 = path.charCodeAt(at)

        if (digit === 46) {
          scale = 1
        } else if (digit >= 48 && digit <= 57) {
          value = value * 10 + digit - 48
          scale *= 10
        } else {
          break
        }

        at++
      }

      numbers.push((sign * value) / (scale > 0 ? scale : 1))
    }

    this.points = new Float32Array(points)
    this.ends = new Int32Array(ends)
  }

  // The same closed shape grown by `by` on every side, for a border around it.
  // The same for an outline that changes all the time: this one becomes
  // `from`, grown, without new memory. Both have as many points.
  grow(from: Outline, by: f32) {
    const points = from.points
    const next = this.points
    const n: i32 = points.length >> 1
    let area: f32 = 0

    for (let i: i32 = 0; i < n; i++) {
      const j: i32 = i + 1 < n ? i + 1 : 0
      const ax: f32 = points[i * 2]
      const ay: f32 = points[i * 2 + 1]
      const bx: f32 = points[j * 2]
      const by: f32 = points[j * 2 + 1]

      area += ax * by - bx * ay
    }

    const side: f32 = area > 0 ? by : -by

    for (let i: i32 = 0; i < n; i++) {
      const p: i32 = i > 0 ? i - 1 : n - 1
      const q: i32 = i + 1 < n ? i + 1 : 0
      const hereX: f32 = points[i * 2]
      const hereY: f32 = points[i * 2 + 1]
      const ax: f32 = hereX - points[p * 2]
      const ay: f32 = hereY - points[p * 2 + 1]
      const bx: f32 = points[q * 2] - hereX
      const by: f32 = points[q * 2 + 1] - hereY
      const along: f32 = Math.sqrt(ax * ax + ay * ay)
      const ahead: f32 = Math.sqrt(bx * bx + by * by)
      const al: f32 = along > 0.001 ? along : 0.001
      const bl: f32 = ahead > 0.001 ? ahead : 0.001
      const nx: f32 = ay / al + by / bl
      const ny: f32 = -ax / al - bx / bl
      const square: f32 = nx * nx + ny * ny
      const far: f32 = 2 / (square > 0.01 ? square : 0.01)
      const reach: f32 = (far < 1.6 ? far : 1.6) * side

      next[i * 2] = hereX + nx * reach
      next[i * 2 + 1] = hereY + ny * reach
    }
  }

  grown(by: number) {
    const out = new Outline('', 1)
    const points = this.points
    const n: i32 = points.length >> 1
    const next = new Float32Array(points.length)
    let area = 0

    for (let i: i32 = 0; i < n; i++) {
      const j: i32 = (i + 1) % n

      area += points[i * 2] * points[j * 2 + 1] - points[j * 2] * points[i * 2 + 1]
    }

    const side = area > 0 ? by : -by

    for (let i: i32 = 0; i < n; i++) {
      const p: i32 = (i + n - 1) % n
      const q: i32 = (i + 1) % n
      const ax = points[i * 2] - points[p * 2]
      const ay = points[i * 2 + 1] - points[p * 2 + 1]
      const bx = points[q * 2] - points[i * 2]
      const by = points[q * 2 + 1] - points[i * 2 + 1]
      const al = Math.max(0.001, Math.hypot(ax, ay))
      const bl = Math.max(0.001, Math.hypot(bx, by))
      const nx = ay / al + by / bl
      const ny = -ax / al - bx / bl
      // A sharp corner is cut at 1.6 widths instead of running to a spike.
      const reach = Math.min(1.6, 2 / Math.max(0.01, nx * nx + ny * ny)) * side

      next[i * 2] = points[i * 2] + nx * reach
      next[i * 2 + 1] = points[i * 2 + 1] + ny * reach
    }

    out.points = next
    out.ends = this.ends

    return out
  }
}

// The next power of two: a loop that masks its index by the length needs no
// other check, and these loops are too short to pay for one per row.
export function room(count: i32) {
  let length: i32 = 1

  while (length < count) {
    length *= 2
  }

  return length
}

// Collects signed trapezoid areas; a running sum along each row then gives the
// covered fraction of every pixel.
export class Stencil {
  width: i32 = 0
  height: i32 = 0
  sums: Float32Array
  // The same cells as bits. All zero is quicker to see in those.
  bits: Int32Array
  // The rows touched since the last clear, and the cells touched in each.
  y0: i32 = 0
  y1: i32 = 0
  lefts: Int32Array
  rights: Int32Array

  constructor(width: i32, height: i32) {
    this.width = width
    this.height = height
    this.sums = new Float32Array(room((width + 2) * height))
    this.bits = new Int32Array(this.sums.buffer)
    this.lefts = new Int32Array(room(height))
    this.rights = new Int32Array(room(height))
    this.lefts.fill(width + 2)
    this.y0 = height
  }

  clear() {
    const sums = this.bits
    const lefts = this.lefts
    const rights = this.rights
    const stride: i32 = this.width + 2

    for (let y: i32 = this.y0; y < this.y1; y++) {
      const row: i32 = y * stride
      const end: i32 = row + rights[y]

      for (let at: i32 = row + lefts[y]; at < end; at++) {
        sums[at] = 0
      }

      lefts[y] = stride
      rights[y] = 0
    }

    this.y0 = this.height
    this.y1 = 0
  }

  // Adds an outline through the matrix (a c e / b d f).
  add(shape: Outline, a: f32, b: f32, c: f32, d: f32, e: f32, f: f32) {
    const points = shape.points
    let start: i32 = 0

    for (let k: i32 = 0; k < shape.ends.length; k++) {
      const end: i32 = shape.ends[k]
      let px: f32 = points[end * 2 - 2]
      let py: f32 = points[end * 2 - 1]
      let ax: f32 = a * px + c * py + e
      let ay: f32 = b * px + d * py + f

      for (let i: i32 = start; i < end; i++) {
        px = points[i * 2]
        py = points[i * 2 + 1]
        const bx: f32 = a * px + c * py + e
        const by: f32 = b * px + d * py + f

        this.line(ax, ay, bx, by)
        ax = bx
        ay = by
      }

      start = end
    }
  }

  line(ax: f32, ay: f32, bx: f32, by: f32) {
    if (ay === by) {
      return
    }

    const width: f32 = this.width
    const height: f32 = this.height
    const turn: f32 = ay < by ? 1 : -1
    let x: f32 = ay < by ? ax : bx
    const top: f32 = ay < by ? ay : by
    const low: f32 = ay < by ? by : ay
    const pace: f32 = (bx - ax) / (by - ay)

    if (low <= 0 || top >= height) {
      return
    }

    let y: i32 = top | 0

    if (top < 0) {
      x -= top * pace
      y = 0
    }

    const last: i32 = Math.min(this.height, Math.ceil(low))
    const sums = this.sums
    const lefts = this.lefts
    const rights = this.rights
    const stride: i32 = this.width + 2

    this.y0 = y < this.y0 ? y : this.y0
    this.y1 = last > this.y1 ? last : this.y1
    for (; y < last; y++) {
      // Compared as floats: the processor has no way to mix the two.
      const above: f32 = y
      const below: f32 = above + 1
      const from: f32 = above > top ? above : top
      const to: f32 = below < low ? below : low
      const part: f32 = to - from
      const next: f32 = x + pace * part
      let l: f32 = x < next ? x : next
      let r: f32 = x < next ? next : x

      l = l < 0 ? 0 : l > width ? width : l
      r = r < 0 ? 0 : r > width ? width : r
      const signed: f32 = part * turn
      const first: i32 = l | 0
      const at: i32 = y * stride + first
      const stop: i32 = r | 0
      const lf: f32 = l - first

      lefts[y] = first < lefts[y] ? first : lefts[y]
      rights[y] = stop + 2 > rights[y] ? stop + 2 : rights[y]
      if (stop === first) {
        const inside: f32 = signed * (lf + (r - l) * 0.5)

        sums[at] += signed - inside
        sums[at + 1] += inside
      } else {
        // The line enters at l and leaves at r, so a column's coverage is the
        // average height the line has climbed across it.
        const rise: f32 = 1 / (r - l)
        const open: f32 = 1 - lf
        let climbed: f32 = rise * open
        let before: f32 = 0.5 * climbed * open

        sums[at] += signed * before
        for (let i: i32 = 1; i < stop - first; i++) {
          const now: f32 = climbed + 0.5 * rise

          sums[at + i] += signed * (now - before)
          before = now
          climbed += rise
        }

        const tail: f32 = r - stop
        const final: f32 = 1 - tail + (climbed + 1) * 0.5 * tail

        sums[at + stop - first] += signed * (final - before)
        sums[at + stop - first + 1] += signed * (1 - final)
      }

      x = next
    }
  }
}
