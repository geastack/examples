import { Component, Display, mount, rgb, type GeaCanvasElement } from '@geastack/core'

const width = Math.floor(window.innerWidth)
const height = Math.floor(window.innerHeight)

class Screensaver extends Component<GeaCanvasElement> {
  started = false
  template() {
    return <canvas width={width} height={height} style={{ width, height }} />
  }

  onAfterRender() {
    if (this.started) return
    this.started = true
    const ctx = this.el!.getContext('2d')
    let start = -1
    requestAnimationFrame(function draw(now) {
      if (start < 0) start = now
      const seconds = (now - start) / 1000
      if (seconds >= 600) {
        Display.sleep()
        return
      }
      // Ten seconds of mid-gray each minute, then a soft moving wave.
      const phase = seconds % 60
      const strength = Math.min(1, Math.max(0, (phase - 10) / 3), (60 - phase) / 3)
      const vertical = Math.floor(seconds / 60) % 2 === 0
      const size = vertical ? width : height
      for (let i = 0; i < size; i++) {
        const value = Math.round(128 + 108 * strength * Math.sin(2 * Math.PI * (i / size - seconds / 8)))
        ctx.fillStyle = rgb(value, value, value)
        if (vertical) ctx.fillRect(i, 0, 1, height)
        else ctx.fillRect(0, i, width, 1)
      }
      requestAnimationFrame(draw)
    })
  }
}
Display.setBrightness(50)
Display.setFrameRate(24)
mount(Screensaver)
