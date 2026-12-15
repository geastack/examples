import { Component, Display, LoRa, Store, mount } from '@geastack/core'
import './styles.css'

class Server extends Store {
  state = 'Standby'
  info = '868.1 MHz   /   SF9   /   BW125'
  detail = 'LoRaWAN 1.0.4'
}
const server = new Server()
class Panel extends Component {
  template() {
    return <div class="screen">
      <span>Tomato garden    /    Local OTAA</span>
      <span class="status">{server.state}</span>
      <span>{server.info}</span><span>{server.detail}</span>
    </div>
  }
}
// The radio must handle RX1 even while the opening screen is visible.
let joinDetail = ''
function showJoin() {
  if (server.state !== 'Listening' || !joinDetail) return
  server.state = 'Join accept'
  server.info = 'Waiting for uplink'
  server.detail = joinDetail
}
function showListening() {
  if (server.state !== 'Standby') return
  server.state = 'Listening'
  setTimeout(showJoin, 3000)
}
async function listen() {
  try {
    await LoRa.open({frequency:868100000, spreadingFactor:9, syncWord:0x34, transmitPower:2})
    setTimeout(showListening, 10000)
    LoRa.onMessage(packet => {
      const b = packet.data
      if (b.length !== 3) return
      const signal = '    ' + packet.rssi + ' dBm'
      if (b[0] === 1) {
        joinDetail = (b[2] ? 'TX failed' : 'Sent') + signal
        if (server.state === 'Listening') showJoin()
        return
      }
      server.state = b[1] + '% humidity'
      server.info = 'Verified uplink   /   Port 1'
      server.detail = (b[2] ? 'TX failed' : 'ACK sent') + signal
    })
  } catch (error) {
    server.state = 'Radio error'
    server.info = String(error)
  }
}
Display.setFrameRate(10)
mount(Panel)
listen()
