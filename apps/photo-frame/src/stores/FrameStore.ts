import { Store } from '@geastack/core'
import { minutes, nextPhoto, loadAlbum, savePhoto, erasePhoto, photoPath } from '../services/album'

const setupMs = 90_000

export class FrameStore extends Store {
  current = -1
  source = ''
  ready = false
  network = ''
  password = ''
  problem = ''
  private timer = 0

  get setup() {
    return this.current < 0
  }

  initialize() {
    this.ready = loadAlbum()
    this.showCode()
  }

  private schedule() {
    clearTimeout(this.timer)
    const next = nextPhoto(this.current)
    if (this.problem || next < 0 || next === this.current) return
    const delay = this.setup ? setupMs : minutes[this.current] * 60_000
    this.timer = setTimeout(() => this.start(nextPhoto(this.current)), delay)
  }

  start(i: number) {
    if (i < 0 || this.problem) return
    this.current = i
    this.source = photoPath(i)
    this.schedule()
  }

  showCode() {
    this.current = -1
    this.source = ''
    this.schedule()
  }

  keyDown(code: string) {
    if (code === 'User' || code === 'Enter') this.toggle()
  }

  toggle() {
    if (this.setup) this.start(nextPhoto(-1))
    else this.showCode()
  }

  save(i: number, bytes: Uint8Array, duration: number): boolean {
    const single = !this.setup && nextPhoto(this.current) === this.current
    if (!savePhoto(i, bytes, duration)) return false
    if (this.current === i) this.start(i)
    else if (this.setup || single) this.schedule()
    return true
  }

  remove(i: number): boolean {
    if (!erasePhoto(i)) return false
    const next = nextPhoto(this.current)
    if (next < 0) this.showCode()
    else if (this.current === i) this.start(next)
    else if (next === this.current) clearTimeout(this.timer)
    return true
  }
}

export const frame = new FrameStore()
