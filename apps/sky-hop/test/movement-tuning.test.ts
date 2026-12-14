import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const source = readFileSync(resolve(__dirname, '..', 'src/game.ts'), 'utf8')

function numberConst(name: string): number {
  const match = source.match(new RegExp(`const ${name} = ([0-9.]+)`))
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
describe('Sky Hop canvas movement tuning', () => {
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
    expect(groundTerminalSpeed).toBeGreaterThanOrEqual(maxSpeed * 0.8)
  })

  it('keeps the ground grippier than the air', () => {
    expect(groundFriction).toBeLessThan(airFriction)
  })
})

const { display } = vi.hoisted(() => ({ display: { getDevicePixelRatio: (): number => 1 } }))
vi.mock('@geastack/core', () => ({ Display: display }))
vi.mock('../src/runtime', () => ({
  DISPLAY_WIDTH: 450, DISPLAY_HEIGHT: 600,
  usesTallControlsLayoutFor: () => false, gameViewHeightFor: () => 600
}))

it.each([1, 1.5, 2])('handles brief Reset and Jump presses at %sx while moving', async scale => {
  display.getDevicePixelRatio = () => scale
  const handlers = new Map<string, (event: object) => void>()
  const addEventListener = (name: string, handler: (event: object) => void) => handlers.set(name, handler)
  vi.stubGlobal('document', { addEventListener, body: { addEventListener } })
  try {
    const { bindInput, getControlButtons } = await import('../src/input')
    const input = bindInput()
    const press = (id: string, pointerId: number) => {
      const button = getControlButtons().find(control => control.id === id)!
      const event = { pointerId, clientX: Math.round((button.x + button.w / 2) / scale), clientY: Math.round((button.y + button.h / 2) / scale), preventDefault() {} }
      handlers.get('pointerdown')!(event)
      return () => handlers.get('pointerup')!(event)
    }
    press('restart', 1)()
    input.poll()
    expect(input.restart).toBe(true)
    const release = press('right', 1)
    handlers.get('keydown')!({ keyCode: 13 })
    handlers.get('keyup')!({ keyCode: 13 })
    input.poll()
    expect([input.restart, input.right, input.jump]).toEqual([false, true, true])
    input.poll()
    expect(input.jump).toBe(false)
    press('jump', 2)()
    input.poll()
    expect(input.right && input.jump).toBe(true)
    release()
  } finally {
    vi.unstubAllGlobals()
  }
})
