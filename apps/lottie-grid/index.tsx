import { mount } from '@geastack/core'
import { App } from './components/App'
import { fps } from './stores/FpsStore'

mount(App)

// Counts rendered frames and shows the rate twice a second.
let windowStartMs = 0
let windowFrames = 0
requestAnimationFrame(function count(timestampMs: number) {
  if (windowStartMs === 0) windowStartMs = timestampMs
  windowFrames++
  const elapsedMs = timestampMs - windowStartMs
  if (elapsedMs >= 500) {
    fps.text = 'FPS ' + Math.round((windowFrames * 1000) / elapsedMs)
    windowFrames = 0
    windowStartMs = timestampMs
  }

  requestAnimationFrame(count)
})
