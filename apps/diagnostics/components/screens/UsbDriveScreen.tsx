import { Component } from '@geastack/core'
import { diag } from '../../stores/DiagnosticsStore'

export class UsbDriveScreen extends Component {
  template() {
    return (
      <div class="screen-body">
        <div class="kv-row"><span class="kv-k">PORT</span><span class="kv-v">{diag.curDetail}</span></div>
        <div class="kv-row"><span class="kv-k">CARD</span><span class="kv-v">{diag.usbCard}</span></div>
        <div class="kv-row"><span class="kv-k">COMPUTER</span><span class="kv-v">{diag.usbComputer}</span></div>
        {diag.compact == 0 ? (
          <div id="usbdrive.toggle" class="screen-action" onClick={() => diag.toggleUsbDrive()}>
            <span>{diag.usbRunning ? 'STOP SHARING' : 'SHARE THE CARD OVER USB'}</span>
            <span class="screen-action-sub">{diag.usbRunning ? 'EJECT IT ON THE COMPUTER FIRST' : 'TURN THE USB-C PLUG OVER TO REACH THIS PORT'}</span>
          </div>
        ) : null}
      </div>
    )
  }
}
