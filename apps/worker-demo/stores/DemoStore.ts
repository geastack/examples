import { Store } from '@geastack/core'
import type { MessageEvent, Worker } from '@geastack/core'

const LIMITS = [20000, 50000, 100000, 200000]

class DemoStore extends Store {
  frames = 0
  status = 'starting'
  results: string[] = []
  private worker: Worker | null = null
  private next = 0

  start() {
    const worker = new Worker(new URL('../primes.worker.ts', import.meta.url), { type: 'module', name: 'primes' })
    worker.onmessage = (event: MessageEvent) => this.finish(event)
    worker.onerror = (event) => {
      this.status = `error: ${event.message}`
      console.log(`worker error ${event.message}`)
    }
    this.worker = worker
    this.send()
  }

  tick() {
    this.frames++
  }

  private send() {
    const limit = LIMITS[this.next]
    if (limit === undefined || !this.worker) {
      this.status = 'done'
      console.log(`worker done frames=${this.frames}`)
      return
    }
    this.status = `counting primes below ${limit}`
    this.worker.postMessage(`${limit}`)
  }

  private finish(event: MessageEvent) {
    const data = event.data
    if (typeof data !== 'string') return
    const [limit, count, ms] = data.split(' ')
    const line = `${count} primes below ${limit} in ${ms} ms (frame ${this.frames})`
    this.results.push(line)
    console.log(`worker result limit=${limit} count=${count} ms=${ms} frames=${this.frames}`)
    this.next++
    this.send()
  }
}

export const demo = new DemoStore()
