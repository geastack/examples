import { Store } from '@geastack/core'

class FpsStore extends Store {
  text = 'FPS --'
}

export const fps = new FpsStore()
