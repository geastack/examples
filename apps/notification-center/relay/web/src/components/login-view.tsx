import { Component } from '@geajs/core'
import Brand from './brand'
import { api, ApiError, errorText } from '../api'
import app from '../stores/app-store'

const CELLS = [0, 1, 2, 3, 4, 5]

export default class LoginView extends Component {
  pin = ''
  error = ''
  busy = false
  lockedFor = 0
  private lockTimer = 0

  onAfterRender(): void {
    const input = this.$('input')
    if (input instanceof HTMLInputElement) input.focus()
  }

  dispose(): void {
    window.clearInterval(this.lockTimer)
    super.dispose()
  }

  typed(event: Event): void {
    const target = event.currentTarget
    if (!(target instanceof HTMLInputElement)) return
    const digits = target.value.replace(/\D/g, '').slice(0, 6)
    if (digits !== target.value) target.value = digits
    this.pin = digits
    this.error = ''
    if (digits.length === 6) void this.submit()
  }

  submitForm(event: Event): void {
    event.preventDefault()
    void this.submit()
  }

  async submit(): Promise<void> {
    if (this.busy || this.pin.length !== 6 || this.lockedFor > 0) return
    this.busy = true
    try {
      const { token } = await api.login(this.pin)
      app.signedIn(token)
    } catch (error) {
      this.pin = ''
      const input = this.$('input')
      if (input instanceof HTMLInputElement) {
        input.value = ''
        input.focus()
      }
      if (error instanceof ApiError && error.status === 429) this.lock(60)
      else if (error instanceof ApiError && error.status === 401) this.error = 'That PIN did not match. Check the Relay screen.'
      else this.error = errorText(error)
    } finally {
      this.busy = false
    }
  }

  lock(seconds: number): void {
    this.lockedFor = seconds
    this.error = ''
    window.clearInterval(this.lockTimer)
    this.lockTimer = window.setInterval(() => {
      this.lockedFor = Math.max(0, this.lockedFor - 1)
      if (this.lockedFor === 0) window.clearInterval(this.lockTimer)
    }, 1000)
  }

  template() {
    const { pin, error, busy, lockedFor } = this
    return (
      <main class="login">
        <div class="login-card">
          <Brand name={app.deviceName} />
          <h1 class="login-title">
            Enter the PIN
            <br />
            on your Relay.
          </h1>
          <p class="login-lede">
            Six digits, shown on Relay's status screen. Tap the device to wake it if the screen is dark.
          </p>
          <form class="pin" submit={this.submitForm}>
            <label class="pin-cells" for="pin">
              {CELLS.map((i) => (
                <span
                  key={String(i)}
                  class={`pin-cell ${i < pin.length ? 'is-filled' : ''} ${i === pin.length && !busy ? 'is-next' : ''}`}
                >
                  {i < pin.length ? pin[i] : ''}
                </span>
              ))}
            </label>
            <input
              id="pin"
              class="pin-input"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={6}
              aria-label="Six-digit PIN"
              disabled={lockedFor > 0}
              input={this.typed}
            />
          </form>
          <p class={`login-msg ${error || lockedFor > 0 ? 'is-error' : ''}`} role="alert">
            {lockedFor > 0
              ? `Too many tries. Try again in ${lockedFor}s.`
              : error || (busy ? 'Checking…' : ' ')}
          </p>
        </div>
      </main>
    )
  }
}
