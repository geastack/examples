import { Store } from '@geastack/core'

class PatternStore extends Store {
  inverted = false

  keyDown(code: string) {
    console.log('down=' + code)
    // Only the first KEY press changes the test pattern.
    if (code === 'User' && !this.inverted) this.inverted = true
  }

  keyUp(code: string) {
    console.log('up=' + code)
  }
}

export const pattern = new PatternStore()
