import { Store } from '@geastack/core'

// One world unit per hop. The two verges and the central picnic strip are safe.
export class GameStore extends Store {
  x = 0
  row = 0
  fromX = 0
  fromRow = 0
  hop = 1
  time = 0
  state = 0
  best = 0
  rows = [1, 2, 3, 5, 6, 7]
  speed = [2.4, -3.1, 2, -2.7, 3.4, -2.2]
  pending = 0

  keyDown(code: number): boolean {
    let move: number

    if (code === 38 || code === 87) {
      move = 1
    } else if (code === 40 || code === 83) {
      move = 2
    } else if (code === 37 || code === 65) {
      move = 3
    } else if (code === 39 || code === 68) {
      move = 4
    } else if (code === 82) {
      move = 5
    } else {
      return false
    }

    if (move === 5 || (this.pending !== 5 && this.state === 0)) {
      this.pending = move
    }

    return true
  }

  carX(i: number): number {
    const lane = Math.floor(i / 4)
    const offset = (i % 4) * 7 + lane * 4.3 + this.speed[lane] * this.time

    return (((offset % 28) + 28) % 28) - 14
  }

  playerX(): number {
    return this.fromX + (this.x - this.fromX) * this.hop
  }

  playerRow(): number {
    return this.fromRow + (this.row - this.fromRow) * this.hop
  }

  step(dt: number): void {
    const key = this.hop >= 1 || this.pending === 5 ? this.pending : 0

    if (key) {
      this.pending = 0
    }

    if (key === 5) {
      this.state = this.x = this.row = this.fromX = this.fromRow = 0
      this.hop = 1

      return
    }

    if (this.state !== 0) {
      return
    }

    this.time += dt
    if (this.hop >= 1 && key > 0) {
      this.fromX = this.x
      this.fromRow = this.row
      if (key === 1 && this.row < 8) {
        this.row++
      }

      if (key === 2 && this.row > 0) {
        this.row--
      }

      if (key === 3 && this.x > -5) {
        this.x--
      }

      if (key === 4 && this.x < 5) {
        this.x++
      }

      if (this.x !== this.fromX || this.row !== this.fromRow) {
        this.hop = 0
      }
    }

    this.hop = Math.min(1, this.hop + dt * 7)

    for (let i = 0; i < 24; i++) {
      if (
        Math.abs(this.rows[Math.floor(i / 4)] - this.playerRow()) < 0.53 &&
        Math.abs(this.carX(i) - this.playerX()) < 1.05
      ) {
        this.state = 1

        return
      }
    }

    if (this.hop === 1) {
      this.best = Math.max(this.best, this.row)
      if (this.row === 8) {
        this.state = 2
      }
    }
  }

  get result(): string {
    return this.state === 1 ? 'SPLAT!' : 'ACROSS!'
  }
}

export const gameStore = new GameStore()
