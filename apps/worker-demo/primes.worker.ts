// Counts the primes below the limit it is sent, by trial division, and replies
// "<limit> <count> <ms>". Slow on purpose: the work is the point.
import type { DedicatedWorkerGlobalScope, MessageEvent } from '@geastack/core'

const scope: DedicatedWorkerGlobalScope = self

function countPrimes(limit: i32): i32 {
  let count: i32 = 0
  for (let n: i32 = 2; n < limit; n++) {
    let prime = true
    for (let d: i32 = 2; d * d <= n; d++) {
      if (n % d === 0) {
        prime = false
        break
      }
    }
    if (prime) count++
  }
  return count
}

scope.onmessage = (event: MessageEvent) => {
  const data = event.data
  if (typeof data !== 'string') return
  const limit: i32 = parseInt(data)
  const started = performance.now()
  const count = countPrimes(limit)
  scope.postMessage(`${limit} ${count} ${Math.round(performance.now() - started)}`)
}
