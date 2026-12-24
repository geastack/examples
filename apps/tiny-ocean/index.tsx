import { Display, mount } from '@geastack/core'
import { App } from './components/App'
import { drawOcean } from './ocean/ocean'

Display.setFrameRate(60)
Display.setVSync(false)
Display.setFlushConfig({ rows: 24, depth: 2 })
Display.setBrightness(80)
mount(App)

requestAnimationFrame(function loop() {
  drawOcean()
  requestAnimationFrame(loop)
})
