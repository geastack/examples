import { Component } from '@geastack/core'
import './App.css'
import { relay } from '../stores/RelayStore'
import { SetupSteps } from './SetupSteps'
import { DeviceCard } from './DeviceCard'
import { AppList } from './AppList'

export class App extends Component {
  template() {
    return (
      <div class="app">
        <div class="screen">
          <div class="header">
            <div class="brand">
              <span class="brand-title">Relay</span>
              <span class="brand-sub">Phone notifications on your desk</span>
            </div>
            <div class={{ pill: true, 'pill-good': relay.statusTone == 'good', 'pill-wait': relay.statusTone == 'wait' }}>
              <div class="pill-dot" />
              <span class="pill-label">{relay.statusLabel}</span>
            </div>
          </div>
          <div class={{ card: true, 'unsupported-card': true, 'is-hidden': relay.supported }}>
            <span class="card-title">Not available on this phone</span>
            <span class="card-copy">Relay forwarding needs Android 8 or newer with Bluetooth Low Energy.</span>
          </div>
          <SetupSteps />
          <DeviceCard />
          <AppList />
          <span class="footnote">Forwarding keeps running with this app closed and the phone locked.</span>
        </div>
        <div class={{ toast: true, 'is-visible': relay.toast != '' }}>
          <span class="toast-label">{relay.toast}</span>
        </div>
      </div>
    )
  }
}
