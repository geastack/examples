import { Component } from '@geajs/core'
import Icon from './icon'
import app from '../stores/app-store'
import feed from '../stores/feed-store'

export default class TestSheet extends Component {
  title = 'Hello from the dashboard'
  message = 'If you can read this on the wrist, Relay is working.'

  setTitle(event: Event): void {
    const target = event.currentTarget
    if (target instanceof HTMLInputElement) this.title = target.value
  }

  setMessage(event: Event): void {
    const target = event.currentTarget
    if (target instanceof HTMLTextAreaElement) this.message = target.value
  }

  async send(event: Event): Promise<void> {
    event.preventDefault()
    if (await feed.sendTest(this.title, this.message)) app.testOpen = false
  }

  template() {
    const { testOpen } = app
    const { busy } = feed
    return (
      <div class={`sheet-wrap ${testOpen ? 'is-open' : ''}`} aria-hidden={testOpen ? 'false' : 'true'}>
        <button type="button" class="sheet-scrim" aria-label="Close" click={() => (app.testOpen = false)} tabIndex={-1} />
        <form class="sheet" role="dialog" aria-label="Send test notification" submit={this.send}>
          <header class="sheet-head">
            <h2>Send a test</h2>
            <button type="button" class="icon-btn" aria-label="Close" click={() => (app.testOpen = false)}>
              <Icon name="close" />
            </button>
          </header>
          <p class="hint">Relay shows it like a real notification: the screen wakes and the chime plays.</p>
          <label class="field">
            <span class="field-label">Title</span>
            <input type="text" maxLength={64} value={this.title} input={this.setTitle} />
          </label>
          <label class="field">
            <span class="field-label">Message</span>
            <textarea rows={3} maxLength={240} value={this.message} input={this.setMessage} />
          </label>
          <button type="submit" class="btn btn-signal btn-block" disabled={busy}>
            <Icon name="send" size={18} />
            <span>{busy ? 'Sending…' : 'Send to Relay'}</span>
          </button>
        </form>
      </div>
    )
  }
}
