import { Component } from '@geastack/core'
import { relayApp } from '../../controllers/RelayController'
import { ui } from '../../stores/UiStore'
import { QrCode } from './QrCode'

// First boot: no Wi-Fi yet. The device is its own access point; joining it
// opens the dashboard (captive portal), where the home network is chosen.
export class SetupScreen extends Component {
  template() {
    return (
      <div class="screen setup">
        <div class="setup-join">
          <span class="setup-ssid">{ui.setupSsid}</span>
          {ui.setupQrSize > 0 ? <QrCode runs={ui.setupQrRuns} size={ui.setupQrSize} fit={280} /> : null}
        </div>
        <span class="setup-step">Scan to join, then open the page</span>
        <span class="setup-address">or go to {ui.setupAddress}</span>
        {ui.setupError.length > 0 ? <span class="setup-error">{ui.setupError}</span> : null}
        <button class="btn btn-secondary setup-skip" onClick={() => relayApp.tapShowHistory()}>
          <span class="btn-text">Notifications</span>
        </button>
      </div>
    )
  }
}
