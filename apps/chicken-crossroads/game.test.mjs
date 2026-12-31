import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GameStore } from './src/stores/GameStore.ts'

function hop(g, key) {
  g.keyDown(key)

  for (let i = 0; i < 9; i++) {
    g.step(1 / 60)
  }
}

test('the starting strip is safe and movement stays inside the hedges', () => {
  const g = new GameStore()

  hop(g, 40)
  assert.equal(g.row, 0)

  for (let i = 0; i < 8; i++) {
    hop(g, 37)
  }

  assert.equal(g.x, -5)

  for (let i = 0; i < 13; i++) {
    hop(g, 39)
  }

  assert.equal(g.x, 5)
  assert.equal(g.state, 0)
})

test('a collision ends play until restart and keeps the best completed hop', () => {
  const g = new GameStore()

  g.time = 1
  hop(g, 38)
  assert.equal(g.best, 1)

  for (let i = 0; i < 180; i++) {
    g.step(1 / 60)
  }

  assert.equal(g.state, 1)
  assert.equal(g.result, 'SPLAT!')
  hop(g, 38)
  assert.equal(g.row, 1)
  hop(g, 82)
  assert.deepEqual([g.row, g.x, g.state, g.best], [0, 0, 0, 1])
})

test('a timed crossing wins and restart returns to the verge', () => {
  const g = new GameStore()

  for (let i = 0; i < 36; i++) {
    g.step(1 / 60)
  }

  for (let i = 0; i < 8; i++) {
    hop(g, 38)
  }

  assert.deepEqual([g.row, g.best, g.state], [8, 8, 2])
  assert.equal(g.result, 'ACROSS!')
  hop(g, 82)
  assert.deepEqual([g.row, g.best, g.state], [0, 8, 0])
})

test('cars loop at both edges without changing spacing', () => {
  const g = new GameStore()

  for (let tick = 0; tick < 6000; tick++) {
    g.step(1 / 60)

    for (let i = 0; i < 24; i++) {
      const x = g.carX(i)

      assert.ok(x >= -14 && x < 14)
      if (i % 4) {
        assert.ok(Math.abs(((x - g.carX(i - 1) + 28) % 28) - 7) < 1e-8)
      }
    }
  }
})

test('a queued hop waits for landing and restart takes priority', () => {
  const g = new GameStore()

  g.keyDown(65)
  g.step(1 / 60)
  g.keyDown(68)

  for (let i = 0; i < 8; i++) {
    g.step(1 / 60)
  }

  assert.equal(g.x, -1)
  g.step(1 / 60)
  assert.equal(g.x, 0)
  g.keyDown(87)
  g.keyDown(82)
  g.keyDown(68)
  g.step(1 / 60)
  assert.deepEqual([g.x, g.row, g.hop, g.pending], [0, 0, 1, 0])
})

test('game keys remain consumed during repeats, game over and restart', () => {
  const g = new GameStore()

  for (const code of [37, 38, 39, 40, 65, 68, 83, 87, 82]) {
    assert.equal(g.keyDown(code), true)
    assert.equal(g.keyDown(code), true)
  }

  assert.equal(g.keyDown(9), false)
  assert.equal(g.keyDown(88), false)
  assert.equal(g.pending, 5)
  g.step(1 / 60)
  g.state = 1
  assert.equal(g.keyDown(38), true)
  assert.equal(g.pending, 0)
})
