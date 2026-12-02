import { Component } from '@geajs/core'
import Icon from './icon'
import NotificationCard from './notification-card'
import feed from '../stores/feed-store'
import app from '../stores/app-store'

export default class FeedView extends Component {
  now = Date.now()
  private tick = 0

  created(): void {
    void feed.poll()
    this.tick = window.setInterval(() => {
      this.now = Date.now()
    }, 30000)
  }

  dispose(): void {
    window.clearInterval(this.tick)
    super.dispose()
  }

  search(event: Event): void {
    const target = event.currentTarget
    if (target instanceof HTMLInputElement) feed.setQuery(target.value)
  }

  template() {
    const { visible, chips, appFilter, unreadOnly, loaded, items, query } = feed
    const unread = feed.unread
    const now = this.now
    return (
      <section class="page feed">
        <header class="page-head">
          <div>
            <p class="eyebrow">Live feed</p>
            <h1 class="page-title">
              {unread > 0 ? `${unread} unread` : 'All caught up'}
            </h1>
          </div>
          <div class="head-actions">
            <button type="button" class="btn btn-signal" click={() => (app.testOpen = true)}>
              <Icon name="send" size={18} />
              <span>Test</span>
            </button>
          </div>
        </header>

        <div class="toolbar">
          <label class="search">
            <Icon name="search" size={18} />
            <input type="search" placeholder="Search notifications" value={query} input={this.search} aria-label="Search notifications" />
          </label>
          <div class="toolbar-actions">
            <button type="button" class="btn btn-ghost" disabled={unread === 0} click={() => feed.markAllRead()}>
              <Icon name="checks" size={18} />
              <span>Read all</span>
            </button>
            <button type="button" class="btn btn-ghost btn-danger" disabled={items.length === 0} click={() => feed.clear()}>
              <Icon name="trash" size={18} />
              <span>Clear</span>
            </button>
          </div>
        </div>

        <div class="chips" role="group" aria-label="Filter">
          <button type="button" class={`filter ${unreadOnly ? 'is-on' : ''}`} click={() => (feed.unreadOnly = !feed.unreadOnly)}>
            Unread
          </button>
          {chips.map((chip) => (
            <button
              key={chip.appId}
              type="button"
              class={`filter ${appFilter === chip.appId ? 'is-on' : ''}`}
              click={() => feed.toggleApp(chip.appId)}
            >
              <span>{chip.appName}</span>
              <span class="filter-count">{chip.count}</span>
            </button>
          ))}
        </div>

        {!loaded ? (
          <div class="empty">
            <span class="loader" />
            <p>Listening to Relay…</p>
          </div>
        ) : visible.length === 0 ? (
          <div class="empty">
            <div class="empty-mark" aria-hidden="true">
              <Icon name="bell" size={28} />
            </div>
            <h2>{items.length === 0 ? 'Quiet for now' : 'Nothing matches'}</h2>
            <p>
              {items.length === 0
                ? 'New notifications from your phone land here the moment Relay receives them.'
                : 'Try another search or clear the filters.'}
            </p>
          </div>
        ) : (
          <div class="notes">
            {visible.map((item) => (
              <NotificationCard key={String(item.id)} item={item} now={now} />
            ))}
          </div>
        )}
      </section>
    )
  }
}
