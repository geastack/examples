import { Component } from '@geajs/core'
import Icon from './icon'
import Segmented from './segmented'
import Toggle from './toggle'
import settings from '../stores/settings-store'
import app from '../stores/app-store'
import { api } from '../api'
import { uptime } from '../format'
import type { RuleMode } from '../types'

const WIFI_MODES = [
  { value: 'always', label: 'Always on' },
  { value: 'onDemand', label: 'On demand' }
]

const RULES = [
  { value: 'show', label: 'Show' },
  { value: 'silent', label: 'Silent' },
  { value: 'mute', label: 'Mute' }
]

function numberFrom(event: Event): number {
  const target = event.currentTarget
  return target instanceof HTMLInputElement ? Number(target.value) : 0
}

function textFrom(event: Event): string {
  const target = event.currentTarget
  return target instanceof HTMLInputElement ? target.value : ''
}

export default class SettingsView extends Component {
  created(): void {
    void settings.load()
  }

  rename(event: Event): void {
    const name = textFrom(event).trim().slice(0, 20)
    if (name && name !== settings.value.deviceName) settings.change({ deviceName: name }, 0)
  }

  async rotatePin(): Promise<void> {
    if (!confirm('Show a new PIN on Relay? Every signed-in browser, this one too, has to sign in again.')) return
    try {
      await api.rotatePin()
      app.signedOut()
    } catch (error) {
      app.fail(error)
    }
  }

  template() {
    const s = settings.value
    const { status } = app
    return (
      <section class="page">
        <header class="page-head">
          <div>
            <p class="eyebrow">Settings</p>
            <h1 class="page-title">Make it yours</h1>
          </div>
          <span class={`saving ${settings.saving ? 'is-on' : ''}`}>Saving…</span>
        </header>

        <div class="group">
          <h2 class="group-title">Device</h2>
          <div class="card">
            <label class="row">
              <span class="row-label">Name</span>
              <input
                class="input-inline"
                type="text"
                maxLength={20}
                value={s.deviceName}
                change={this.rename}
                aria-label="Device name"
              />
            </label>
            <div class="row row-stack">
              <span class="row-label">
                Brightness <span class="mono value">{s.brightness}%</span>
              </span>
              <input
                type="range"
                min={10}
                max={100}
                step={5}
                value={s.brightness}
                aria-label="Brightness"
                input={(e: Event) => settings.change({ brightness: numberFrom(e) })}
              />
            </div>
            <div class="row row-stack">
              <span class="row-label">
                Screen stays on <span class="mono value">{s.screenTimeoutSec}s</span>
              </span>
              <input
                type="range"
                min={3}
                max={60}
                step={1}
                value={s.screenTimeoutSec}
                aria-label="Screen timeout"
                input={(e: Event) => settings.change({ screenTimeoutSec: numberFrom(e) })}
              />
            </div>
            <div class="row">
              <span class="row-label">
                Chime
                <span class="row-hint">A short tone when a notification arrives</span>
              </span>
              <Toggle on={s.chime} label="Chime" onFlip={(on: boolean) => settings.change({ chime: on }, 0)} />
              <Toggle on={s.vibrate} label="Vibrate" onFlip={(on: boolean) => settings.change({ vibrate: on }, 0)} />
            </div>
          </div>
        </div>

        <div class="group">
          <h2 class="group-title">Quiet hours</h2>
          <div class="card">
            <div class="row">
              <span class="row-label">
                Quiet hours
                <span class="row-hint">No wake, no chime. Priority apps still come through.</span>
              </span>
              <Toggle
                on={s.quietHours.enabled}
                label="Quiet hours"
                onFlip={(on: boolean) => settings.change({ quietHours: { ...settings.value.quietHours, enabled: on } }, 0)}
              />
            </div>
            <div class={`row times ${s.quietHours.enabled ? '' : 'is-dim'}`}>
              <label class="time">
                <span class="field-label">From</span>
                <input
                  type="time"
                  value={s.quietHours.start}
                  change={(e: Event) =>
                    settings.change({ quietHours: { ...settings.value.quietHours, start: textFrom(e) } }, 0)
                  }
                />
              </label>
              <label class="time">
                <span class="field-label">Until</span>
                <input
                  type="time"
                  value={s.quietHours.end}
                  change={(e: Event) => settings.change({ quietHours: { ...settings.value.quietHours, end: textFrom(e) } }, 0)}
                />
              </label>
            </div>
          </div>
        </div>

        <div class="group">
          <h2 class="group-title">New apps</h2>
          <div class="card">
            <div class="row row-wrap">
              <span class="row-label">
                Default rule
                <span class="row-hint">For apps without a rule of their own</span>
              </span>
              <Segmented
                options={RULES}
                value={s.defaultRule.mode}
                label="Default rule"
                onPick={(mode: string) =>
                  settings.change({ defaultRule: { ...settings.value.defaultRule, mode: mode as RuleMode } }, 0)
                }
              />
            </div>
            <div class="row">
              <span class="row-label">Priority by default</span>
              <Toggle
                on={s.defaultRule.priority}
                label="Priority by default"
                onFlip={(on: boolean) => settings.change({ defaultRule: { ...settings.value.defaultRule, priority: on } }, 0)}
              />
            </div>
            <div class="row row-stack">
              <span class="row-label">
                Keep history <span class="mono value">{s.historyLimit}</span>
              </span>
              <input
                type="range"
                min={50}
                max={500}
                step={50}
                value={s.historyLimit}
                aria-label="History limit"
                input={(e: Event) => settings.change({ historyLimit: numberFrom(e) })}
              />
            </div>
          </div>
        </div>

        <div class="group">
          <h2 class="group-title">Wi-Fi</h2>
          <div class="card">
            <div class="row row-wrap">
              <span class="row-label">
                Wi-Fi
                <span class="row-hint">
                  {s.wifiMode === 'always' ? 'Dashboard always reachable' : 'Saves battery; wakes Wi-Fi from the device menu'}
                </span>
              </span>
              <Segmented
                options={WIFI_MODES}
                value={s.wifiMode}
                label="Wi-Fi mode"
                onPick={(mode: string) => settings.change({ wifiMode: mode === 'onDemand' ? 'onDemand' : 'always' }, 0)}
              />
            </div>
            {s.wifiMode === 'onDemand' && (
              <div class="row row-stack">
                <span class="row-label">
                  Turn off after <span class="mono value">{s.wifiTimeoutMin} min</span>
                </span>
                <input
                  type="range"
                  min={1}
                  max={60}
                  step={1}
                  value={s.wifiTimeoutMin}
                  aria-label="Wi-Fi timeout"
                  input={(e: Event) => settings.change({ wifiTimeoutMin: numberFrom(e) })}
                />
              </div>
            )}
            <button type="button" class="row row-link" click={() => app.go('wifi')}>
              <span class="row-label">
                Network
                <span class="row-hint">{status.wifi.ssid || 'Not joined'}</span>
              </span>
              <Icon name="wifi" />
            </button>
          </div>
        </div>

        <div class="group">
          <h2 class="group-title">Access</h2>
          <div class="card">
            <button type="button" class="row row-link" click={() => this.rotatePin()}>
              <span class="row-label">
                New PIN
                <span class="row-hint">Signs out every browser</span>
              </span>
              <Icon name="key" />
            </button>
            <button type="button" class="row row-link" click={() => app.logout()}>
              <span class="row-label">Sign out of this browser</span>
              <Icon name="out" />
            </button>
          </div>
        </div>

        <dl class="about">
          <div>
            <dt>Firmware</dt>
            <dd class="mono">{status.firmware || '–'}</dd>
          </div>
          <div>
            <dt>Address</dt>
            <dd class="mono">{status.wifi.ip || '–'}</dd>
          </div>
          <div>
            <dt>Up</dt>
            <dd class="mono">{uptime(status.uptimeMs)}</dd>
          </div>
          <div>
            <dt>Stored</dt>
            <dd class="mono">{status.total}</dd>
          </div>
        </dl>
      </section>
    )
  }
}
