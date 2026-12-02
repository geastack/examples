import { Component } from '@geajs/core'
import Icon from './icon'
import AppRow from './app-row'
import apps from '../stores/apps-store'
import settings from '../stores/settings-store'

const MODE_TEXT: Record<string, string> = {
  show: 'wake the screen and chime',
  silent: 'are kept quietly, no wake or chime',
  mute: 'are dropped'
}

export default class AppsView extends Component {
  now = Date.now()

  created(): void {
    void apps.load()
    if (!settings.loaded) void settings.load()
  }

  search(event: Event): void {
    const target = event.currentTarget
    if (target instanceof HTMLInputElement) apps.filter = target.value
  }

  template() {
    const { visible, loaded, list, filter } = apps
    const rule = settings.value.defaultRule
    const now = this.now
    return (
      <section class="page">
        <header class="page-head">
          <div>
            <p class="eyebrow">Apps</p>
            <h1 class="page-title">Who gets through</h1>
          </div>
        </header>
        <p class="lede">
          <b>Show</b> wakes Relay and chimes. <b>Silent</b> keeps it in history without a sound. <b>Mute</b> drops it.
          Priority apps break through quiet hours.
        </p>
        <div class="note-panel">
          <Icon name="bell" size={18} />
          <span>
            New apps follow the default rule: they {MODE_TEXT[rule.mode] || 'wake the screen'}
            {rule.priority ? ', with priority' : ''}. Change it in Settings.
          </span>
        </div>
        {list.length > 6 && (
          <label class="search">
            <Icon name="search" size={18} />
            <input type="search" placeholder="Find an app" value={filter} input={this.search} aria-label="Find an app" />
          </label>
        )}
        {!loaded ? (
          <div class="empty">
            <span class="loader" />
          </div>
        ) : list.length === 0 ? (
          <div class="empty">
            <div class="empty-mark" aria-hidden="true">
              <Icon name="apps" size={28} />
            </div>
            <h2>No apps yet</h2>
            <p>Each app that sends a notification shows up here with its own rule.</p>
          </div>
        ) : (
          <ul class="app-list">
            {visible.map((info) => (
              <AppRow key={info.appId} info={info} now={now} />
            ))}
          </ul>
        )}
      </section>
    )
  }
}
