import { sender } from '../stores/SenderStore'

function label(permission: string): string {
  if (permission == 'granted') return 'Allowed'
  if (permission == 'denied') return 'Blocked'
  if (permission == 'unsupported') return 'Unsupported'
  return 'Not asked yet'
}

function hint(permission: string): string {
  if (permission == 'granted') return 'Notifications from this app reach the lock screen and Notification Center.'
  if (permission == 'denied') return 'Turn notifications on for Notify in the system Settings app.'
  if (permission == 'unsupported') return 'This platform has no local notifications.'
  return 'Allow notifications so the test messages can be delivered.'
}

function pillTone(permission: string): string {
  if (permission == 'granted') return 'pill-granted'
  if (permission == 'undetermined') return 'pill-pending'
  return 'pill-denied'
}

export function PermissionCard() {
  return (
    <div class="card permission-card">
      <div class="permission-row">
        <span class="card-title">Permission</span>
        <div class={'pill ' + pillTone(sender.permission)}>
          <span class={'pill-text ' + pillTone(sender.permission) + '-text'}>{label(sender.permission)}</span>
        </div>
      </div>
      <span class="card-note">{hint(sender.permission)}</span>
      <button
        class={{ 'primary-button': true, 'is-hidden': sender.permission != 'undetermined' }}
        onClick={() => sender.requestPermission()}
      >
        <span class="primary-label">Allow notifications</span>
      </button>
    </div>
  )
}
