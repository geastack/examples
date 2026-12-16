import { useEffect, useState } from 'react'
import './pomodoro.css'

const longBreakEvery = 4

function formatTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  return String(minutes) + ':' + (remainder < 10 ? '0' : '') + String(remainder)
}

export default function Pomodoro() {
  const [focusMinutes, setFocusMinutes] = useState(25)
  const [phase, setPhase] = useState('focus')
  const [completed, setCompleted] = useState(0)
  const [seconds, setSeconds] = useState(25 * 60)
  const [deadline, setDeadline] = useState(0)

  const phaseMinutes = phase === 'focus' ? focusMinutes : phase === 'short' ? 5 : 15
  const running = deadline !== 0

  useEffect(() => {
    if (deadline === 0) return

    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
      setSeconds(remaining)
      if (remaining > 0) return

      setDeadline(0)
      if (phase === 'focus') {
        const total = completed + 1
        const longBreak = total % longBreakEvery === 0
        setCompleted(total)
        setPhase(longBreak ? 'long' : 'short')
        setSeconds((longBreak ? 15 : 5) * 60)
      } else {
        setPhase('focus')
        setSeconds(focusMinutes * 60)
      }
    }, 200)
    return () => clearInterval(timer)
  }, [deadline, phase, completed, focusMinutes])

  function toggleTimer() {
    if (running) {
      const remaining = Math.ceil((deadline - Date.now()) / 1000)
      if (remaining <= 0) return
      setSeconds(remaining)
      setDeadline(0)
    } else {
      setDeadline(Date.now() + seconds * 1000)
    }
  }

  function adjustFocus(change: number) {
    const minutes = Math.min(60, Math.max(1, focusMinutes + change))
    setFocusMinutes(minutes)
    setSeconds(minutes * 60)
  }

  return (
    <main className="pomodoro">
      <h1 className="phase">{phase === 'focus' ? 'Focus' : phase === 'short' ? 'Short break' : 'Long break'}</h1>
      <div className="time" role="timer">{formatTime(seconds)}</div>
      <div className="actions">
        <button onClick={toggleTimer}>{running ? 'Pause' : seconds === phaseMinutes * 60 ? 'Start' : 'Resume'}</button>
        <button onClick={() => {
          setDeadline(0)
          setSeconds(phaseMinutes * 60)
        }}>Reset</button>
      </div>
      <div className="sessions" aria-live="polite">{String(completed)} focus sessions completed</div>
      {phase === 'focus' && !running && seconds === focusMinutes * 60 && (
        <div className="settings">
          <button aria-label="Shorter focus session" onClick={() => adjustFocus(-1)}>−</button>
          <span>Focus duration</span>
          <button aria-label="Longer focus session" onClick={() => adjustFocus(1)}>+</button>
        </div>
      )}
    </main>
  )
}
