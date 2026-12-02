import './SetupSteps.css'
import { relay } from '../stores/RelayStore'

// The three things forwarding needs, in order. The card stays until all are
// done; each step shows its button only while it is open.
export function SetupSteps() {
  return (
    <div class={{ card: true, 'is-hidden': relay.setupDone || !relay.supported }}>
      <span class="card-eyebrow">Set up</span>
      <span class="card-title">Three steps to your first notification</span>
      <div class={{ step: true, 'step-done': relay.listener }}>
        <div class="step-badge">
          <span class="step-number">{relay.listener ? '✓' : '1'}</span>
        </div>
        <div class="step-body">
          <span class="step-title">Allow notification access</span>
          <span class="step-copy">Relay reads your notifications so it can send them to the device. Turn on Relay in the list that opens.</span>
          <span class={{ 'step-hint': true, 'is-hidden': relay.listener }}>
            Switch greyed out? Open App info for Relay, tap the menu in the corner, choose Allow restricted settings, then try again.
          </span>
          <button class={{ 'step-button': true, 'is-hidden': relay.listener }} onClick={() => relay.openListenerSettings()}>
            <span class="step-button-label">Open settings</span>
          </button>
        </div>
      </div>
      <div class={{ step: true, 'step-done': relay.notifications == 'granted' }}>
        <div class="step-badge">
          <span class="step-number">{relay.notifications == 'granted' ? '✓' : '2'}</span>
        </div>
        <div class="step-body">
          <span class="step-title">Allow Relay's own notification</span>
          <span class="step-copy">A quiet status notification keeps the connection alive in the background.</span>
          <button class={{ 'step-button': true, 'is-hidden': relay.notifications == 'granted' }} onClick={() => relay.allowNotifications()}>
            <span class="step-button-label">Allow</span>
          </button>
        </div>
      </div>
      <div class={{ step: true, 'step-done': relay.paired }}>
        <div class="step-badge">
          <span class="step-number">{relay.paired ? '✓' : '3'}</span>
        </div>
        <div class="step-body">
          <span class="step-title">Pair your Relay</span>
          <span class="step-copy">Keep the Relay on and close by. Allow nearby devices, pick your Relay from the list, then confirm the pairing request.</span>
          <button class={{ 'step-button': true, 'is-hidden': relay.paired }} onClick={() => relay.pair()}>
            <span class="step-button-label">Pair Relay</span>
          </button>
        </div>
      </div>
    </div>
  )
}
