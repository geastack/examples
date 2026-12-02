import { Component } from '@geajs/core'
import app from '../stores/app-store'

export default class Toast extends Component {
  template() {
    const { toast, toastTone } = app
    return (
      <div class={`toast ${toast ? 'is-on' : ''} tone-${toastTone}`} role="status" aria-live="polite">
        {toast}
      </div>
    )
  }
}
