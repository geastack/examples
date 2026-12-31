import { mount } from '@geastack/core'
import { App } from './src/components/App'
import { gameStore } from './src/stores/GameStore'
import './fonts.css'

mount(App)

document.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) {
    return
  }

  if (gameStore.keyDown(event.keyCode)) {
    event.preventDefault()
  }
})
