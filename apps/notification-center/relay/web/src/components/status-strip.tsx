import { Component } from '@geajs/core'
import app from '../stores/app-store'
import { isLinked, phoneLabel, signalBars } from '../format'

export default class StatusStrip extends Component {
  template() {
    const { status, online } = app
    const bars = signalBars(status.wifi.rssi)
    const linked = isLinked(status.phone.state)
    return (
      <div class="strip">
        <span class={`chip ${online ? 'is-live' : 'is-down'}`} title={online ? 'Connected to Relay' : 'Relay is out of reach'}>
          <span class="pulse" />
          {online ? 'Live' : 'Offline'}
        </span>
        <span class={`chip ${linked ? 'is-good' : ''}`} title={status.phone.peerName || 'Phone'}>
          {phoneLabel(status.phone.state)}
        </span>
        <span class="chip" title={status.wifi.ssid ? `${status.wifi.ssid} ${status.wifi.rssi} dBm` : 'Wi-Fi'}>
          <span class={`bars b${bars}`} aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          {status.wifi.mode === 'ap' ? 'Setup AP' : status.wifi.ssid || 'Wi-Fi'}
        </span>
        <span class={`chip ${status.battery <= 15 && !status.charging ? 'is-warn' : ''}`} title="Battery">
          <span class="batt" aria-hidden="true">
            <span class="batt-fill" style={{ width: `${Math.max(4, Math.min(100, status.battery))}%` }} />
          </span>
          {status.charging ? `${status.battery}% ⚡` : `${status.battery}%`}
        </span>
      </div>
    )
  }
}
