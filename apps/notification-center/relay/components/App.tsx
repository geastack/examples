import { Component } from '@geastack/core'
import { relayApp } from '../controllers/RelayController'
import { VIEW_CARD, VIEW_HISTORY, VIEW_SETUP, VIEW_STATUS, ui } from '../stores/UiStore'
import { CardScreen } from './screens/CardScreen'
import { HistoryScreen } from './screens/HistoryScreen'
import { PairingScreen } from './screens/PairingScreen'
import { SetupScreen } from './screens/SetupScreen'
import { StatusScreen } from './screens/StatusScreen'

export class App extends Component {
  template() {
    return (
      <div
        class="relay"
        onKeyDown={event => relayApp.keyDown(event.code, event.key)}
        onKeyUp={event => relayApp.keyUp(event.code, event.key)}
        onTouchStart={event => relayApp.touchStart(event.clientX, event.clientY)}
        onTouchMove={event => relayApp.touchMove(event.clientX, event.clientY)}
        onTouchEnd={() => relayApp.touchEnd()}
      >
        {ui.view == VIEW_CARD ? <CardScreen /> : null}
        {ui.view == VIEW_HISTORY ? <HistoryScreen /> : null}
        {ui.view == VIEW_STATUS ? <StatusScreen /> : null}
        {ui.view == VIEW_SETUP ? <SetupScreen /> : null}
        {ui.pairing ? <PairingScreen /> : null}
        {ui.toast.length > 0 ? (
          <div class="toast">
            <span class="toast-text">{ui.toast}</span>
          </div>
        ) : null}
      </div>
    )
  }
}
