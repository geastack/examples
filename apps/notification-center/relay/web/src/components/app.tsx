import { Component } from '@geajs/core'
import Brand from './brand'
import Nav from './nav'
import StatusStrip from './status-strip'
import LoginView from './login-view'
import FeedView from './feed-view'
import AppsView from './apps-view'
import SettingsView from './settings-view'
import PhoneView from './phone-view'
import WifiView from './wifi-view'
import TestSheet from './test-sheet'
import Toast from './toast'
import app from '../stores/app-store'

export default class App extends Component {
  created(): void {
    void app.boot()
  }

  template() {
    const { phase, page, deviceName } = app
    return (
      <div class={`root phase-${phase}`}>
        {phase === 'boot' && (
          <div class="boot">
            <Brand name="" />
          </div>
        )}
        {phase === 'login' && <LoginView />}
        {(phase === 'ready' || phase === 'setup') && (
          <div class="shell">
            <aside class="rail">
              <Brand name={deviceName} />
              {phase === 'ready' && <Nav />}
            </aside>
            <div class="main">
              <header class="topbar">
                <div class="topbar-brand">
                  <Brand name={deviceName} />
                </div>
                <StatusStrip />
              </header>
              <div class="content">
                {phase === 'setup' && <WifiView />}
                {phase === 'ready' && page === 'feed' && <FeedView />}
                {phase === 'ready' && page === 'apps' && <AppsView />}
                {phase === 'ready' && page === 'settings' && <SettingsView />}
                {phase === 'ready' && page === 'phone' && <PhoneView />}
                {phase === 'ready' && page === 'wifi' && <WifiView />}
              </div>
            </div>
            <TestSheet />
          </div>
        )}
        <Toast />
      </div>
    )
  }
}
