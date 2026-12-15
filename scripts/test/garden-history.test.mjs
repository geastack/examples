import assert from 'node:assert/strict'
import test from 'node:test'
import { chartFrame, readings } from '../../shared/garden-history.ts'

test('the dashboard scrolls to the exact sensor path without changing the sample window', () => {
  const seed = readings.slice()
  assert.equal(seed.length, 16)
  try {
    const previous = readings.shift()
    readings.push(65)
    const snapshot = readings.slice()
    const frames = Array.from({ length: 21 }, (_, i) => chartFrame(previous, i / 20))
    assert.equal(new Set(frames.map(frame => frame.line)).size, frames.length)
    for (const frame of frames) {
      assert.ok(frame.line.endsWith('274 ' + frame.y))
      assert.ok(frame.y >= 4 && frame.y <= 32)
      assert.ok(frame.area.startsWith(frame.line + ' '))
    }
    assert.deepEqual(frames.at(-1), chartFrame(0, 1))
    assert.deepEqual(readings, snapshot)
  } finally {
    readings.splice(0, readings.length, ...seed)
  }
})
