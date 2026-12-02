import { mount } from '@geastack/core'
import { App } from './components/App'
import { relay } from './stores/RelayStore'

// Forwarding runs in Android services (NotificationRelay); this app only sets
// it up and shows its state, so a once-a-second refresh is plenty.
relay.init()
mount(App)

setInterval(() => {
  relay.refresh()
}, 1000)
