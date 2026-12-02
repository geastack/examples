import { Component } from '@geastack/core'
import { ui } from '../../stores/UiStore'

// Over everything while the phone pairs: the passkey to confirm, and how to
// start from each kind of phone.
export class PairingScreen extends Component {
  template() {
    return (
      <div class="screen pairing">
        <span class="pairing-title">{ui.pairingTitle}</span>
        {ui.passkey.length > 0 ? <span class="passkey">{ui.passkey}</span> : null}
        <div class="pairing-howto">
          <span class="pairing-platform">iPhone</span>
          <span class="pairing-line">Settings &gt; Bluetooth &gt; Relay, then allow notifications.</span>
          <span class="pairing-platform">Android</span>
          <span class="pairing-line">Install the Relay companion app and pair from it.</span>
        </div>
      </div>
    )
  }
}
