// Monotonic milliseconds for intervals, deadlines and timeouts.
//
// Date.now() is the wall clock: on the board it reads the system clock, which
// jumps by decades the moment the phone's Current Time Service (or SNTP) sets
// it. Every "has this waited N ms" check measured across that jump fires at
// once. Wall-clock time is only for timestamps a person reads.
export function monoNow(): number {
  return performance.now()
}
