// Writes what the ocean sounds like to a WAV file, and prints how loud it gets.
//
//   node scripts/sound.mjs <file.wav> [--scene=calm|tap|turn|rough|all]
import fs from 'node:fs'
import module from 'node:module'

// The app's modules import each other without extensions.
module.registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@geastack/core') {
      return next('@geastack/core/scripts/simd-reference.mjs', context)
    }

    const bare = specifier.startsWith('.') && !/\.\w+$/.test(specifier)

    return next(bare ? `${specifier}.ts` : specifier, context)
  },
})

const { Scene } = await import('./scene.mjs')
const { Ear, heardAt, heardWords } = await import('../ocean/listen.ts')
const { Sound, rate } = await import('../ocean/sound.ts')
const [file, ...options] = process.argv.slice(2)
const chosen = options.find((o) => o.startsWith('--scene='))?.slice(8) ?? 'all'

if (!file) {
  throw new Error('Name the WAV file')
}

// What happens in which second. The tilt fades as it does after a turned ring.
const strike = (x, y, strength) => (water, sound) => {
  water.strike(x, y, strength)
  sound.strike(strength)
}

const scenes = {
  calm: { seconds: 6 },
  tap: { seconds: 6, acts: { 1: strike(300, 330, 1.55), 3.5: strike(200, 400, 1.55) } },
  turn: {
    seconds: 6,
    tilt: (t) => (t < 1 ? 0 : t < 3.5 ? -1 : 1) * Math.exp(-((t - 1) % 2.5) * 2.5),
  },
  rough: { seconds: 8, tilt: (t) => (t < 0.5 || t > 5 ? 0 : Math.sin((t - 0.5) * 5) * 0.8) },
}

function render({ seconds, acts = {}, tilt = () => 0 }) {
  // Two ticks a picture, as many pictures as a slow board shows.
  const pictures = 30
  const scene = new Scene('0219', 'FRI, DEC 25', 24, 60 / pictures)
  const sound = new Sound()
  const ear = new Ear()
  const samples = new Float32Array(Math.floor((seconds * rate) / 128) * 128)
  const waiting = Object.entries(acts).map(([when, act]) => [Number(when), act])
  let shown = 0

  // The water settles first.
  for (let i = 0; i < 45; i++) {
    scene.step()
  }

  for (let at = 0; at < samples.length; at += 128) {
    const now = at / rate

    if (now * pictures >= shown) {
      while (waiting.length > 0 && now >= waiting[0][0]) {
        waiting.shift()[1](scene.water, sound)
      }

      scene.step(tilt(now))
      ear.listen(scene.water, scene.frame)
      sound.hear(scene.frame.slice(heardAt, heardAt + heardWords))
      shown++
    }

    sound.render(samples.subarray(at, at + 128))
  }

  return samples
}

const decibels = (x) => (20 * Math.log10(Math.max(1e-6, x))).toFixed(1).padStart(6)
const parts = Object.keys(scenes)
  .filter((name) => chosen === 'all' || chosen === name)
  .map((name) => {
    const samples = render(scenes[name])

    for (let at = 0; at < samples.length; at += rate) {
      const second = samples.subarray(at, at + rate)
      const mean = Math.sqrt(second.reduce((sum, x) => sum + x * x, 0) / second.length)
      const peak = second.reduce((most, x) => Math.max(most, Math.abs(x)), 0)

      console.log(
        `${name.padEnd(6)}${at / rate} s: mean ${decibels(mean)} dB, peak ${decibels(peak)} dB`,
      )
    }

    return samples
  })
const length = parts.reduce((sum, part) => sum + part.length, 0)
const wave = Buffer.alloc(44 + length * 2)

wave.write('RIFF')
wave.writeUInt32LE(36 + length * 2, 4)
wave.write('WAVEfmt ', 8)
wave.writeUInt32LE(16, 16)
wave.writeUInt16LE(1, 20)
wave.writeUInt16LE(1, 22)
wave.writeUInt32LE(rate, 24)
wave.writeUInt32LE(rate * 2, 28)
wave.writeUInt16LE(2, 32)
wave.writeUInt16LE(16, 34)
wave.write('data', 36)
wave.writeUInt32LE(length * 2, 40)
let place = 44

for (const part of parts) {
  for (const x of part) {
    place = wave.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x)) * 32767), place)
  }
}

fs.writeFileSync(file, wave)
