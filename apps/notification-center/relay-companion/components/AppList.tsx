import './AppList.css'
import { relay } from '../stores/RelayStore'

// Every app that has posted a notification since install. Switched off =
// muted: its notifications stay on the phone.
export function AppList() {
  return (
    <div class={{ card: true, 'is-hidden': !relay.supported }}>
      <span class="card-eyebrow">Apps</span>
      <span class="card-title">Choose what reaches your Relay</span>
      <span class={{ 'card-copy': true, 'is-hidden': relay.apps.length > 0 }}>
        Apps show up here after they post a notification.
      </span>
      <div class="app-list">
        {relay.apps.map(app => (
          <button class="app-row" onClick={() => relay.toggleApp(app.id)}>
            <div class={{ 'app-icon': true, 'app-icon-muted': app.muted }}>
              <span class="app-initial">{app.initial}</span>
            </div>
            <div class="app-text">
              <span class="app-name">{app.name}</span>
              <span class="app-id">{app.muted ? 'Muted' : app.id}</span>
            </div>
            <div class={{ switch: true, 'switch-on': !app.muted }}>
              <div class="switch-knob" />
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}
