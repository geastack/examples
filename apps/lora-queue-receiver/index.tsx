import { Component, Display, LoRa, Store, mount } from '@geastack/core'
import './styles.css'

class Report extends Store {
  timing = 'Testing timers'
  status = 'Opening'
  order = ''
}
const report = new Report()
class Receiver extends Component {
  template() {
    return <div class="screen">
      <div>{report.timing}</div>
      <div class="order">{report.order}</div>
      <div>{report.status}</div>
    </div>
  }
}
async function listen() {
  try {
    await LoRa.open({ frequency: 868500000, spreadingFactor: 7, transmitPower: 2 })
    report.status = 'Listening'
    let start = 0
    LoRa.onMessage(packet => {
      const data = packet.data
      if (data.length !== 4 || data[0] !== 71 || data[1] !== 69 || data[2] !== 65) return
      if (data[3] === 1) { start = Date.now(); report.order = '' }
      report.order += (report.order ? ' > ' : '') + data[3]
      report.status = (report.order === '1 > 2 > 3' ? (Date.now() - start) + ' ms' : 'Received') + '  /  ' + packet.rssi + ' dBm'
      console.log(report.order)
    })
  } catch (error) { report.status = String(error) }
}
Display.setBrightness(50)
Display.setFrameRate(1)
mount(Receiver)
listen()

// Start after boot and count timer callbacks inside half a display period.
setTimeout(() => {
  const start = Date.now()
  let ticks = 0
  let nested = 0
  const interval = setInterval(() => { ticks++ }, 10)
  setTimeout(async () => {
    await Promise.resolve(1)
    setTimeout(() => { nested = Date.now() - start }, 15)
  }, 20)
  setTimeout(() => {
    clearInterval(interval)
    report.timing = ticks + ' ticks / ' + (Date.now() - start) + ' ms / ' + nested + ' ms'
    console.log(report.timing)
  }, 505)
}, 1200)
