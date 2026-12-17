import { mount } from '@geastack/core'
import { App } from './components/App'
import { probe } from './components/probe'

probe.init()
mount(App)

// One tick drives the idle timeout, the simulated notifications and the clock.
setInterval(() => {
  probe.tick()
}, 250)
