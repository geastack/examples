import { audioContext, Haptics } from '@geastack/core'
import { monoNow } from '../shared/time'

// A short two-note chime through the board's speaker (Web Audio oscillators;
// the same path voice-notes uses for its tones on this board). On a target
// without audio output the oscillators are inert.

function tone(frequency: number, startS: number, durationS: number) {
  const oscillator = audioContext.createOscillator()
  oscillator.type = 'sine'
  oscillator.frequency.value = frequency
  oscillator.connect(audioContext.destination)
  oscillator.start(startS)
  oscillator.stop(startS + durationS)
}

export function playChime() {
  const start = audioContext.currentTime
  tone(1046.5, start, 0.09)
  tone(1568, start + 0.11, 0.16)
}

// Two short pulses on the vibration motor (boards without one report false and
// stay still).
let secondPulseAt = 0

export function buzz() {
  Haptics.vibrate(90, 100)
  secondPulseAt = monoNow() + 200
}

// Called every tick by the controller; fires the second pulse on time.
export function buzzTick(nowMs: number) {
  if (secondPulseAt != 0 && nowMs >= secondPulseAt) {
    secondPulseAt = 0
    Haptics.vibrate(90, 100)
  }
}
