import { Store } from '@geajs/core'
import { prepare } from '../image.js'

export interface Photo {
  slot: number
  name: string
  url: string
  blob: Blob
  options: { minutes: number; label: string; selected: boolean }[]
  minutes: number
  stored: boolean
  dirty: boolean
  confirm: boolean
  removeLabel: string
}

async function api(url: string, method = 'GET', body?: Blob) {
  const response = await fetch(url, { method, body, cache: 'no-store' })
  if (!response.ok) throw Error((await response.text()).slice(0, 120) || 'Frame did not respond.')
  return response
}

class AlbumStore extends Store {
  network = ''
  notice = 'Reading the microSD card…'
  width = 0
  height = 0
  palette: string[] = []
  cornerRadius = 0
  refreshTime = 0

  get radius() {
    if (!this.cornerRadius) return '0'
    return (
      (100 * this.cornerRadius) / this.width +
      '% / ' +
      (100 * this.cornerRadius) / this.height +
      '%'
    )
  }

  get refreshNotice() {
    return this.refreshTime >= 1000
      ? ' Refresh takes about ' + Math.ceil(this.refreshTime / 1000) + ' seconds.'
      : ''
  }

  photos: Photo[] = []
  ready = false
  busy = false
  preview = ''
  private options(value: number) {
    return Array.from({ length: 15 }, (_, i) => ({
      minutes: i + 1,
      label: i + 1 + ' min',
      selected: value === i + 1,
    }))
  }

  get device() {
    return this.network || 'Connecting…'
  }
  get online() {
    return !!this.network
  }
  get count() {
    return this.photos.length
  }
  get full() {
    return this.count === 5
  }
  get disabled() {
    return this.busy || !this.ready
  }
  get playDisabled() {
    return this.disabled || !this.count
  }

  private async run(action: () => Promise<void>) {
    if (this.busy) return
    this.busy = true
    try {
      await action()
    } catch (error) {
      this.notice =
        error instanceof Error && error.message !== 'Failed to fetch'
          ? error.message
          : 'Reconnect to Frame Wi-Fi and try again.'
    } finally {
      this.busy = false
    }
  }

  private add(slot: number, name: string, blob: Blob, minutes: number, stored: boolean) {
    const photo = {
      slot,
      name,
      blob,
      url: URL.createObjectURL(blob),
      minutes,
      options: this.options(minutes),
      stored,
      dirty: !stored,
      confirm: false,
      removeLabel: '×',
    }
    this.photos = [...this.photos, photo].sort((a, b) => a.slot - b.slot)
  }

  load() {
    return this.run(async () => {
      const state = await (await api('/album')).json()
      this.network = state.network
      this.width = state.width
      this.height = state.height
      this.palette = state.palette
      this.cornerRadius = state.cornerRadius
      this.refreshTime = state.refreshTime
      if (!state.ready) throw Error('Insert a writable microSD card and restart the frame.')
      for (const [slot, minutes] of state.minutes.entries()) {
        if (!minutes) continue
        this.add(slot, 'Saved photo', await (await api('/photo/' + slot)).blob(), minutes, true)
      }
      this.ready = true
      this.notice = this.count ? 'Loaded from microSD.' : 'Photos stay on your frame.'
    })
  }

  addFiles(files: File[]) {
    if (this.disabled || !files.length) return
    return this.run(async () => {
      if (files.length + this.count > 5) throw Error('Choose fewer photos. The frame holds five.')
      for (const file of files) {
        this.notice = 'Preparing ' + file.name + '…'
        const blob = await prepare(file, this.width, this.height, this.palette)
        let slot = 0
        while (this.photos.some((photo) => photo.slot === slot)) slot++
        this.add(slot, file.name, blob, 3, false)
      }
      this.notice = 'Tap a preview to enlarge. Save & play to start.'
    })
  }

  play() {
    return this.run(async () => {
      for (const photo of this.photos) {
        if (!photo.dirty) continue
        this.notice = 'Saving slot ' + (photo.slot + 1) + ' to microSD…'
        await api('/photo/' + photo.slot + '?' + photo.minutes, 'POST', photo.blob)
        photo.stored = true
        photo.dirty = false
      }
      await api('/play', 'POST')
      this.notice = 'Playing from microSD.' + this.refreshNotice
    })
  }

  showCode() {
    return this.run(async () => {
      await api('/setup', 'POST')
      this.notice = 'QR requested. Saved photos resume in 90 seconds.'
    })
  }

  showPreview(url: string) {
    this.preview = url
  }
  closePreview() {
    this.preview = ''
  }

  remove(slot: number) {
    const photo = this.photos.find((p) => p.slot === slot)
    if (!photo) return
    if (photo.stored && !photo.confirm) {
      photo.confirm = true
      photo.removeLabel = 'Delete?'
      setTimeout(() => {
        photo.confirm = false
        photo.removeLabel = '×'
      }, 4000)
      return
    }
    return this.run(async () => {
      if (photo.stored) await api('/photo/' + slot, 'DELETE')
      this.photos = this.photos.filter((p) => p.slot !== slot)
      URL.revokeObjectURL(photo.url)
      this.notice = 'Photo removed.'
    })
  }

  duration(slot: number, minutes: number) {
    const photo = this.photos.find((p) => p.slot === slot)
    if (!photo) return
    photo.minutes = minutes
    photo.options = this.options(minutes)
    photo.dirty = true
    this.notice = 'Save & play to apply your changes.'
  }
}

export const album = new AlbumStore()
