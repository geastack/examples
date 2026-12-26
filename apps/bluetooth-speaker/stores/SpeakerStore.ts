import { BluetoothSpeaker, Store } from '@geastack/core'

const NAME = 'Geastack Speaker'
const VOLUME_STEP = 5

export class SpeakerStore extends Store {
  running = false
  connected = false
  playing = false
  device = ''
  title = ''
  artist = ''
  volume = 0
  private seen = -1

  open() {
    this.running = BluetoothSpeaker.start(NAME)
    this.refresh()
    setInterval(() => this.refresh(), 100)
  }

  // Off frees the radio and its memory, and hides the speaker from phones.
  switchPower() {
    if (this.running) BluetoothSpeaker.stop()
    else BluetoothSpeaker.start(NAME)
    this.refresh()
  }

  refresh() {
    const seq = BluetoothSpeaker.seq()
    if (seq === this.seen) return
    this.seen = seq
    this.running = BluetoothSpeaker.isRunning()
    this.connected = BluetoothSpeaker.connected()
    this.playing = BluetoothSpeaker.playing()
    this.device = BluetoothSpeaker.device()
    this.title = BluetoothSpeaker.title()
    this.artist = BluetoothSpeaker.artist()
    this.volume = BluetoothSpeaker.volume()
  }

  turn(steps: number) {
    BluetoothSpeaker.setVolume(this.volume + steps * VOLUME_STEP)
    this.refresh()
  }

  playOrPause() {
    if (this.playing) BluetoothSpeaker.pause()
    else BluetoothSpeaker.play()
  }

  next() {
    BluetoothSpeaker.next()
  }

  previous() {
    BluetoothSpeaker.previous()
  }

  get available(): boolean {
    return BluetoothSpeaker.available()
  }

  get state(): string {
    if (!this.available) return 'No Bluetooth audio on this board'
    if (!this.running) return 'Off'
    if (!this.connected) return 'Pair your phone with'
    return this.device
  }

  get heading(): string {
    if (!this.connected) return this.running ? NAME : 'Bluetooth speaker'
    return this.title === '' ? 'Connected' : this.title
  }
}

export const speaker = new SpeakerStore()
