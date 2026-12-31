import { Component, type GeaCanvasElement, type PointerEvent } from '@geastack/core'
import { studio } from '../stores/CameraStudioStore'
import './App.css'

export class App extends Component {
  canvasEl: GeaCanvasElement | null = null
  started = false

  onAfterRender() {
    if (this.started || !this.canvasEl) {
      return
    }

    this.started = true
    const ctx = this.canvasEl.getContext('2d')

    requestAnimationFrame(function loop(ms) {
      if (studio.gallery) {
        studio.draw(ctx, ms)
      }

      requestAnimationFrame(loop)
    })
  }

  template() {
    return (
      <div class={{ 'studio-root': true, reviewing: studio.gallery }}>
        <div class={{ 'studio-shell': true, fullscreen: studio.fullscreen }}>
          <div class="stage">
            <div class="viewfinder-frame" onClick={() => studio.toggleFullscreen()}>
              <camera class="viewfinder" facing="back" fit="contain" />
            </div>
          </div>

          <div class="panel">
            {studio.mosaico && (
              <button class="chip library" onClick={() => studio.browse()}>
                <span>Gallery</span>
              </button>
            )}
            {!studio.mosaico && <span class="title">gea camera</span>}
            <span class="status">{studio.status}</span>

            <div class="row">
              <button
                class={{ chip: true, on: studio.exposureActive }}
                onClick={() => studio.cycleExposure()}
              >
                <span>{studio.aeLabel}</span>
              </button>
              <button
                class={{ chip: true, on: studio.zoomActive }}
                onClick={() => studio.cycleZoom()}
              >
                <span>{studio.zoomLabel}</span>
              </button>
            </div>

            <div class="row">
              <button class="shutter" onClick={() => studio.capture()}>
                <span>CAP</span>
              </button>
              <button
                class={{ rec: true, on: studio.recording }}
                onClick={() => studio.toggleRecording()}
              >
                <span>{studio.recording ? 'STOP' : 'REC'}</span>
              </button>
            </div>
          </div>
        </div>
        <div class={{ viewer: true, overview: studio.grid }}>
          <div class="toolbar">
            <span class="heading">{studio.heading}</span>
            <button class="return" onClick={() => studio.live()}>
              <span>Live</span>
            </button>
          </div>
          <canvas
            class="media"
            ref={this.canvasEl}
            width={320}
            height={180}
            onPointerDown={(event: PointerEvent) => studio.openTile(event.clientX, event.clientY)}
          />
          <div class={{ navigation: true, hidden: !studio.grid }}>
            <button
              class={{ chip: true, hidden: studio.singlePage }}
              onClick={() => studio.showGrid(studio.page - 1)}
            >
              <span>Prev</span>
            </button>
            <span class="counter">{studio.pageLabel}</span>
            <button
              class={{ chip: true, hidden: studio.singlePage }}
              onClick={() => studio.showGrid(studio.page + 1)}
            >
              <span>Next</span>
            </button>
          </div>
          <div class={{ navigation: true, hidden: studio.grid }}>
            <button class="chip" onClick={() => studio.showGrid(studio.page)}>
              <span>Grid</span>
            </button>
            <button class="chip" onClick={() => studio.select(studio.index + 1)}>
              <span>Prev</span>
            </button>
            <button
              class={{ chip: true, accent: true, hidden: !studio.video }}
              onClick={() => studio.play()}
            >
              <span>{studio.playLabel}</span>
            </button>
            <button class="chip" onClick={() => studio.select(studio.index - 1)}>
              <span>Next</span>
            </button>
          </div>
        </div>
      </div>
    )
  }
}
