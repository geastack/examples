// The sea, heard. Nothing is recorded: the water says with every picture what it
// is doing (listen.ts), and this makes the sound of that, a hundred samples or so
// at a time.
//
// There are two parts to it. Noise is the mass of the water: a low body that
// follows how fast it moves, a wash on top that opens up when it breaks, and the
// hiss of the foam, which outlasts both. Everything that can be told apart, a
// drop, a gurgle, the plop after a tap, is a pocket of air: it rings like a bell
// whose pitch and length its size alone decides, and rises as it nears the surface.

// Enough for everything up to 12 kHz, and half the work of the usual 44100.
export const rate = 24000

const quantum: i32 = 128
const voices: i32 = 24
// Seconds in a quantum and in a sample, and the angle that 1 Hz turns by in one.
const beat: f32 = 0.0053333333
const moment: f32 = 0.0000416667
const hertz: f32 = 0.000261799
// Turns a whole number into a fraction. Written out in place it would count as
// double precision, which the processor does not have.
const whole: f32 = 4.6566129e-10
// How much of the way a level goes in a quantum: what it takes to get most of the
// way there in 20, 60, 300 and 1300 ms.
const at20: f32 = 0.234
const at60: f32 = 0.0851
const at300: f32 = 0.0176
const at1300: f32 = 0.0041

function between(x: f32, low: f32, high: f32): f32 {
  return x < low ? low : x > high ? high : x
}

function follow(level: f32, goal: f32, up: f32, down: f32): f32 {
  return level + (goal - level) * (goal > level ? up : down)
}

export class Sound {
  seed: i32 = 623537
  // What the water does, 1 for a rough sea, and what is heard of it so far.
  breaking: f32 = 0
  moving: f32 = 0
  spray: f32 = 0
  air: f32 = 0
  wash: f32 = 0
  body: f32 = 0
  foam: f32 = 0
  // What is left of the last splash: its first slap, and the drops that fall back.
  slap: f32 = 0
  shower: f32 = 0
  // Quanta until the hull may knock again.
  still: i32 = 0
  // Everything fades in after the start.
  open: f32 = 0
  // The filters of the noise.
  low1: f32 = 0
  low2: f32 = 0
  deep: f32 = 0
  mid1: f32 = 0
  mid2: f32 = 0
  high: f32 = 0
  // How loud each kind of noise was at the end of the last quantum.
  bodyGain: f32 = 0
  washGain: f32 = 0
  foamGain: f32 = 0
  // Pockets of air: a pointer that turns and shrinks, by which angle and share, by
  // how much faster every quantum, and how many quanta before it is heard.
  across = new Float32Array(voices)
  along = new Float32Array(voices)
  angle = new Float32Array(voices)
  loss = new Float32Array(voices)
  rise = new Float32Array(voices)
  wait = new Int32Array(voices)

  // From 0 to 1.
  random(): f32 {
    let seed: i32 = this.seed

    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    this.seed = seed
    const drawn: f32 = seed & 0x7fffffff

    return drawn * whole
  }

  // The five numbers of listen.ts.
  hear(heard: Int32Array) {
    const breaking: f32 = heard[0]
    const moving: f32 = heard[1]
    const drops: f32 = heard[2]
    const pearls: f32 = heard[3]
    const hit: f32 = heard[4]

    // Loudness goes with the root of what the water spends on it.
    this.breaking = between(Math.sqrt(breaking * 0.00002), 0, 1.4)
    this.moving = between((moving - 45) * 0.0035, 0.04, 1.2)
    this.spray = between(drops * 0.005, 0, 1.4)
    this.air = between(pearls * 0.025, 0, 1.4)
    if (hit > 130 && this.still === 0) {
      this.knock(between((hit - 90) * 0.0016, 0, 1))
    }
  }

  // A finger strikes the water, or stirs it. `strength` is that of Water.strike.
  strike(strength: f32) {
    const much: f32 = between(strength * 0.65, 0.1, 1)

    this.slap = this.slap > much ? this.slap : much
    this.shower = this.shower > much ? this.shower : much
    // The slap on the surface, then the hole closes and what it caught rings.
    this.ring(150 + 60 * this.random(), 26, -0.022, 0.38 * much, 0)
    this.pocket(6.5 + 5 * much + 2 * this.random(), 0.66 * much, 0.024, 5)
    this.pocket(4 + 3 * this.random(), 0.36 * much, 0.02, 15 + ((this.random() * 11) | 0))
    this.pocket(2.5 + 2 * this.random(), 0.22 * much, 0.018, 24 + ((this.random() * 22) | 0))
  }

  // Wood on water, two of its tones.
  knock(much: f32) {
    const tone: f32 = 185 + 40 * this.random()

    this.still = 33
    this.ring(tone, 34, 0, 0.3 * much, 0)
    this.ring(tone * 2.62, 60, 0, 0.12 * much, 0)
  }

  // A pocket of air with a radius in mm. A small one is higher and dies sooner.
  pocket(size: f32, loud: f32, rise: f32, wait: i32) {
    this.ring(3260 / size, 130 / size + 228 / (size * Math.sqrt(size)), rise, loud, wait)
  }

  // `fall` is how fast it dies away, per second.
  ring(tone: f32, fall: f32, rise: f32, loud: f32, wait: i32) {
    const { across, along } = this

    for (let n: i32 = 0; n < voices; n++) {
      if (across[n] === 0 && along[n] === 0) {
        across[n] = loud
        this.angle[n] = tone * hertz
        this.loss[n] = 1 - fall * moment
        this.rise[n] = 1 + rise
        this.wait[n] = wait

        return
      }
    }
  }

  // Fills `out`, one quantum of samples.
  render(out: Float32Array) {
    this.settle()
    this.noise(out)
    this.spawn()
    for (let n: i32 = 0; n < voices; n++) {
      if (this.across[n] !== 0 || this.along[n] !== 0) {
        this.sing(out, n)
      }
    }

    const open: f32 = this.open

    this.open = open < 1 ? open + 0.0037 : 1
    // Bends what is too loud over instead of cutting it off.
    for (let i: i32 = 0; i < quantum; i++) {
      const x: f32 = between(out[i] * open, -1, 1)

      out[i] = x * (1.5 - 0.5 * x * x)
    }
  }

  // Lets the levels follow the water.
  settle() {
    this.wash = follow(this.wash, this.breaking, at60, at300)
    this.body = follow(this.body, this.moving, at60, at300)
    this.foam = follow(this.foam, this.breaking, at60, at1300)
    this.slap -= this.slap * at20
    this.shower -= this.shower * at300 * 1.4
    if (this.still > 0) {
      this.still--
    }
  }

  noise(out: Float32Array) {
    const wash: f32 = this.wash
    const slap: f32 = this.slap
    const full: f32 = wash + slap
    // How far up each filter lets the noise through: about 180 to 530 Hz for the
    // body, and 700 Hz to 7 kHz for the wash.
    const lowest: f32 = 0.0455 + 0.084 * between(this.body, 0, 1)
    const bright: f32 = 0.167 + 0.64 * between(full, 0, 1)
    const bodyStep: f32 = (2 * this.body - this.bodyGain) / 128
    const washStep: f32 = (0.27 * wash + 0.3 * slap - this.washGain) / 128
    const foamStep: f32 = (0.065 * this.foam - this.foamGain) / 128
    // The foam crackles: only some of its samples are heard, more in a rough sea.
    const often: i32 = (400 + 2200 * between(this.foam, 0, 1)) | 0
    let bodyGain: f32 = this.bodyGain
    let washGain: f32 = this.washGain
    let foamGain: f32 = this.foamGain
    let low1: f32 = this.low1
    let low2: f32 = this.low2
    let deep: f32 = this.deep
    let mid1: f32 = this.mid1
    let mid2: f32 = this.mid2
    let high: f32 = this.high
    let seed: i32 = this.seed

    for (let i: i32 = 0; i < quantum; i++) {
      seed ^= seed << 13
      seed ^= seed >>> 17
      seed ^= seed << 5
      const drawn: f32 = seed
      const white: f32 = drawn * whole
      const fizz: f32 = (seed & 4095) < often ? white : 0

      low1 += (white - low1) * lowest
      low2 += (low1 - low2) * lowest
      // Below 60 Hz a small speaker only strains.
      deep += (low2 - deep) * 0.0156
      mid1 += (white - mid1) * bright
      mid2 += (mid1 - mid2) * 0.0545
      high += (fizz - high) * 0.545
      bodyGain += bodyStep
      washGain += washStep
      foamGain += foamStep
      out[i] = (low2 - deep) * bodyGain + (mid1 - mid2) * washGain + (fizz - high) * foamGain
    }

    this.bodyGain = bodyGain
    this.washGain = washGain
    this.foamGain = foamGain
    this.low1 = low1
    this.low2 = low2
    this.deep = deep
    this.mid1 = mid1
    this.mid2 = mid2
    this.high = high
    this.seed = seed
  }

  // New pockets of air, by chance: gurgles where the water breaks, a trickle of
  // small ones where it drags air down, and the drops that fall back in.
  spawn() {
    if (this.random() < beat * (1.2 + 16 * this.wash * this.wash)) {
      this.pocket(4 + 7 * this.random() * this.random(), 0.07 + 0.2 * this.wash, 0.0092, 0)
    }

    if (this.random() < beat * (3 + 45 * this.air + 40 * this.wash + 60 * this.shower)) {
      const size: f32 = 1.1 + 2.6 * this.random() * this.random()

      this.pocket(size, (0.03 + 0.07 * this.random()) * (0.6 + this.wash + this.shower), 0.011, 0)
    }

    if (this.random() < beat * (110 * this.spray + 70 * this.shower)) {
      const size: f32 = 0.5 + 0.7 * this.random()

      this.pocket(size, (0.02 + 0.05 * this.random()) * (0.5 + this.wash + this.shower), 0, 0)
    }
  }

  sing(out: Float32Array, n: i32) {
    if (this.wait[n] > 0) {
      this.wait[n]--

      return
    }

    const w: f32 = this.angle[n]
    const loss: f32 = this.loss[n]
    const ww: f32 = w * w
    // The sine and cosine of an angle that stays below 1.8.
    const s: f32 = loss * w * (1 - ww * (0.16666667 - ww * (0.0083333333 - ww * 0.0001984127)))
    const c: f32 =
      loss * (1 - ww * (0.5 - ww * (0.041666667 - ww * (0.0013888889 - ww * 0.0000248016))))
    let x: f32 = this.across[n]
    let y: f32 = this.along[n]

    for (let i: i32 = 0; i < quantum; i++) {
      const next: f32 = x * c - y * s

      y = x * s + y * c
      x = next
      out[i] += y
    }

    const gone: boolean = x * x + y * y < 0.000001

    this.across[n] = gone ? 0 : x
    this.along[n] = gone ? 0 : y
    this.angle[n] = between(w * this.rise[n], 0, 1.8)
  }
}
