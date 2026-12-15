// Oldest first. Both displays start here, then use the sensor's entire window.
export const readings = [65, 62, 56, 48, 44, 46, 53, 61, 64, 59, 52, 48, 42, 45, 50, 57]

export function chartFrame(previous: number, progress: number) {
  let low = readings[0]
  let high = readings[0]
  for (let i = 1; i < readings.length; i++) {
    low = Math.min(low, readings[i])
    high = Math.max(high, readings[i])
  }
  const span = Math.max(20, high - low)
  const bottom = (high + low - span) / 2
  const shift = Math.round(18 * (1 - progress))
  let line = ''
  if (shift > 0) {
    const oldY = 32 - Math.round(28 * (previous - bottom) / span)
    line = 'M' + (shift - 14) + ' ' + oldY
  }
  let y = 0
  for (let i = 0; i < readings.length; i++) {
    const last = i === readings.length - 1
    const value = last ? readings[i - 1] + (readings[i] - readings[i - 1]) * progress : readings[i]
    y = 32 - Math.round(28 * (value - bottom) / span)
    const x = last ? 274 : 4 + 18 * i + shift
    line += (i === 0 && shift === 0 ? 'M' : ' L') + x + ' ' + y
  }
  const left = shift > 0 ? shift - 14 : 4
  return {line, y, area: line + ' L274 36 L' + left + ' 36 Z', range: low + '% - ' + high + '%'}
}
