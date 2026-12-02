import { Component } from '@geajs/core'
import Icon from './icon'
import app from '../stores/app-store'
import { api } from '../api'
import { isLinked, phoneLabel } from '../format'
import type { PhoneInfo } from '../types'

export default class PhoneView extends Component {
  info: PhoneInfo = { state: '', platform: '', peerName: '', passkey: '' }
  guide: 'ios' | 'android' = 'ios'
  private timer = 0

  created(): void {
    void this.load()
    this.timer = window.setInterval(() => void this.load(), 3000)
  }

  dispose(): void {
    window.clearInterval(this.timer)
    super.dispose()
  }

  async load(): Promise<void> {
    try {
      this.info = await api.phone()
      if (this.info.platform === 'android') this.guide = 'android'
    } catch {
      // The status strip already shows when Relay is out of reach.
    }
  }

  async forget(): Promise<void> {
    if (!confirm('Forget this phone? Relay deletes the pairing and your phone must pair again.')) return
    try {
      await api.forgetPhone()
      app.notify('Phone forgotten')
      void this.load()
    } catch (error) {
      app.fail(error)
    }
  }

  template() {
    const { info, guide } = this
    const linked = isLinked(info.state)
    const passkey = String(info.passkey || '')
    const name = app.deviceName
    return (
      <section class="page">
        <header class="page-head">
          <div>
            <p class="eyebrow">Phone</p>
            <h1 class="page-title">{linked ? info.peerName || 'Phone linked' : 'Link your phone'}</h1>
          </div>
        </header>

        <div class={`link-card ${linked ? 'is-linked' : ''}`}>
          <div class="link-visual" aria-hidden="true">
            <span class="link-node">
              <Icon name="phone" size={22} />
            </span>
            <span class="link-wire">
              <i />
              <i />
              <i />
            </span>
            <span class="link-node link-node-device">R</span>
          </div>
          <dl class="link-facts">
            <div>
              <dt>State</dt>
              <dd>{phoneLabel(info.state)}</dd>
            </div>
            <div>
              <dt>Platform</dt>
              <dd>{info.platform === 'ios' ? 'iPhone' : info.platform === 'android' ? 'Android' : '–'}</dd>
            </div>
            <div>
              <dt>Peer</dt>
              <dd>{info.peerName || '–'}</dd>
            </div>
          </dl>
          {passkey && !linked && (
            <div class="passkey">
              <span class="field-label">Pairing code</span>
              <span class="passkey-digits mono">{passkey}</span>
              <span class="row-hint">Confirm this code on your phone.</span>
            </div>
          )}
          {info.peerName && (
            <button type="button" class="btn btn-ghost btn-danger" click={() => this.forget()}>
              <Icon name="trash" size={18} />
              <span>Forget phone</span>
            </button>
          )}
        </div>

        <div class="group">
          <div class="group-head">
            <h2 class="group-title">How to pair</h2>
            <div class="seg" role="tablist" aria-label="Phone type">
              <button type="button" role="tab" aria-selected={guide === 'ios' ? 'true' : 'false'} class={`seg-opt ${guide === 'ios' ? 'is-on' : ''}`} click={() => (this.guide = 'ios')}>
                iPhone
              </button>
              <button type="button" role="tab" aria-selected={guide === 'android' ? 'true' : 'false'} class={`seg-opt ${guide === 'android' ? 'is-on' : ''}`} click={() => (this.guide = 'android')}>
                Android
              </button>
            </div>
          </div>
          {guide === 'ios' ? (
            <ol class="steps">
              <li>
                <span>
                  On the iPhone open <b>Settings → Bluetooth</b> and keep Bluetooth on.
                </span>
              </li>
              <li>
                <span>
                  Tap <b>{name}</b> under Other Devices.
                </span>
              </li>
              <li>
                <span>Check that the code on the phone matches the one on Relay, then tap Pair.</span>
              </li>
              <li>
                <span>
                  When iOS asks, <b>allow notifications</b>. Relay reads them straight from the phone, no app needed. You
                  can change this later under Bluetooth → ⓘ → Share System Notifications.
                </span>
              </li>
            </ol>
          ) : (
            <ol class="steps">
              <li>
                <span>
                  Install the <b>Relay companion</b> app and open it.
                </span>
              </li>
              <li>
                <span>
                  Grant <b>notification access</b> when Android asks (Settings → Apps → Special app access).
                </span>
              </li>
              <li>
                <span>
                  In the companion, tap <b>Pair</b> and pick <b>{name}</b>.
                </span>
              </li>
              <li>
                <span>Confirm that the pairing code matches the one on Relay.</span>
              </li>
            </ol>
          )}
        </div>
      </section>
    )
  }
}
