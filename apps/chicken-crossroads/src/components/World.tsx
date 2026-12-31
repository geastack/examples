import { Component, type GeaCanvasElement } from '@geastack/core'
import { startScene } from '../scene'
import './World.css'

export class World extends Component<GeaCanvasElement> {
  started = false

  template() {
    return <canvas class="world" width={2080} height={1560} />
  }

  onAfterRender() {
    if (this.started || !this.el) {
      return
    }

    this.started = true
    startScene(this.el.width, this.el.height)
  }
}
