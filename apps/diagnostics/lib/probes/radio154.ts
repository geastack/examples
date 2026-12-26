import { Ieee802154 } from '@geastack/core'

// A network whose frames reached the 802.15.4 radio.
export interface RadioNetwork {
  pan: string
  channel: number
  rssi: number
}

const FIRST_CHANNEL = 11
const LAST_CHANNEL = 26
const MEASURE_MS = 20
// How long a Zigbee device waits for the answers to a beacon request.
const LISTEN_MS = 140

// Goes once over the band: how busy each channel is, then which networks answer
// a beacon request there. The request is the same broadcast a new Zigbee device
// sends to find its network, and routers answer it with their network's id.
export class RadioScan {
  running = false
  channel = FIRST_CHANNEL
  frames = 0
  asked = 0
  failed = 0
  quietChannel = 0
  quietEnergy = 0
  busyChannel = 0
  busyEnergy = 0
  networks: RadioNetwork[] = []
  private measuring = false
  private listenUntil = 0
  private buffer = new Uint8Array(125)

  start(): boolean {
    if (!Ieee802154.open({ channel: FIRST_CHANNEL, promiscuous: true })) return false
    this.running = true
    this.channel = FIRST_CHANNEL
    this.frames = 0
    this.asked = 0
    this.failed = 0
    this.quietChannel = 0
    this.busyChannel = 0
    this.networks = []
    this.measuring = Ieee802154.measureEnergy(MEASURE_MS)
    return true
  }

  stop(): void {
    this.running = false
    Ieee802154.close()
  }

  step(now: number): void {
    if (!this.running) return
    if (this.measuring) {
      const energy = Ieee802154.energy()
      if (Number.isNaN(energy)) return
      this.measuring = false
      this.recordEnergy(energy)
      const request = new Uint8Array([0x03, 0x08, this.channel, 0xff, 0xff, 0xff, 0xff, 0x07])
      if (Ieee802154.send(request) != request.length) this.failed++
      this.listenUntil = now + LISTEN_MS
      return
    }
    let length = Ieee802154.receive(this.buffer)
    while (length > 0) {
      this.frames++
      this.recordNetwork(length, Ieee802154.rssi())
      length = Ieee802154.receive(this.buffer)
    }
    if (now < this.listenUntil) return
    if (Ieee802154.sendStatus() == 'sent') this.asked++
    else this.failed++
    if (this.channel == LAST_CHANNEL) {
      this.stop()
      return
    }
    this.channel++
    Ieee802154.setChannel(this.channel)
    this.measuring = Ieee802154.measureEnergy(MEASURE_MS)
  }

  private recordEnergy(energy: number): void {
    if (this.quietChannel == 0 || energy < this.quietEnergy) {
      this.quietChannel = this.channel
      this.quietEnergy = energy
    }
    if (this.busyChannel == 0 || energy > this.busyEnergy) {
      this.busyChannel = this.channel
      this.busyEnergy = energy
    }
  }

  private recordNetwork(length: number, rssi: number): void {
    if (length < 5) return
    const type = this.buffer[0] & 7
    const addressed = (this.buffer[1] & 0x0c) != 0
    // An acknowledgement carries no network, and the 2015 frame format moves it.
    if (type == 2 || (this.buffer[1] & 0x30) == 0x20 || (type != 0 && !addressed)) return
    const id = this.buffer[3] | (this.buffer[4] << 8)
    if (id == 0xffff) return
    const pan = id.toString(16).toUpperCase().padStart(4, '0')
    for (const network of this.networks) {
      if (network.pan == pan && network.channel == this.channel) {
        if (rssi > network.rssi) network.rssi = rssi
        return
      }
    }
    this.networks.push({ pan, channel: this.channel, rssi })
  }
}
