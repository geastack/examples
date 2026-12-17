import { Component } from '@geastack/core'
import { probe } from './ProbeStore'

export class App extends Component {
  template() {
    return (
      <div class="probe">
        <span class="probe-title">PhoneLink probe</span>
        <span class="probe-state">{probe.pairingCode ? 'Pairing ' + probe.pairingCode : probe.state}</span>
        <span class="probe-line">{probe.platform + ' ' + probe.peer}</span>
        <span class="probe-line">{'phone ' + probe.clock + '  events ' + probe.count}</span>
        <div class="probe-card" onClick={() => probe.act(true)}>
          <span class="probe-app">{probe.lastKind + ' ' + probe.lastApp}</span>
          <span class="probe-notif-title">{probe.lastTitle}</span>
          <span class="probe-message">{probe.lastMessage}</span>
          <span class="probe-line">{'tap: ' + probe.lastPositive}</span>
        </div>
        <div class="probe-row">
          <div class="probe-button" onClick={() => probe.act(false)}>
            <span class="probe-button-label">{'dismiss ' + probe.lastNegative}</span>
          </div>
          <div class="probe-button" onClick={() => probe.forget()}>
            <span class="probe-button-label">forget</span>
          </div>
        </div>
        <span class="probe-line">{probe.lastAction}</span>
      </div>
    )
  }
}
