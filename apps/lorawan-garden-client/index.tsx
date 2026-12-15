import { Component, Display, LoRaWAN, Store, mount } from '@geastack/core'
import { joinEui, devEui, appKey, nwkKey, version } from '../../shared/garden-otaa'
import './styles.css'

class Link extends Store {
  status = 'Joining'
  detail = 'Waiting for join accept'
  tries = 0
}
const link = new Link()

async function connect() {
  link.tries++
  link.status = 'Joining'
  link.detail = 'OTAA attempt ' + link.tries + ' of 3'
  try {
    if (version === '1.0.4') {
      await LoRaWAN.join({ region: 'EU868', joinEui, devEui, appKey })
    } else {
      await LoRaWAN.join({ region: 'EU868', joinEui, devEui, appKey, nwkKey })
    }
  } catch (error) {
    link.status = 'Join failed'
    link.detail = String(error)
    if (link.tries < 3) setTimeout(connect, link.tries * 120000)
    return
  }
  link.status = 'Joined'
  link.detail = 'Sending humidity on port 1'
  try {
    await LoRaWAN.send(1, new Uint8Array([64]), true)
    link.status = 'Uplink sent'
    link.detail = '64% humidity   /   Port 1'
  } catch (error) {
    link.status = 'Uplink failed'
    link.detail = String(error)
  }
}

class Station extends Component {
  template() {
    return <div class="screen">
      <div class="row heading"><span>Tomato garden</span><span>{version}</span></div>
      <div class="row status">{link.status}</div>
      <div class="row detail">{link.detail}</div>
    </div>
  }
}
Display.setFrameRate(10)
mount(Station)
connect()
