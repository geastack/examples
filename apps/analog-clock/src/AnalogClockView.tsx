import '../styles.css'
import { analogClock } from './ClockStore'

function ClockHand({ className, angle }: { className: string; angle: number }) {
  return <div class={className} style={{ transform: `rotate(${angle / 10}deg)` }} />
}

function dialMarks() {
  const marks: number[] = []

  for (let i = 0; i < 60; i++) {
    marks.push(i)
  }

  return marks
}

const marks = dialMarks()

export function AnalogClockView() {
  return (
    <div class="clock">
      <div class="dial">
        <div class="rim" />
        <div class="face" />
        {marks.map((i) => (
          <div
            class={{ mark: true, hour: i % 5 === 0, quarter: i % 15 === 0 }}
            style={{ transform: `rotate(${i * 6}deg)` }}
          />
        ))}
        <span class="number top">12</span>
        <span class="number right">3</span>
        <span class="number bottom">6</span>
        <span class="number left">9</span>
        <span class="brand">GEASTACK</span>
        <span class="time">{analogClock.timeText}</span>
        <ClockHand angle={analogClock.hourAngle} className="hand short" />
        <ClockHand angle={analogClock.minuteAngle} className="hand long" />
        <ClockHand angle={analogClock.secondAngle} className="hand seconds" />
        <ClockHand angle={analogClock.secondAngle + 1800} className="hand tail" />
        <div class="pin" />
        <div class="hub" />
      </div>
    </div>
  )
}
