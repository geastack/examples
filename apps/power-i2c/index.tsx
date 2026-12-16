import { Component, Display, mount, Power, Store } from '@geastack/core'
import I2C from 'embedded:io/i2c'
import './styles.css'

class Report extends Store {
  wake = Power.wakeReason()
  bus = 'Checking I2C'
  panel = 'Checking panel'
}
const report = new Report()
class Diagnostics extends Component {
  template() {
    return <div class="screen">
      <div>Wake / {report.wake}</div>
      <div>{report.bus}</div>
      <div>{report.panel}</div>
    </div>
  }
}
mount(Diagnostics)
setTimeout(async () => {
  try {
    const sensor = new I2C.Async({ address: 0x76, target: 'QuickLink' })
    sensor.format = 'buffer'
    report.bus = 'No sensor at 0x76'
    const id = new Uint8Array(1)
    let identified = false
    try {
      // Keep the bus for a repeated START across two separate operations.
      const address = new Uint8Array([0xd0])
      await sensor.write(address.buffer, false)
      await sensor.read(new DataView(id.buffer))
      identified = true
    } catch { console.log('No response at 0x76') }
    const status = new Int8Array(1)
    sensor.writeRead(new Uint8Array([0xf3]), status, false, (error, data, count) => {
      if (!error && data === status && count === 1 && identified) report.bus = 'ID ' + id[0] + ' status ' + (status[0] & 255)
      console.log(error ? 'I2C status unavailable' : 'I2C status received')
    })
    sensor.close(function (error) {
      console.log(!error && this.target === 'QuickLink' ? 'I2C closed' : 'I2C close failed')
    })
  } catch { report.bus = 'Bus unavailable' }
  console.log(report.wake + ' ' + report.bus)
}, 500)
setTimeout(() => {
  Display.sleep()
  const asleep = !Display.awake()
  setTimeout(() => {
    Display.wake()
    report.panel = asleep && Display.awake() ? 'Panel awake' : 'No panel control'
    console.log(report.panel + ' radio=' + Power.sleepRadio())
    if (report.wake === 'cold') setTimeout(() => Power.deepSleep({ seconds: 3 }), 6000)
  }, 1000)
}, 5000)
