import { Component } from '@geastack/core'
import { stopwatch } from '../store'
import { ArcTopClock } from '../../../common/arc_top_clock/ArcTopClock'
import './view.css'

export class StopWatch extends Component {
  template() {
    return (
      <div class="stopwatch">
        <ArcTopClock />
        <button
          class="sw-left"
          style={{ left: 108 + stopwatch.swLeftX, top: 54 + stopwatch.swLeftY }}
          onClick={() => stopwatch.left()}
        >
          {stopwatch.swState === 2 ? 'RESET' : 'LAP'}
        </button>
        <button
          class={stopwatch.swState === 1 ? 'sw-right stop' : 'sw-right'}
          style={{ left: 252 + stopwatch.swRightX, top: 54 + stopwatch.swRightY }}
          onClick={() => stopwatch.right()}
        >
          {stopwatch.swState === 1 ? 'STOP' : 'START'}
        </button>
        <div class="sw-info">
          <span class="elapsed">{stopwatch.elapsed}</span>
          <div class="divider" />
          <virtual-list
            class="laps"
            momentum="true"
            content-height={stopwatch.lapHeight + 98}
            id="lap-history"
            onScroll={() =>
              stopwatch.showLaps(document.getElementById('lap-history')?.scrollTop ?? 0)
            }
          >
            <span class="lap-label" style={{ top: stopwatch.lapTop }}>
              {stopwatch.lapLabels}
            </span>
            <span class="lap-time" style={{ top: stopwatch.lapTop }}>
              {stopwatch.lapTimes}
            </span>
            <span class="lap-label" style={{ top: stopwatch.oddLapTop }}>
              {stopwatch.oddLapLabels}
            </span>
            <span class="lap-time" style={{ top: stopwatch.oddLapTop }}>
              {stopwatch.oddLapTimes}
            </span>
            <span class="no-laps">{stopwatch.emptyLabel}</span>
          </virtual-list>
        </div>
      </div>
    )
  }
}
