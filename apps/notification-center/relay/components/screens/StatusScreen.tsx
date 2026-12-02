import { Component } from '@geastack/core'
import { relayApp } from '../../controllers/RelayController'
import { ui } from '../../stores/UiStore'
import { QrCode } from './QrCode'

export class StatusScreen extends Component {
  template() {
    return (
      <div class="screen status">
        <div class="status-head">
          <button class="head-back" onClick={() => relayApp.tapBack()}>
            <span class="head-link">Back</span>
          </button>
          <span class="clock clock-small">{ui.clock}</span>
        </div>
        <div class="status-scroll">
          <div class="status-row">
            <span class="status-label">Phone</span>
            <div class="status-value-col">
              <span class="status-value">{ui.phoneLine}</span>
              {ui.phoneDetail.length > 0 ? <span class="status-detail">{ui.phoneDetail}</span> : null}
            </div>
          </div>
          <div class="status-row">
            <span class="status-label">Battery</span>
            <span class="status-value">{ui.batteryText}</span>
          </div>
          <div class="status-row">
            <span class="status-label">Wi-Fi</span>
            <div class="status-value-col">
              <span class="status-value">{ui.wifiLine}</span>
              {ui.wifiDetail.length > 0 ? <span class="status-detail">{ui.wifiDetail}</span> : null}
            </div>
          </div>
          <div class="status-row">
            <span class="status-label">Quiet hours</span>
            <span class={{ 'status-value': true, 'is-accent': ui.quietActive }}>{ui.quietText}</span>
          </div>
          <div class="dashboard-tile">
            <div class="dashboard-text">
              <span class="status-label">Dashboard</span>
              {ui.urlText.length > 0 ? (
                <span class="dashboard-url">{ui.urlText}</span>
              ) : (
                <span class="status-detail">Turn Wi-Fi on to open it</span>
              )}
              {ui.mdnsText.length > 0 ? <span class="status-detail">{ui.mdnsText}</span> : null}
              <span class="status-label pin-label">PIN</span>
              <span class="pin">{ui.pinText}</span>
            </div>
            {ui.qrVisible ? <QrCode runs={ui.qrRuns} size={ui.qrSize} fit={150} /> : null}
          </div>
          <div class="status-buttons">
            <button class="btn btn-primary" onClick={() => relayApp.tapWifi()}>
              <span class="btn-text">{ui.wifiButton}</span>
            </button>
            <button class="btn btn-secondary" onClick={() => relayApp.tapTest()}>
              <span class="btn-text">Send test</span>
            </button>
          </div>
        </div>
      </div>
    )
  }
}
