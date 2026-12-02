import { Component } from '@geastack/core'
import './App.css'
import { sender } from '../stores/SenderStore'
import { PermissionCard } from './PermissionCard'
import { DelayPicker } from './DelayPicker'
import { PresetList } from './PresetList'
import { Composer } from './Composer'
import { SentLog } from './SentLog'

export class App extends Component {
  template() {
    return (
      <div class="app">
        <div class="scroll">
          <div class="header">
            <span class="eyebrow">RELAY TEST BENCH</span>
            <span class="title">Notify</span>
            <span class="subtitle">Fire real notifications at this phone and watch them land on your Relay board.</span>
          </div>
          <PermissionCard />
          <DelayPicker />
          <PresetList />
          <Composer />
          <div class="card burst-card">
            <div class="burst-text">
              <span class="card-title">Burst</span>
              <span class="card-note">Five varied notifications, 2 s apart</span>
            </div>
            <button class={{ 'burst-button': true, 'is-busy': sender.bursting }} onClick={() => sender.burst()}>
              <span class="burst-label">{sender.bursting ? 'Sending' : 'Send 5'}</span>
            </button>
          </div>
          <SentLog />
        </div>
        <div class={{ toast: true, 'is-visible': sender.toast != '' }}>
          <span class={{ 'toast-text': true, 'is-visible': sender.toast != '' }}>
            {sender.toast != '' ? sender.toast : 'Ready'}
          </span>
        </div>
      </div>
    )
  }
}
