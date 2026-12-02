import { mount } from '@geastack/core'
import { App } from './components/App'
import { sender } from './stores/SenderStore'

sender.init()
mount(App)

requestAnimationFrame(function loop(timestampMs) {
  sender.tick(timestampMs)
  requestAnimationFrame(loop)
})
