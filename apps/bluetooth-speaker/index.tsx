import { Display, mount } from '@geastack/core'
import { App } from './components/App'
import { speaker } from './stores/SpeakerStore'

Display.setBrightness(70)
speaker.open()
mount(App)
