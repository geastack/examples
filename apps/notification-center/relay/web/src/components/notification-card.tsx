import { Component } from '@geajs/core'
import Icon from './icon'
import feed from '../stores/feed-store'
import { ago, clock, initial, tileStyle } from '../format'
import type { NotificationItem } from '../types'

export default class NotificationCard extends Component {
  declare props: { item: NotificationItem; now: number }

  template({ item, now }: this['props']) {
    return (
      <article class={`note ${item.read ? 'is-read' : 'is-unread'}`}>
        <div class="tile" style={tileStyle(item.appId)} aria-hidden="true">
          {initial(item.appName || item.appId)}
        </div>
        <div class="note-body">
          <header class="note-head">
            <span class="note-app">{item.appName || item.appId}</span>
            {item.source === 'test' && <span class="tag">test</span>}
            {item.removedOnPhone && <span class="tag">cleared on phone</span>}
            <time class="note-time" title={clock(item.time || item.receivedAt)}>
              {ago(item.receivedAt || item.time, now)}
            </time>
          </header>
          {item.title && <h3 class="note-title">{item.title}</h3>}
          {item.subtitle && <p class="note-sub">{item.subtitle}</p>}
          {item.message && <p class="note-msg">{item.message}</p>}
          <footer class="note-actions">
            {item.positiveLabel && !item.removedOnPhone && (
              <button type="button" class="btn btn-sm btn-signal" click={() => feed.act(item.id, true)}>
                {item.positiveLabel}
              </button>
            )}
            {item.negativeLabel && !item.removedOnPhone && (
              <button type="button" class="btn btn-sm" click={() => feed.act(item.id, false)}>
                {item.negativeLabel}
              </button>
            )}
            <span class="spacer" />
            {!item.read && (
              <button type="button" class="icon-btn" aria-label="Mark read" title="Mark read" click={() => feed.markRead(item.id)}>
                <Icon name="check" />
              </button>
            )}
            <button type="button" class="icon-btn" aria-label="Delete" title="Delete from Relay" click={() => feed.remove(item.id)}>
              <Icon name="trash" />
            </button>
          </footer>
        </div>
      </article>
    )
  }
}
