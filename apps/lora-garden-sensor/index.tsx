import { Buttons, Component, Display, Gpio, LoRa, Store, mount } from '@geastack/core'
import { key } from '../../shared/garden-key'
import { readings, chartFrame } from '../../shared/garden-history'
import './styles.css'

class SensorState extends Store {
  value = '--'
  message = 'Starting radio'
  label = 'LoRa 868.5 MHz'
  line = ''
  y = -10
}
const sensor = new SensorState()
const led = new Gpio(45, { mode: 'output' })
let sent = 0
let sending = false
let paused = false
let ready = false
let lastAttempt = -30000

async function sample() {
  if (!ready || paused || sending || performance.now() - lastAttempt < 30000) return
  lastAttempt = performance.now()
  sending = true
  const humidity = Math.round(54 + 12 * Math.sin(sent * 0.72) + 3 * Math.sin(sent * 2.15))
  led.write(true)
  try {
    const window = new Uint8Array(readings.length)
    for (let i = 1; i < readings.length; i++) window[i - 1] = readings[i]
    window[readings.length - 1] = humidity
    await LoRa.sendTo('dashboard', window)
    readings.shift()
    readings.push(humidity)
    sent++
    const chart = chartFrame(0, 1)
    sensor.line = chart.line
    sensor.y = chart.y
    sensor.value = humidity + '%'
    sensor.message = 'Sent #' + sent
  } catch {
    sensor.message = 'Send failed'
  }
  led.write(false)
  sending = false
}

async function start() {
  try {
    await LoRa.open({frequency: 868500000, address: 'garden', key})
    ready = true
    await sample()
  } catch {
    sensor.message = 'Radio error'
  }
}

class Sensor extends Component {
  template() {
    return <div class="screen">
      <div class="row heading"><span>Tomato garden</span><span>{sensor.label}</span></div>
      <div class="row body">
        <span class="value">{sensor.value}</span>
        <div class="info"><span class="title">Humidity</span><span>{sensor.message}</span></div>
      </div>
      <svg width="278" height="36" viewBox="0 0 278 36">
        <path d={sensor.line} fill="none" stroke="#000000" stroke-width="3" stroke-linejoin="round" />
        <circle cx="274" cy={sensor.y} r="4" fill="#000000" />
      </svg>
    </div>
  }
}
const initial = chartFrame(0, 1)
sensor.line = initial.line
sensor.y = initial.y
Display.setFrameRate(10)
mount(Sensor)
start()
let held = false
setInterval(() => {
  const pressed = Buttons.pressed('User')
  if (pressed && !held) {
    paused = !paused
    sensor.label = paused ? 'PAUSED' : 'LoRa 868.5 MHz'
  }
  held = pressed
  sample()
}, 200)
