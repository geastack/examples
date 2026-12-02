import './DeviceCard.css'
import { relay } from '../stores/RelayStore'

export function DeviceCard() {
  return (
    <div class={{ card: true, 'is-hidden': !relay.paired }}>
      <div class="device-head">
        <div class={{ 'device-mark': true, 'device-mark-good': relay.statusTone == 'good' }}>
          <div class="device-screen" />
        </div>
        <div class="device-text">
          <span class="device-name">{relay.deviceName}</span>
          <span class="device-detail">{relay.linkDetail}</span>
        </div>
      </div>
      <button class="row-toggle" onClick={() => relay.toggleEnabled()}>
        <div class="row-text">
          <span class="row-title">Forward notifications</span>
          <span class="row-copy">{relay.enabled ? 'New notifications appear on your Relay' : 'Paused: nothing is sent'}</span>
        </div>
        <div class={{ switch: true, 'switch-on': relay.enabled }}>
          <div class="switch-knob" />
        </div>
      </button>
      <div class="stats">
        <div class="stat">
          <span class="stat-value">{relay.forwarded}</span>
          <span class="stat-label">forwarded</span>
        </div>
        <div class="stat stat-wide">
          <span class="stat-value stat-text">{relay.lastForwarded == '' ? 'Nothing yet' : relay.lastForwarded}</span>
          <span class="stat-label">last notification</span>
        </div>
      </div>
      <div class="actions">
        <button class="action action-primary" onClick={() => relay.sendTest()}>
          <span class="action-label action-label-primary">Send test</span>
        </button>
        <button class="action" onClick={() => relay.forget()}>
          <span class="action-label">Forget device</span>
        </button>
      </div>
    </div>
  )
}
