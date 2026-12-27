import { Component } from '@geastack/core'
import { watch } from '../stores/WatchStore'
import './watch.css'

const size = Math.min(window.innerWidth, window.innerHeight)
const digits = Math.round(size * 0.25)
const detail = Math.round(size * 0.05)

export class App extends Component {
  template() {
    return (
      <div class="face">
        <span class="battery" style={{ fontSize: detail }}>{watch.battery}</span>
        <span class="brand" style={{ fontSize: detail }}>GeaOS</span>
        <div class="time">
          <span class="hours" style={{ fontSize: digits }}>{watch.hh}</span>
          <span
            id="wf-colon"
            class="colon"
            data-anim="opacity"
            data-anim-from="255"
            data-anim-to="60"
            data-anim-dur="1000"
            data-anim-ease="ease-in-out"
            data-anim-dir="alternate"
            data-anim-iter="-1"
            style={{ fontSize: digits }}
          >
            :
          </span>
          <span class="minutes" style={{ fontSize: digits }}>{watch.mm}</span>
        </div>
        <span class="seconds" style={{ fontSize: Math.round(size * 0.1) }}>{watch.ss}</span>
        <span class="date" style={{ fontSize: Math.round(size * 0.065) }}>{watch.date}</span>
        <span class="notification" style={{ fontSize: detail }}>{watch.notification}</span>
      </div>
    )
  }
}
