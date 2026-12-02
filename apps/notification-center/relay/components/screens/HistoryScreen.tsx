import { Component } from '@geastack/core'
import { relayApp } from '../../controllers/RelayController'
import { ui } from '../../stores/UiStore'

// Every notification, newest first, scrolling like a phone's notification
// list. A virtual list: a handful of recycled rows follow the scroll, so its
// length costs nothing on screen. Tap a row to open it; the header carries the
// clock and leads to the status screen.
export class HistoryScreen extends Component {
  template() {
    return (
      <div class="screen history">
        <div class="history-head" onClick={() => relayApp.tapHistoryHeader()}>
          <span class="clock">{ui.clock}</span>
          <div class="history-head-right">
            <span class="head-unread">{ui.unreadText}</span>
            <span class="head-link">Status</span>
          </div>
        </div>
        {ui.historyEmpty ? (
          <div class="empty">
            <span class="empty-title">No notifications yet</span>
            <span class="empty-line">iPhone: Settings &gt; Bluetooth &gt; Relay, then allow notifications.</span>
            <span class="empty-line">Android: install the Relay companion app and pair from it.</span>
          </div>
        ) : (
          <virtual-list
            id="history-list"
            class="history-list"
            item-count={ui.rowCount}
            momentum
            onScroll={() => relayApp.trackList()}
          >
            {ui.slots.map(slot => (
              <div key={slot.slot} class="history-slot" style={{ top: slot.top, display: slot.shown ? 'flex' : 'none' }}>
                <div class={{ 'history-row': true, 'is-removed': slot.removed }} onClick={() => relayApp.openCard(slot.id)}>
                  <div class="history-meta">
                    <div class="avatar avatar-small" style={{ backgroundColor: slot.color }}>
                      <span class="avatar-letter-small">{slot.initial}</span>
                    </div>
                    <span class="history-app">{slot.appName}</span>
                    <span class="history-age">{slot.age}</span>
                    <div class={{ 'unread-dot': true, 'is-hidden': !slot.unread }} />
                  </div>
                  <span class="history-title">{slot.title}</span>
                  <div class="history-preview-box">
                    <span class="history-preview">{slot.preview}</span>
                  </div>
                </div>
              </div>
            ))}
          </virtual-list>
        )}
        {ui.unread > 0 ? (
          <button class="btn btn-secondary read-all" onClick={() => relayApp.tapReadAll()}>
            <span class="btn-text">Mark all read</span>
          </button>
        ) : null}
      </div>
    )
  }
}
