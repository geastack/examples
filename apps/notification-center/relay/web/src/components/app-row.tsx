import { Component } from '@geajs/core'
import Icon from './icon'
import Segmented from './segmented'
import apps from '../stores/apps-store'
import { initial, seen, tileStyle } from '../format'
import type { AppInfo, RuleMode } from '../types'

const MODES = [
  { value: 'show', label: 'Show' },
  { value: 'silent', label: 'Silent' },
  { value: 'mute', label: 'Mute' }
]

export default class AppRow extends Component {
  declare props: { info: AppInfo; now: number }

  template({ info, now }: this['props']) {
    return (
      <li class={`app-row mode-${info.rule.mode}`}>
        <div class="tile" style={tileStyle(info.appId)} aria-hidden="true">
          {initial(info.appName || info.appId)}
        </div>
        <div class="app-meta">
          <span class="app-name">{info.appName || info.appId}</span>
          <span class="app-sub">
            <span class="mono">{info.count}</span> received · {seen(info.lastTime, now)}
          </span>
        </div>
        <div class="app-controls">
          <Segmented
            options={MODES}
            value={info.rule.mode}
            label={`${info.appName} rule`}
            onPick={(mode: string) => apps.setRule(info.appId, { mode: mode as RuleMode, priority: info.rule.priority })}
          />
          <button
            type="button"
            class={`prio ${info.rule.priority ? 'is-on' : ''}`}
            aria-pressed={info.rule.priority ? 'true' : 'false'}
            title="Priority: shows even during quiet hours"
            click={() => apps.setRule(info.appId, { mode: info.rule.mode, priority: !info.rule.priority })}
          >
            <Icon name="star" size={18} />
            <span>Priority</span>
          </button>
        </div>
      </li>
    )
  }
}
