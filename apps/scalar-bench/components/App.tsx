import { Component } from '@geastack/core'
import { bench } from '../stores/BenchStore'

export class App extends Component {
  template() {
    return (
      <div class="bench-app">
        <span class="bench-title">Scalar bench</span>
        <span class="bench-status">{bench.status}</span>
        {bench.rows.map((row) => (
          <div class="bench-row">
            <span>{row.name}</span>
            <span>{`${row.ms} ms`}</span>
          </div>
        ))}
        <div class="cell-grid">
          {bench.cells.map((cell) => (
            <span class="cell">{cell.value}</span>
          ))}
        </div>
      </div>
    )
  }
}
