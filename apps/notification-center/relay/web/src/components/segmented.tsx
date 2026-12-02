import { Component } from '@geajs/core'

export interface SegmentOption {
  value: string
  label: string
}

export default class Segmented extends Component {
  declare props: { options: SegmentOption[]; value: string; label: string; onPick: (value: string) => void }

  template({ options, value, label, onPick }: this['props']) {
    return (
      <div class="seg" role="radiogroup" aria-label={label}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={option.value === value ? 'true' : 'false'}
            class={`seg-opt ${option.value === value ? 'is-on' : ''}`}
            click={() => onPick(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    )
  }
}
