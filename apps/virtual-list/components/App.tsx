import { Component } from '@geastack/core'
import { scrollProbe } from '../stores/VirtualScrollStore'
import { MixedList, VirtualListView } from './VirtualListView'

export class App extends Component {
  template() {
    return (
      <div class="probe-app">
        {scrollProbe.mixed ? <MixedList /> : <ProbePanel />}
        <div class="mode-switch" onClick={() => scrollProbe.toggleView()}>
          {scrollProbe.mixed ? 'Show stats' : 'Mixed rows'}
        </div>
      </div>
    )
  }
}

function ProbePanel() {
  return (
    <div class="probe-panel">
      <div class="probe-hud">
        <div class="probe-hud-row">
          <span class="probe-hud-label">speed</span>
          <span class="probe-hud-value">{scrollProbe.speedText}</span>
        </div>
        <div class="probe-hud-row">
          <span class="probe-hud-label">scrolled</span>
          <span class="probe-hud-value">{scrollProbe.scrollText}</span>
        </div>
        <div class="probe-hud-row probe-hud-row-small">
          <span>{scrollProbe.windowText}</span>
          <span>{scrollProbe.directionText}</span>
          <span>{scrollProbe.progressText}</span>
        </div>
      </div>
      <div class="probe-scale">
        <span class="probe-scale-text">{scrollProbe.scaleText}</span>
      </div>
      <VirtualListView />
    </div>
  )
}
