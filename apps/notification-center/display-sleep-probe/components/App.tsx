import { Component } from '@geastack/core'
import { probe, ui } from './probe'
import './App.css'

export class App extends Component {
  template() {
    return (
      <div
        class="probe"
        onKeyDown={event => probe.input(event.code)}
        onTouchStart={() => probe.input('touch')}
      >
        <span class="probe-title">Display sleep probe</span>
        <span class="probe-clock">{ui.clock}</span>
        <span class="probe-status">{ui.status}</span>
        <span class="probe-detail">{ui.detail}</span>
        <span class="probe-detail">{ui.timing}</span>
        <span class="probe-wakes">{'wakes ' + String(ui.wakes)}</span>
      </div>
    )
  }
}
