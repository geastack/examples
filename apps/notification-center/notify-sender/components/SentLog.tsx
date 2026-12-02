import { sender } from '../stores/SenderStore'

export function SentLog() {
  return (
    <div class="card">
      <div class="log-head">
        <span class="card-title">Sent</span>
        <div class="log-count">
          <span class="log-count-text">{sender.sentCount}</span>
        </div>
        <div class="log-spacer" />
        <button class="text-button" onClick={() => sender.cancelAll()}>
          <span class="text-button-label">Cancel all</span>
        </button>
        <button class="text-button" onClick={() => sender.clearLog()}>
          <span class="text-button-label">Clear</span>
        </button>
      </div>
      <span class={{ 'card-note': true, 'is-hidden': sender.log.length > 0 }}>Nothing sent yet.</span>
      <div class="log-list">
        {sender.log.map(entry => (
          <div class="log-row">
            <span class={{ 'log-id': true, 'log-id-failed': !entry.ok }}>{entry.ok ? '#' + entry.id : '--'}</span>
            <div class="log-text">
              <span class="log-title">{entry.title}</span>
              <span class="log-body">{entry.body}</span>
            </div>
            <div class="log-meta">
              <span class="log-time">{entry.when}</span>
              <span class={{ 'log-status': true, 'log-status-failed': !entry.ok }}>{entry.status}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
