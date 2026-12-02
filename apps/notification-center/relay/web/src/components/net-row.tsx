import { Component } from '@geajs/core'
import Icon from './icon'
import { signalBars } from '../format'
import type { WifiNetwork } from '../types'

export default class NetRow extends Component {
  declare props: {
    network: WifiNetwork
    open: boolean
    current: boolean
    joining: boolean
    onPick: (ssid: string) => void
    onJoin: (ssid: string, password: string) => void
  }

  password = ''

  setPassword(event: Event): void {
    const target = event.currentTarget
    if (target instanceof HTMLInputElement) this.password = target.value
  }

  submit(event: Event): void {
    event.preventDefault()
    this.props.onJoin(this.props.network.ssid, this.password)
  }

  template({ network, open, current, joining, onPick }: this['props']) {
    return (
      <li class={`net ${open ? 'is-open' : ''}`}>
        <button type="button" class="net-head" aria-expanded={open ? 'true' : 'false'} click={() => onPick(network.ssid)}>
          <span class={`bars b${signalBars(network.rssi)}`} aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          <span class="net-name">{network.ssid}</span>
          {current && <span class="tag">current</span>}
          {network.secured && <Icon name="lock" size={16} />}
        </button>
        {open && (
          <form class="net-join" submit={this.submit}>
            {network.secured && (
              <input
                type="password"
                placeholder="Password"
                autoComplete="current-password"
                value={this.password}
                input={this.setPassword}
                aria-label={`Password for ${network.ssid}`}
              />
            )}
            <button type="submit" class="btn btn-signal" disabled={joining}>
              {joining ? 'Joining…' : 'Join'}
            </button>
          </form>
        )}
      </li>
    )
  }
}
