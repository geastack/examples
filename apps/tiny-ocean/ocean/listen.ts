import type { Water } from './water'

// What the water tells the sound with each picture (sound.ts), in the words of a
// frame that held the strikes on its way here: how much of it breaks, how fast it
// moves, how many drops fly, how many pockets of air rise, and how hard the hull
// was hit.
export const heardAt: i32 = 13
export const heardWords: i32 = 5

// Eight particles lie next to each other in the memory, so they come together.
const together: i32 = 8
const goes: i32 = 20

export class Ear {
  at: i32 = 0
  // How fast the boat went up or down in the picture before.
  hull: f32 = 0

  // Asks 160 particles, others each time: the sound evens it out.
  listen(water: Water, heard: Int32Array) {
    const { foam, u, v } = water
    const last: i32 = water.count - together
    let breaking: i32 = 0
    let moving: i32 = 0

    for (let go: i32 = 0; go < goes; go++) {
      // A small sea has fewer particles than one stride.
      this.at += 2728
      while (last > 0 && this.at > last) {
        this.at -= last
      }

      const first: i32 = this.at & -together

      for (let n: i32 = first; n < first + together; n++) {
        const along: i32 = u[n]
        const down: i32 = v[n]
        const speed: i32 = (along < 0 ? -along : along) + (down < 0 ? -down : down)

        moving += speed
        breaking += speed * (foam[n] & 1023)
      }
    }

    const hit: f32 = water.boatVy - this.hull

    this.hull = water.boatVy
    heard[heardAt] = (breaking / (goes * together)) | 0
    heard[heardAt + 1] = (moving / (goes * together)) | 0
    heard[heardAt + 2] = water.drops
    heard[heardAt + 3] = water.pearls
    heard[heardAt + 4] = ((hit < 0 ? -hit : hit) * 256) | 0
  }
}
