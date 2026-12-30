import { Component } from '@geastack/core'
import { pattern } from '../stores/PatternStore'
import './Check.css'

export class Check extends Component {
  template() {
    return (
      <div
        class={{ screen: true, inverted: pattern.inverted }}
        onKeyDown={(event) => pattern.keyDown(event.code)}
        onKeyUp={(event) => pattern.keyUp(event.code)}
      >
        <div class="title">ER2</div>
        <div class="stripe" />
        <div class="gap" />
        <div class="stripe" />
        <div class="caption">400 x 400</div>
      </div>
    )
  }
}
