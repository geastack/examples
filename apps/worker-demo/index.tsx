import { mount } from '@geastack/core'
import './styles.css'
import { App } from './components/App'
import { demo } from './stores/DemoStore'

mount(App)
demo.start()

// The UI's own frame loop. The frame count logged beside each result shows how
// many frames ran while the worker computed: on a multi-core target the UI
// keeps animating, on the RP2350 (whose workers share core 0) it pauses for
// each job.
requestAnimationFrame(function loop() {
  demo.tick()
  requestAnimationFrame(loop)
})
