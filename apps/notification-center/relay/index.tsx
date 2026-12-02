import { Display, mount } from '@geastack/core'
import './styles.css'
import { App } from './components/App'
import { relayApp } from './controllers/RelayController'
import { monoNow } from './shared/time'

Display.setFrameRate(60)
// CO5300 direct PSRAM TX: packed 410 px RGB565 rows realign every 16 rows, so
// the flush height stays a multiple of 16 (same tuning as the virtual-list app).
Display.setFlushConfig({ rows: 48, depth: 3 })

relayApp.init()
mount(App)

setInterval(() => {
  relayApp.tick(monoNow())
}, 100)
