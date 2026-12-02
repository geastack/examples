import { Component } from '@geastack/core'
import { relayApp } from '../../controllers/RelayController'
import { ui } from '../../stores/UiStore'

// One notification, full screen. Tap the text or swipe sideways to dismiss
// (marks it read); the buttons run the phone-side actions.
export class CardScreen extends Component {
  template() {
    return (
      <div class="screen card">
        <div class="card-head">
          <div class="avatar avatar-large" style={{ backgroundColor: ui.cardColor }}>
            <span class="avatar-letter-large">{ui.cardInitial}</span>
          </div>
          <span class="card-app">{ui.cardAppName}</span>
          <span class="card-age">{ui.cardAge}</span>
        </div>
        <div class="card-body" onClick={() => relayApp.tapCard()}>
          <span class="card-title">{ui.cardTitle}</span>
          {ui.cardSubtitle.length > 0 ? <span class="card-subtitle">{ui.cardSubtitle}</span> : null}
          <span class="card-message">{ui.cardMessage}</span>
        </div>
        <span class={{ 'card-position': true, 'is-removed': ui.cardRemoved }}>{ui.cardPosition}</span>
        <div class="card-actions">
          {ui.cardNegative.length > 0 ? (
            <button class="btn btn-secondary" onClick={() => relayApp.cardAction(false)}>
              <span class="btn-text">{ui.cardNegative}</span>
            </button>
          ) : null}
          {ui.cardPositive.length > 0 ? (
            <button class="btn btn-primary" onClick={() => relayApp.cardAction(true)}>
              <span class="btn-text">{ui.cardPositive}</span>
            </button>
          ) : null}
          {ui.cardPositive.length == 0 && ui.cardNegative.length == 0 ? (
            <button class="btn btn-secondary" onClick={() => relayApp.tapCard()}>
              <span class="btn-text">Dismiss</span>
            </button>
          ) : null}
        </div>
      </div>
    )
  }
}
