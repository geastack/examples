import type { AudioContext, AudioWorkletNode } from '@geastack/core'
import { heardAt, heardWords } from './listen'
import { rate } from './sound'

// Takes to the sound what it has to know (surf.worklet.ts).
export class Speaker {
  context: AudioContext | null = null
  surf: AudioWorkletNode | null = null

  // A board without a speaker shows the ocean all the same.
  open() {
    this.start().catch((error: Error) => console.log('Ocean without sound: ' + error.message))
  }

  async start(): Promise<void> {
    const context = new AudioContext({ sampleRate: rate })

    this.context = context
    // The sea starts silent: two quick taps let it be heard.
    await context.suspend()
    await context.audioWorklet.addModule(new URL('./surf.worklet.ts', import.meta.url))
    if (this.context === null) {
      return
    }

    const surf = new AudioWorkletNode(context, 'surf', { numberOfInputs: 0 })

    surf.onprocessorerror = (event) => console.log('Ocean sound ' + event.message)
    surf.connect(context.destination)
    this.surf = surf
  }

  // What the water of this frame gives off.
  hear(frame: Int32Array) {
    this.tell(frame.slice(heardAt, heardAt + heardWords))
  }

  // A strike is heard at once; its picture takes a while.
  strike(strength: i32) {
    const word = new Int32Array(1)

    word[0] = strength
    this.tell(word)
  }

  tell(words: Int32Array<ArrayBuffer>) {
    if (this.surf !== null) {
      this.surf.port.postMessage(words.buffer, [words.buffer])
    }
  }

  // Silences the sea, or lets it be heard again.
  toggle() {
    const context = this.context

    if (context === null || context.state === 'closed') {
      return
    }

    const turned = context.state === 'running' ? context.suspend() : context.resume()

    turned.catch((error: Error) => console.log('Ocean sound ' + error.message))
  }

  close() {
    if (this.context !== null) {
      this.context.close().catch((error: Error) => console.log('Ocean sound ' + error.message))
    }

    this.context = null
    this.surf = null
  }
}
