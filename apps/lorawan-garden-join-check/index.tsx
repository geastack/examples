import { Component, Display, LoRa, Store, mount } from '@geastack/core'
import { devEui } from '../../shared/garden-device'
import './styles.css'

class Check extends Store {
  state = 'Opening radio'
  info = '868.1 MHz   /   SF9   /   BW125'
  nonce = ''
  tag = ''
}
const check = new Check()
class Panel extends Component {
  template() {
    return <div class="screen">
      <span>{check.state}</span><span>{check.info}</span>
      <span>{check.nonce}</span><span>{check.tag}</span>
    </div>
  }
}
async function listen() {
  try {
    await LoRa.open({frequency: 868100000, spreadingFactor: 9, syncWord: 0x34})
    check.state = 'Listening for E290'
    LoRa.onMessage(packet => {
      const b = packet.data
      if (b.length !== 23 || b[0] !== 0) return
      for (let i = 0; i < 8; i++) {
        if (b[9 + i] !== devEui[7 - i] || b[1 + i] !== 0) return
      }
      check.state = 'E290 join request'
      check.info = packet.rssi + ' dBm    ' + packet.snr + ' dB SNR'
      check.nonce = 'DevNonce   ' + (b[17] + 256 * b[18])
      check.tag = 'MIC   ' + b[19] + '  ' + b[20] + '  ' + b[21] + '  ' + b[22]
    })
  } catch (error) {
    check.state = 'Radio error'
    check.info = String(error)
  }
}
Display.setFrameRate(10)
mount(Panel)
listen()
