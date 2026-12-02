import { Component } from '@geajs/core'
import Icon from './icon'
import app, { type Page } from '../stores/app-store'
import feed from '../stores/feed-store'

interface Tab {
  page: Page
  label: string
}

const TABS: Tab[] = [
  { page: 'feed', label: 'Feed' },
  { page: 'apps', label: 'Apps' },
  { page: 'phone', label: 'Phone' },
  { page: 'wifi', label: 'Wi-Fi' },
  { page: 'settings', label: 'Settings' }
]

export default class Nav extends Component {
  // The nav exists exactly while signed in, so it owns the feed poll: the
  // unread badge stays live on every page.
  created(): void {
    feed.start()
  }

  dispose(): void {
    feed.stop()
    super.dispose()
  }

  template() {
    const { page } = app
    const unread = feed.unread
    return (
      <nav class="nav" aria-label="Sections">
        {TABS.map((tab) => (
          <button
            key={tab.page}
            type="button"
            class={`nav-tab ${page === tab.page ? 'is-active' : ''}`}
            aria-current={page === tab.page ? 'page' : 'false'}
            click={() => app.go(tab.page)}
          >
            <span class="nav-icon">
              <Icon name={tab.page} size={22} />
              {tab.page === 'feed' && unread > 0 && <span class="nav-badge">{unread > 99 ? '99+' : unread}</span>}
            </span>
            <span class="nav-label">{tab.label}</span>
          </button>
        ))}
      </nav>
    )
  }
}
