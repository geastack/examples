import { PhoneLink } from '@geastack/core'
import { monoNow } from '../shared/time'

// The device has no battery-backed clock it can trust, so "local time" (quiet
// hours, the clock on screen, a notification's age) comes from the phone:
// PhoneLink.phoneTime() is the phone's wall clock in the same local-time epoch
// as a notification's `time`. Its offset to the monotonic clock is remembered
// so the clock keeps running while the phone is away (Date.now() would carry
// any later system-clock jump into it). Without a phone yet (and in the
// simulator) Date.now() is taken as local time.

let offsetMs = 0
let offsetKnown = 0

export function localNow(): number {
  const phone: number = PhoneLink.phoneTime()
  if (phone > 0) {
    offsetMs = phone - monoNow()
    offsetKnown = 1
    return phone
  }
  return offsetKnown ? monoNow() + offsetMs : Date.now()
}

export function localTimeKnown(): boolean {
  return offsetKnown == 1 || PhoneLink.phoneTime() > 0
}
