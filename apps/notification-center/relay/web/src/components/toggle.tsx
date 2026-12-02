import { Component } from '@geajs/core'

export default class Toggle extends Component {
  declare props: { on: boolean; label: string; onFlip: (on: boolean) => void }

  template({ on, label, onFlip }: this['props']) {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={on ? 'true' : 'false'}
        aria-label={label}
        class={`switch ${on ? 'is-on' : ''}`}
        click={() => onFlip(!on)}
      >
        <span class="switch-knob" />
      </button>
    )
  }
}
