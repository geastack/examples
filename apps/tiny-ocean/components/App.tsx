import { Component } from '@geastack/core'
import type { GeaCanvasElement, PointerEvent, RotaryEvent } from '@geastack/core'
import { closeOcean, openOcean, releaseOcean, touchOcean, turnOcean } from '../ocean/ocean'
import './App.css'

// The ocean paints every pixel of the glass, so one canvas is all there is.
export class App extends Component<GeaCanvasElement> {
  template() {
    return (
      <canvas
        class="ocean"
        width={window.innerWidth}
        height={window.innerHeight}
        onPointerDown={(event: PointerEvent) => touchOcean(event.clientX, event.clientY, false)}
        onPointerMove={(event: PointerEvent) => touchOcean(event.clientX, event.clientY, true)}
        onPointerUp={() => releaseOcean()}
        onRotary={(event: RotaryEvent) => turnOcean(event.delta)}
      />
    )
  }

  onAfterRender() {
    if (this.el) {
      openOcean(this.el.getContext('2d'))
    }
  }

  onDestroy() {
    closeOcean()
  }
}
