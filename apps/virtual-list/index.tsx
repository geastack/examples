import { Display, mount } from '@geastack/core'
import './styles.css'
import { App } from './components/App'
import { scrollProbe } from './stores/VirtualScrollStore'

// Row indices and live telemetry change continuously. Caching whole labels
// retains each sprite slot's largest bitmap and RLE buffers on both cores.
Display.setTextRasterCache(false)
// Let the next tick start immediately after a long transfer. VSync paces both views.
Display.setFrameRate(120)
Display.setVSync(true)
// CO5300 direct PSRAM TX: packed 410px RGB565 rows are 820 bytes, so
// row starts realign every 16 rows. Keep the flush height a multiple of
// 16; 56 creates a repeated 8-row staged tail that shows as bands.
Display.setFlushConfig({ rows: 48, depth: 3 })

scrollProbe.init()
mount(App)
scrollProbe.track()
