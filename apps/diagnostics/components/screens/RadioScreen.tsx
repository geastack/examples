import { Component } from '@geastack/core'
import { diag } from '../../stores/DiagnosticsStore'

export class RadioScreen extends Component {
  template() {
    return (
      <div class="screen-body">
        <div class="kv-row"><span class="kv-k">ADDRESS</span><span class="kv-v">{diag.radioAddress}</span></div>
        <div class="kv-row"><span class="kv-k">SCAN</span><span class="kv-v">{diag.radioStatus}</span></div>
        <div class="kv-row"><span class="kv-k">QUIETEST</span><span class="kv-v">{diag.radioQuiet}</span></div>
        <div class="kv-row"><span class="kv-k">BUSIEST</span><span class="kv-v">{diag.radioBusy}</span></div>
        {diag.compact == 0 ? (
          <div id="ieee802154.scan" class="screen-action" onClick={() => diag.scanRadio()}>
            <span>SCAN CHANNELS 11 TO 26</span>
            <span class="screen-action-sub">ASKS ZIGBEE NETWORKS NEARBY TO ANSWER</span>
          </div>
        ) : null}
        {diag.radioNetworks.map(network => (
          <div class="kv-row" key={`${network.channel}-${network.pan}`}>
            <span class="kv-k">CHANNEL {network.channel}</span>
            <span class="kv-v">{network.pan} {network.rssi} dBm</span>
          </div>
        ))}
      </div>
    )
  }
}
