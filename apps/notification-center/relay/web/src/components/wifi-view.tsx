import { Component } from '@geajs/core'
import Icon from './icon'
import app from '../stores/app-store'
import { api, errorText } from '../api'
import NetRow from './net-row'
import type { WifiNetwork } from '../types'

export default class WifiView extends Component {
  networks: WifiNetwork[] = []
  joining = ''
  scanning = false
  picked = ''
  joined = ''
  error = ''
  private timer = 0

  created(): void {
    void this.scan()
  }

  dispose(): void {
    window.clearTimeout(this.timer)
    super.dispose()
  }

  async scan(): Promise<void> {
    window.clearTimeout(this.timer)
    this.scanning = true
    try {
      const result = await api.scan()
      const seen = new Map<string, WifiNetwork>()
      for (const network of result.networks) {
        if (!network.ssid) continue
        const known = seen.get(network.ssid)
        if (!known || known.rssi < network.rssi) seen.set(network.ssid, network)
      }
      this.networks = [...seen.values()].sort((a, b) => b.rssi - a.rssi)
      this.scanning = result.scanning
      if (result.scanning) this.timer = window.setTimeout(() => void this.scan(), 1200)
    } catch (error) {
      this.scanning = false
      this.error = errorText(error)
    }
  }

  pick(ssid: string): void {
    this.picked = this.picked === ssid ? '' : ssid
    this.error = ''
  }

  async join(ssid: string, password: string): Promise<void> {
    const network = this.networks.find((n) => n.ssid === ssid)
    if (!network || this.joining) return
    if (network.secured && password.length < 8) {
      this.error = 'Wi-Fi passwords are at least 8 characters.'
      return
    }
    this.joining = ssid
    this.error = ''
    try {
      await api.joinWifi(ssid, network.secured ? password : '')
      this.joined = ssid
    } catch (error) {
      this.error = errorText(error)
    } finally {
      this.joining = ''
    }
  }

  template() {
    const { networks, scanning, joined, error, picked, joining } = this
    const setup = app.phase === 'setup'
    const current = app.status.wifi.mode === 'sta' ? app.status.wifi.ssid : ''
    const name = app.deviceName
    return (
      <section class={`page ${setup ? 'is-setup' : ''}`}>
        <header class="page-head">
          <div>
            <p class="eyebrow">{setup ? 'First-time setup' : 'Wi-Fi'}</p>
            <h1 class="page-title">{setup ? `Put ${name} on your Wi-Fi` : 'Network'}</h1>
          </div>
          <button type="button" class="btn btn-ghost" disabled={scanning} click={() => this.scan()}>
            <Icon name="refresh" size={18} />
            <span>{scanning ? 'Scanning…' : 'Scan'}</span>
          </button>
        </header>

        {setup && (
          <p class="lede">
            Relay is running its own hotspot so you can set it up. Pick your home network; Relay joins it, closes the
            hotspot, and the dashboard moves to <b class="mono">http://relay.local</b>.
          </p>
        )}

        {joined ? (
          <div class="done-card">
            <div class="empty-mark" aria-hidden="true">
              <Icon name="check" size={28} />
            </div>
            <h2>Joining {joined}</h2>
            <p>
              {setup
                ? `Reconnect this phone to ${joined}, then open http://relay.local (or the address on the Relay screen).`
                : 'Relay is switching networks. This page reconnects once it is back.'}
            </p>
          </div>
        ) : (
          <div>
            {current && (
              <div class="note-panel">
                <Icon name="wifi" size={18} />
                <span>
                  Connected to <b>{current}</b> · <span class="mono">{app.status.wifi.ip}</span>
                </span>
              </div>
            )}
            <ul class="nets">
              {networks.map((network) => (
                <NetRow
                  key={network.ssid}
                  network={network}
                  open={picked === network.ssid}
                  current={network.ssid === current}
                  joining={joining === network.ssid}
                  onPick={(ssid: string) => this.pick(ssid)}
                  onJoin={(ssid: string, password: string) => this.join(ssid, password)}
                />
              ))}
            </ul>
            {networks.length === 0 && !scanning && <p class="hint">No networks found. Move Relay closer and scan again.</p>}
            {networks.length === 0 && scanning && (
              <div class="empty">
                <span class="loader" />
                <p>Looking for networks…</p>
              </div>
            )}
            {error && (
              <p class="form-error" role="alert">
                {error}
              </p>
            )}
          </div>
        )}
      </section>
    )
  }
}
