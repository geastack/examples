import { mount } from '@geastack/core'
import './styles.css'
import { probe } from './ProbeStore'
import { App } from './App'

probe.begin()
mount(App)

requestAnimationFrame(function loop(timestampMs) {
  probe.tick(timestampMs)
  requestAnimationFrame(loop)
})
