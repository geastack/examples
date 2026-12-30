import { Component, Display, type GeaCanvasElement } from '@geastack/core'
import { frame } from '../stores/FrameStore'
import { drawCode } from '../display/setup'
import './Frame.css'

export class Frame extends Component {
  canvasEl: GeaCanvasElement | null = null

  template() {
    return (
      <div
        class="frame"
        onClick={() => frame.toggle()}
        onKeyDown={(event) => frame.keyDown(event.code)}
      >
        <canvas ref={this.canvasEl} width={Display.width} height={Display.height} />
        {frame.source && <img src={frame.source} />}
      </div>
    )
  }

  onAfterRender() {
    drawCode(this.canvasEl!.getContext('2d'))
  }
}
