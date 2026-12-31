import { Component } from '@geastack/core'
import { World } from './World'
import { Score } from './Score'
import { Result } from './Result'
import { Controls } from './Controls'
import './App.css'

export class App extends Component {
  template() {
    return (
      <div class="game">
        <World />
        <Score />
        <Result />
        <Controls />
      </div>
    )
  }
}
