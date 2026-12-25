import { Sound } from './sound'

// Makes the sound where the board asks for it, 128 samples at a time, however
// long the pictures take.
class Surf extends AudioWorkletProcessor {
  sound = new Sound()

  constructor() {
    super()
    // One word is the strength of a strike in 1/256, more are those of listen.ts.
    this.port.onmessage = (event) => {
      const data = event.data

      if (typeof data === 'string' || data === null) {
        return
      }

      const words = new Int32Array(data)

      if (words.length === 1) {
        this.sound.strike(words[0] / 256)
      } else {
        this.sound.hear(words)
      }
    }
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    this.sound.render(outputs[0][0])

    return true
  }
}

registerProcessor('surf', Surf)
