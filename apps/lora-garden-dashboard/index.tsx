import { Component, Lottie, type LottieHandle, Display, LoRa, Store, mount } from '@geastack/core'
import { key } from '../../shared/garden-key'
import { readings, chartFrame } from '../../shared/garden-history'
import './styles.css'

class Garden extends Store {
  reading = '--'
  status = 'STARTING'
  age = 'No reading yet'
  signal = '868.5 MHz'
  line = ''
  area = ''
  y = -10
  history = 'Waiting for sensor'
  range = ''
}
const garden = new Garden()
let sequence = 0
function draw(previous: number, progress: number) {
  const chart = chartFrame(previous, progress)
  garden.line = chart.line
  garden.area = chart.area
  garden.y = chart.y
  garden.range = chart.range
}
draw(0, 1)

function slide(id: number, previous: number, start: number) {
  if (id !== sequence) return
  const t = Math.min(1, (performance.now() - start) / 650)
  draw(previous, t * t * (3 - 2 * t))
  if (t < 1) setTimeout(() => slide(id, previous, start), 33)
}

let received = -1
function ageLabel() {
  if (received < 0) return
  const seconds = Math.floor((performance.now() - received) / 1000)
  garden.status = seconds >= 75 ? 'STALE' : 'LIVE'
  garden.age = 'Read ' + (seconds < 60 ? seconds + 's ago' : Math.floor(seconds / 60) + 'm ago')
}

class Dashboard extends Component {
  plant: LottieHandle | null = null
  started = false

  onAfterRender() {
    if (this.started) return
    this.started = true
    this.listen()
    setInterval(() => {
      const previous = garden.status
      ageLabel()
      if (previous !== garden.status) this.animate()
    }, 1000)
  }

  animate() {
    this.plant?.setLoop(garden.status === 'LISTENING' || garden.status === 'STALE')
    this.plant?.playSegments([0, 48])
  }

  async listen() {
    try {
      await LoRa.open({ frequency: 868500000, address: 'dashboard', key })
      garden.status = 'LISTENING'
      this.animate()
      LoRa.onMessage(packet => {
        if (packet.from !== 'garden' || packet.data.length !== readings.length) return
        for (let i = 0; i < readings.length; i++) {
          if (packet.data[i] > 100) return
        }
        const previous = readings[0]
        for (let i = 0; i < readings.length; i++) readings[i] = packet.data[i]
        const value = readings[readings.length - 1]
        received = performance.now()
        sequence++
        slide(sequence, previous, received)
        garden.history = 'Recent humidity'
        garden.signal = Math.round(packet.rssi) + ' dBm'
        garden.reading = value + ''
        ageLabel()
        this.animate()
      })
    } catch {
      garden.status = 'RADIO ERROR'
      this.animate()
    }
  }

  template() {
    return <div class="screen">
      <div class="row heading"><span>Tomato garden</span><span class="status">{garden.status}</span></div>
      <div class="row metric">
        <Lottie class="plant" src="animations/tomato.json" autoplay loop lottieRef={this.plant} />
        <div class="reading"><span>{garden.reading}</span><span class="unit">%</span></div>
        <div class="details"><span class="label">Humidity</span><span>{garden.age}</span><span>{garden.signal}</span></div>
      </div>
      <div class="row strip"><span>{garden.history}</span><span>{garden.range}</span></div>
      <svg width="278" height="36" viewBox="0 0 278 36">
        <path d={garden.area} fill="#354725" />
        <path d={garden.line} fill="none" stroke="#c4f66e" stroke-width="2.5" stroke-linejoin="round" />
        <circle cx="274" cy={garden.y} r="4" fill="#f6b274" />
      </svg>
    </div>
  }
}
Display.setFrameRate(30)
mount(Dashboard)
