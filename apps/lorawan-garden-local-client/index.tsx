import { Component, Display, Lottie, type LottieHandle, LoRaWAN, Store, mount } from '@geastack/core'
import { joinEui, devEui, appKey } from '../../shared/local-otaa'
import './styles.css'

class Link extends Store {
  status = 'Standby'
  detail = 'Local OTAA  /  EU868  /  SF9'
}
const link = new Link()
async function connect() {
  try {
    await LoRaWAN.join({region:'EU868', joinEui, devEui, appKey})
    station?.seedling?.seek(39)
    link.status = 'Joined'
    link.detail = 'Waiting for uplink slot'
    await LoRaWAN.send(1, new Uint8Array([64]), true)
    link.status = '64% sent'
    link.detail = 'Humidity  /  Port 1'
  } catch (error) {
    station?.seedling?.stop()
    link.status = LoRaWAN.joined() ? 'Send failed' : 'Join failed'
    link.detail = String(error)
  }
}
let station: Station | null = null
class Station extends Component {
  seedling: LottieHandle | null = null
  onAfterRender() {
    station = this
  }
  template() {
    return <div class="screen">
      <div class="row heading"><span>Tomato garden</span><span>E290</span></div>
      <div class="row status"><span>{link.status}</span><Lottie class="seedling" src="animations/seedling.json" lottieRef={this.seedling} /></div>
      <div class="row detail">{link.detail}</div>
    </div>
  }
}
Display.setFrameRate(5)
mount(Station)
// Allow the first e-paper refresh to finish and the T190 to show Listening.
setTimeout(() => {
  link.status = 'Joining T190'
  station?.seedling?.play()
  setTimeout(connect, 3000)
}, 12000)
