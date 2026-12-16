import { Component, Display, LoRa, Store, mount } from '@geastack/core'
import './styles.css'

class Report extends Store {
  timing = 'Testing timers'
  status = 'Opening'
  elapsed = ''
}
const report = new Report()
class Sender extends Component {
  template() {
    return <div class="screen">
      <div>{report.timing}</div>
      <div>{report.status}</div>
      <div>{report.elapsed}</div>
    </div>
  }
}
async function burst() {
  try {
    await LoRa.open({ frequency: 868500000, spreadingFactor: 7, transmitPower: 2 })
    const data = new Uint8Array([71, 69, 65, 1])
    const start = Date.now()
    const first = LoRa.send(data)
    data[3] = 2
    const second = LoRa.send(data)
    data[3] = 3
    const third = LoRa.send(data)
    data[3] = 0
    const queued = Date.now() - start
    report.status = 'Queued 1, 2, 3'
    await Promise.all([first, second, third])
    report.status = '3 sent'
    report.elapsed = queued + ' ms queue / ' + (Date.now() - start) + ' ms total'
    await LoRa.close()
  } catch (error) { report.status = String(error) }
}
Display.setFrameRate(1)
mount(Sender)
setTimeout(burst, 3000)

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
