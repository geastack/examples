import { mount } from '@geastack/core'
import { App } from './components/App'
import { game } from './stores/GameStore'

game.init()
mount(App)

// A physical key remains independent of a held direction on single-touch panels.
document.addEventListener('keydown', event => game.keyDown(event.keyCode))
document.addEventListener('keyup', event => game.keyUp(event.keyCode))

requestAnimationFrame(function loop(timestampMs) {
  game.tick(timestampMs)
  requestAnimationFrame(loop)
})
