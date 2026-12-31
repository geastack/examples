import { Component } from '@geastack/core'
import { gameStore } from '../stores/GameStore'
import './Result.css'

export class Result extends Component {
  template() {
    return (
      <div class="result">
        {gameStore.state !== 0 && <div class="message">{gameStore.result}</div>}
      </div>
    )
  }
}
