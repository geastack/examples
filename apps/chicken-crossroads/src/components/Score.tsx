import { Component } from '@geastack/core'
import { gameStore } from '../stores/GameStore'
import './Score.css'

export class Score extends Component {
  template() {
    return (
      <div class="score">
        <div class="title">CHICKEN CROSSROADS</div>
        <div class="progress">
          ROW {gameStore.row} / 8 BEST {gameStore.best}
        </div>
      </div>
    )
  }
}
