import { useState } from 'react'
import './counter.css'

export default function Counter() {
  const [count, setCount] = useState(0)
  return (
    <div className="counter">
      <h1 className="counter-title">Coffee Orders</h1>
      <div className="counter-value" aria-live="polite">{String(count)}</div>
      <div className="counter-caption">orders to make</div>
      <div className="counter-controls">
        <button aria-label="Order made" onClick={() => setCount((previous) => previous - 1)}>−</button>
        <button aria-label="Add order" onClick={() => setCount((previous) => previous + 1)}>+</button>
      </div>
    </div>
  )
}
