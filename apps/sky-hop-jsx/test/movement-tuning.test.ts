import { describe, expect, it, vi, beforeAll, afterAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const source = readFileSync(resolve(__dirname, '..', 'constants.tsx'), 'utf8')

function numberConst(name: string): number {
  const match = source.match(new RegExp(`export const ${name} = ([0-9.]+)`))
  if (!match) throw new Error(`Missing numeric constant ${name}`)
  return Number(match[1])
}

// Tuning guard, not a unit test: these four constants interact, and a plausible
// edit to any one of them can leave the player unable to build up ground speed.
// The terminal speed is the fixed point of `v = (v + a) * friction`, so it is
// `friction * a / (1 - friction)`, capped at MAX_SPEED.
//
// This used to live in geastack/core, which has nothing to do with it and was
// reaching into this repo by a sibling-checkout path.
describe('Sky Hop JSX movement tuning', () => {
  const moveAccel = numberConst('MOVE_ACCEL')
  const groundFriction = numberConst('GROUND_FRICTION')
  const airFriction = numberConst('AIR_FRICTION')
  const maxSpeed = numberConst('MAX_SPEED')

  const accelPerFrame = moveAccel * (1000 / 60)
  const terminal = (friction: number) =>
    friction >= 1 ? maxSpeed : Math.min(maxSpeed, (friction * accelPerFrame) / (1 - friction))

  const groundTerminalSpeed = terminal(groundFriction)
  const airTerminalSpeed = terminal(airFriction)

  it('lets the player reach a usable speed on the ground', () => {
    expect(groundTerminalSpeed).toBeGreaterThanOrEqual(airTerminalSpeed * 0.6)
  })

  it('keeps the ground grippier than the air', () => {
    expect(groundFriction).toBeLessThan(airFriction)
  })
})

describe('directional jumps', () => {
  beforeAll(() => vi.stubGlobal('window', { innerWidth: 410, innerHeight: 502 }))
  afterAll(() => vi.unstubAllGlobals())

  async function groundedPlayer(direction: number) {
    const { GameStore } = await import('../stores/GameStore')
    const game = new GameStore()
    game.init()
    for (let t = 100; t <= 900; t += 16) game.tick(t)
    expect(game.onGround).toBe(1)
    if (direction < 0) game.buttonLeftDown()
    else game.buttonRightDown()
    return game
  }

  for (const direction of [-1, 1]) {
    for (const key of [13, 37, 39]) {
      it('accepts physical key ' + key + ' with touch direction ' + direction, async () => {
        const game = await groundedPlayer(direction)
        const startY = game.playerY
        game.keyDown(key)
        game.tick(916)
        expect(game.playerY).toBeLessThan(startY)
        game.keyDown(key)
        expect(game.jumpQueued).toBe(0)
        game.keyUp(key)
        expect(game.pressRight - game.pressLeft).toBe(direction)
        expect(game.jumpKey).toBe(0)
      })
    }

    it('keeps a tap between frames while holding ' + direction, async () => {
      const game = await groundedPlayer(direction)
      game.buttonJumpDown()
      game.buttonJumpUp()
      game.tick(916)
      expect(game.playerVy).toBeLessThan(0)
      expect(game.pressRight - game.pressLeft).toBe(direction)
      expect(game.jumpBufferMs).toBe(0)
    })

  }

  it('resets a completed course and clears held inputs and queued jumps', async () => {
    const game = await groundedPlayer(1)
    game.buttonJumpDown()
    game.keyDown(13)
    game.won = 1
    game.score = 1
    game.coins[0].collected = 1
    game.cameraX = 120
    game.buttonRestart()
    expect([game.won, game.score, game.coins[0].collected, game.cameraX]).toEqual([0, 0, 0, 0])
    expect([game.pressRight, game.pressJump, game.jumpKey, game.jumpQueued]).toEqual([0, 0, 0, 0])
  })

  it('does not infer a direction after release', async () => {
    const game = await groundedPlayer(1)
    game.buttonRightUp()
    game.buttonJumpDown()
    game.tick(916)
    expect(game.playerVx).toBe(0)
    expect(game.playerVy).toBeLessThan(0)
  })

  it('preserves movement and jump height across slow frames', async () => {
    const fast = await groundedPlayer(1)
    const slow = await groundedPlayer(1)
    fast.buttonJumpDown()
    slow.buttonJumpDown()
    for (let t = 916; t <= 1220; t += 16) fast.tick(t)
    for (let t = 964; t <= 1220; t += 64) slow.tick(t)
    expect(slow.playerX).toBe(fast.playerX)
    expect(slow.playerY).toBe(fast.playerY)
    expect(slow.playerVy).toBe(fast.playerVy)
  })
})
