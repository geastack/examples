import { type Face } from './face'

const days = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

// Keeps the numerals and the date of a face up to date.
export class Hours {
  face: Face
  minute = -1
  next = ''

  constructor(face: Face) {
    this.face = face
  }

  // Works ahead on the next minute's numerals, and returns whether others stand
  // there from now on.
  tell(now: number): boolean {
    const minute = Math.floor(now / 60000)

    if (minute === this.minute) {
      this.face.prepare(this.next, 1)

      return false
    }

    const date = new Date(now)
    const label = days[date.getDay()] + ', ' + months[date.getMonth()] + ' ' + date.getDate()

    this.minute = minute
    this.next = clock(new Date(now + 60000))

    return this.face.show(clock(date), label)
  }
}

function clock(date: Date) {
  const hours = date.getHours()
  const minutes = date.getMinutes()

  return (hours < 10 ? '0' : '') + hours + (minutes < 10 ? '0' : '') + minutes
}
