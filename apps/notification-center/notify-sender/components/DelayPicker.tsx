import { sender } from '../stores/SenderStore'

export function DelayPicker() {
  return (
    <div class="card">
      <span class="card-title">Deliver</span>
      <div class="segments">
        <button class={{ segment: true, 'is-active': sender.delayIndex == 0 }} onClick={() => sender.setDelay(0)}>
          <span class="segment-label">Now</span>
        </button>
        <button class={{ segment: true, 'is-active': sender.delayIndex == 1 }} onClick={() => sender.setDelay(1)}>
          <span class="segment-label">In 5 s</span>
        </button>
        <button class={{ segment: true, 'is-active': sender.delayIndex == 2 }} onClick={() => sender.setDelay(2)}>
          <span class="segment-label">In 30 s</span>
        </button>
      </div>
      <span class="card-note">
        {sender.delayIndex == 0
          ? 'Delivered immediately, as a banner while this app is open.'
          : 'Lock the phone before it fires: iPhone forwards to the board from Notification Center.'}
      </span>
    </div>
  )
}
