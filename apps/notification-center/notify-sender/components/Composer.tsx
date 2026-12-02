import { sender } from '../stores/SenderStore'

export function Composer() {
  return (
    <div class="card">
      <span class="card-title">Custom</span>
      <div class="field">
        <input
          class="field-input"
          value={sender.draftTitle}
          placeholder="Title"
          onInput={event => sender.updateTitle(event.currentTarget.value)}
        />
      </div>
      <div class="field">
        <input
          class="field-input"
          value={sender.draftBody}
          placeholder="Message"
          onInput={event => sender.updateBody(event.currentTarget.value)}
          onKeyDown={event => {
            if (event.keyCode == 13) sender.sendCustom()
          }}
        />
      </div>
      <button class="primary-button" onClick={() => sender.sendCustom()}>
        <span class="primary-label">Send notification</span>
      </button>
    </div>
  )
}
