import { Component } from '@geastack/core'
import { demo } from '../stores/DemoStore'

export class App extends Component {
  template() {
    return (
      <div class="demo-app">
        <span class="demo-title">Worker demo</span>
        <span class="demo-frames">{`frame ${demo.frames}`}</span>
        <span class="demo-status">{demo.status}</span>
        {demo.results.map((line) => (
          <span class="demo-row">{line}</span>
        ))}
      </div>
    )
  }
}
