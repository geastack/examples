import { mount, Profiler } from '@geastack/core'
import './styles.css'
import { App } from './components/App'
import { bench } from './stores/BenchStore'

mount(App)

// One workload per frame keeps the task watchdog fed; stop requesting frames
// once done so an idle rAF spin does not pin the main task.
// Start 12 s after boot so a host that reattaches after the flash's own
// restart sees every row (a GEADEV reboot would roll an unvalidated OTA image
// back to the previous slot).
const startUs = Profiler.nowUs() + 12000000
let flushFrames = 0
requestAnimationFrame(function loop(timestampMs: number) {
  if (Profiler.nowUs() < startUs) {
    requestAnimationFrame(loop)
    return
  }
  bench.runNext()
  if (bench.status !== 'done' || flushFrames++ < 6) requestAnimationFrame(loop)
})
