import { Component, mount, Store } from '@geastack/core'
import { Accelerometer, Magnetometer, BME280 } from '@geastack/sensors'
import './styles.css'

class Report extends Store {
  motion = 'Waiting'
  field = 'No magnetometer'
  weather = 'No BME280'
}
const report = new Report()
class Sensors extends Component {
  template() {
    return <div class="screen">
      <div>{report.motion}</div>
      <div>{report.field}</div>
      <div>{report.weather}</div>
    </div>
  }
}
mount(Sensors)
const motion = new Accelerometer()
motion.onChange(m => { report.motion = m.z.toFixed(2) + ' m/s² Z' }, 250)
try {
  const field = new Magnetometer()
  try { report.field = field.sample().x.toFixed(1) + ' µT X' } finally { field.close() }
} catch { console.log('No field reading') }
try {
  const weather = new BME280()
  setTimeout(() => {
    try {
      const w = weather.sample()
      report.weather = w.thermometer.temperature.toFixed(1) + ' °C ' + w.hygrometer.humidity.toFixed(0) + '% RH'
    } catch { console.log('No weather reading') }
    weather.close()
  }, 100)
} catch { console.log('No BME280') }
