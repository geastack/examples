import { ReactiveComponent } from '@geastack/core'
import { fps } from '../stores/FpsStore'
import { Grid } from './Grid'
import './App.css'

// 50 Lottie animations playing at once, with the frame rate at the top centre,
// the part of the watch's rounded screen that is always visible.
export class App extends ReactiveComponent {
  template() {
    return (
      <div class="screen">
        <span class="fps">{fps.text}</span>
        <Grid />
      </div>
    )
  }
}
