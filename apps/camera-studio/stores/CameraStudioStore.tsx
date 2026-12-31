import {
  Store,
  Camera,
  imageFromId,
  listCacheFiles,
  readFileRange,
  loadImage,
  loadImageFile,
  type CanvasRenderingContext2D,
  type CameraExposureMode,
} from '@geastack/core'

// Drives the unified camera surface. The <camera> JSX element (App.tsx) owns
// the live preview; this store holds control state + status and issues the
// imperative Camera.* operations (capture / record / AE / WB / zoom).
export class CameraStudioStore extends Store {
  status = 'Tap a control'
  exposureLevel = 0 // 0 = auto, 1 = bright, 2 = dark
  zoom = 1
  recording = false
  lastCaptureId = -1
  captureCount = 0
  // Reactive labels shown ON the control buttons so their state is visible and
  // sticks across taps (the status line alone is easy to miss).
  aeLabel = 'Auto'
  zoomLabel = '1x'
  // true = full-screen viewfinder (no chrome); false = framed viewfinder + controls.
  // The app launches full-screen; a tap on the viewfinder toggles between the two.
  fullscreen = true

  get exposureActive() {
    return this.exposureLevel !== 0
  }

  get zoomActive() {
    return this.zoom !== 1
  }

  start() {
    this.status = Camera.isAvailable() ? 'Ready' : 'No camera on this device'
  }

  // Tapping the viewfinder swaps between the full-screen preview and the framed
  // preview + controls. (Full-screen is also the cheaper render: the camera owns
  // the whole panel, so there's no chrome to compose around it.)
  toggleFullscreen() {
    this.fullscreen = !this.fullscreen
  }

  cycleExposure() {
    this.exposureLevel = (this.exposureLevel + 1) % 3
    const mode: CameraExposureMode = 'continuous'
    let bias = 0
    let label = 'Auto'

    if (this.exposureLevel === 1) {
      bias = 2
      label = 'Bright'
    } else if (this.exposureLevel === 2) {
      bias = -2
      label = 'Dark'
    }

    Camera.setExposure({ mode, bias })
    this.aeLabel = label
    this.status = label
  }

  cycleZoom() {
    this.zoom = this.zoom >= 3 ? 1 : this.zoom + 1
    Camera.setZoom(this.zoom)
    this.zoomLabel = this.zoom + 'x'
    this.status = 'Zoom ' + this.zoom + 'x'
  }

  gallery = false
  playing = false
  video = false
  saving = false
  files: string[] = []
  index = 0
  offset = 0
  nextAt = 0
  timestamp = 0
  redraw = false
  grid = false
  page = 0
  tile = 0
  scanOffset = 0
  scanMs = 0
  scanFrames = 0
  retries = 0
  durationFiles: string[] = []
  durationValues: number[] = []
  scanTile = 0
  durations: number[] = []

  get pages() {
    return Math.ceil(this.files.length / 4)
  }

  get pageLabel() {
    return this.page + 1 + ' / ' + this.pages
  }

  get singlePage() {
    return this.pages <= 1
  }

  get heading() {
    return this.grid ? 'Gallery' : this.status
  }

  get playLabel() {
    return this.playing ? 'Pause' : 'Play'
  }

  get mosaico() {
    const devices = Camera.getDevices()

    return devices.length > 0 && devices[0].id === 'mosaico-left-dvp'
  }

  browse() {
    if (this.recording || this.saving) {
      return
    }

    const names = listCacheFiles('/nand')
    const files: string[] = []

    for (const name of names) {
      if (
        (name.startsWith('photo-') && name.endsWith('.jpg')) ||
        (name.startsWith('clip-') && name.endsWith('.mjpeg'))
      ) {
        files.push(name.slice(name.indexOf('-') + 1))
      }
    }

    if (!files.length) {
      this.status = 'Gallery empty'

      return
    }

    this.files = files.sort()
    // Keep the live surface mounted. Reopening the DVP stream after JPEG
    // playback can fail to reserve its contiguous 720p buffers.
    this.gallery = true
    this.durations = []

    for (let i = 0; i < files.length; i++) {
      const known = this.durationFiles.indexOf(this.mediaPath(i))

      this.durations.push(known < 0 ? 0 : this.durationValues[known])
    }

    this.showGrid(0)
  }

  showGrid(page: number) {
    this.page = (page + this.pages) % this.pages
    this.grid = true
    this.playing = false
    this.redraw = true
    this.retries = 0
    this.tile = 0
    this.scanTile = 0
    this.scanOffset = 0
    this.scanMs = 0
    this.scanFrames = 0
  }

  openTile(x: number, y: number) {
    if (!this.grid) {
      return
    }

    const slot = (y >= 240 ? 2 : 0) + (x >= 240 ? 1 : 0)
    const index = this.files.length - 1 - this.page * 4 - slot

    if (index >= 0) {
      this.select(index)
    }
  }

  mediaPath(index: number) {
    const name = this.files[index]

    return (name.endsWith('.mjpeg') ? '/nand/clip-' : '/nand/photo-') + name
  }

  word(data: Uint8Array, i: number) {
    return data[i] + 256 * data[i + 1] + 65536 * data[i + 2] + 16777216 * data[i + 3]
  }

  timed(header: Uint8Array) {
    return (
      header.length === 18 &&
      header[0] === 255 &&
      header[1] === 216 &&
      header[2] === 255 &&
      header[3] === 239 &&
      header[4] === 0 &&
      header[5] === 14 &&
      header[6] === 71 &&
      header[7] === 69 &&
      header[8] === 65 &&
      header[9] === 49
    )
  }

  badge(ctx: CanvasRenderingContext2D, slot: number, ms: number) {
    const x = 7 + (slot % 2) * 160
    const y = 65 + Math.floor(slot / 2) * 90
    const seconds = Math.max(1, Math.round(ms / 1000))
    const label = Math.floor(seconds / 60) + ':' + (seconds % 60 < 10 ? '0' : '') + (seconds % 60)

    ctx.fillStyle = '#141414'
    ctx.fillRect(x, y, 52, 19)
    ctx.fillStyle = '#ffc875'
    ctx.beginPath()
    ctx.moveTo(x + 5, y + 5)
    ctx.lineTo(x + 12, y + 10)
    ctx.lineTo(x + 5, y + 15)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.font = '13px Oswald'
    ctx.fillText(ms > 0 ? label : '...', x + 17, y + 14)
  }

  // Decode one thumbnail at a time and discard the full-size image immediately.
  // Read only APP15 headers to determine duration. Older clips have no clock.
  drawGrid(ctx: CanvasRenderingContext2D) {
    const first = this.files.length - 1 - this.page * 4
    const count = Math.min(4, first + 1)

    if (this.redraw) {
      this.redraw = false
      ctx.fillStyle = '#111111'
      ctx.fillRect(0, 0, 320, 180)
    }

    if (this.tile < count) {
      const slot = this.tile

      this.tile++
      const index = first - slot
      const x = (slot % 2) * 160
      const y = Math.floor(slot / 2) * 90
      const path = this.mediaPath(index)
      const video = path.endsWith('.mjpeg')
      let length = 0

      if (video) {
        const head = readFileRange(path, 0, 18)

        length = this.timed(head) ? this.word(head, 10) : 65536
      }

      const image = video
        ? loadImage(readFileRange(path, 0, Math.min(786448, length)))
        : loadImageFile(path)

      if (image.width > 0 && image.height > 0) {
        const scale = Math.min(160 / image.width, 90 / image.height)
        const w = Math.round(image.width * scale)
        const h = Math.round(image.height * scale)

        ctx.drawImage(image, x + (160 - w) / 2, y + (90 - h) / 2, w, h)
        image.dispose()
        this.retries = 0
      } else if (this.retries < 2) {
        this.retries++
        this.tile--

        return
      } else {
        this.retries = 0
        ctx.fillStyle = '#e5e5e5'
        ctx.font = '13px Oswald'
        ctx.fillText('Unavailable', x + 48, y + 47)
      }

      ctx.fillStyle = '#111111'
      ctx.fillRect(x, y, 160, 2)
      ctx.fillRect(x, y + 88, 160, 2)
      ctx.fillRect(x, y, 2, 90)
      ctx.fillRect(x + 158, y, 2, 90)
      if (video) {
        this.badge(ctx, slot, this.durations[index])
      }

      return
    }

    if (this.scanTile >= count) {
      return
    }

    const index = first - this.scanTile
    const path = this.mediaPath(index)

    if (!path.endsWith('.mjpeg') || this.durations[index] > 0) {
      this.scanTile++

      return
    }

    for (let step = 0; step < 4; step++) {
      const head = readFileRange(path, this.scanOffset, 18)

      if (this.timed(head)) {
        const length = this.word(head, 10)

        if (length >= 20 && length <= 786448) {
          this.scanOffset += length
          this.scanMs = this.word(head, 14)
          this.scanFrames++
          continue
        }
      } else if (head.length > 0) {
        const block = readFileRange(path, this.scanOffset, 32768)

        for (let i = 1; i < block.length; i++) {
          if (block[i - 1] === 255 && block[i] === 217) {
            this.scanFrames++
          }
        }

        this.scanMs = Math.round(((this.scanFrames - 1) * 1000) / 15)
        if (block.length === 32768) {
          this.scanOffset += 32767

          return
        }
      }

      const duration =
        this.scanMs + (this.scanFrames > 1 ? Math.round(this.scanMs / this.scanFrames) : 0)

      this.durations[index] = duration
      if (duration > 0) {
        this.durationFiles.push(path)
        this.durationValues.push(duration)
      }

      this.badge(ctx, this.scanTile, duration)
      this.scanTile++
      this.scanFrames = 0
      this.scanMs = 0
      this.scanOffset = 0

      return
    }
  }

  select(index: number) {
    this.index = (index + this.files.length) % this.files.length
    this.grid = false
    this.page = Math.floor((this.files.length - 1 - this.index) / 4)
    this.retries = 0
    this.video = this.files[this.index].endsWith('.mjpeg')
    this.playing = this.video
    this.offset = 0
    this.timestamp = 0
    this.nextAt = 0
    this.redraw = true
    this.status =
      this.index + 1 + ' / ' + this.files.length + (this.video ? '   Video' : '   Photo')
  }

  live() {
    this.playing = false
    this.grid = false
    this.gallery = false
    this.status = 'Ready'
  }

  play() {
    if (!this.video) {
      return
    }

    this.playing = !this.playing
    this.nextAt = 0
  }

  draw(ctx: CanvasRenderingContext2D, now: number) {
    if (this.gallery && this.grid) {
      this.drawGrid(ctx)

      return
    }

    if (!this.gallery || (!this.redraw && (!this.playing || now < this.nextAt))) {
      return
    }

    this.redraw = false
    const path = this.mediaPath(this.index)
    let length = 0

    if (this.video) {
      const header = readFileRange(path, this.offset, 18)

      if (!header.length && this.offset > 0) {
        this.playing = false
        this.offset = 0
        this.timestamp = 0

        return
      }

      if (this.timed(header)) {
        length = this.word(header, 10)
        const ms = this.word(header, 14)

        if (this.nextAt > 0 && now < this.nextAt + ms - this.timestamp) {
          return
        }

        this.nextAt = this.nextAt > 0 ? this.nextAt + ms - this.timestamp : now
        this.timestamp = ms
        // When display work overruns a frame, keep the clip clock in sync.
        // Never skip the final picture or skip on a decoder retry.
        if (this.retries === 0 && length >= 20 && length <= 786448 && now - this.nextAt > 66) {
          const next = readFileRange(path, this.offset + length, 18)

          if (this.timed(next) && this.word(next, 14) - ms <= now - this.nextAt) {
            const size = this.word(next, 10)

            if (size >= 20 && size <= 786448) {
              this.offset += length
              this.timestamp = this.word(next, 14)
              this.nextAt += this.timestamp - ms
              length = size
            }
          }
        }
      } else {
        // Older clips are concatenated JPEGs without timing metadata.
        let data = readFileRange(path, this.offset, 16384)

        if (data.length === 16384) {
          let complete = false

          for (let i = 1; i < data.length; i++) {
            if (data[i - 1] === 255 && data[i] === 217) {
              complete = true
              break
            }
          }

          if (!complete) {
            data = readFileRange(path, this.offset, 128 * 1024)
          }
        }

        for (let i = 1; i < data.length; i++) {
          if (data[i - 1] === 255 && data[i] === 217) {
            length = i + 1
            break
          }
        }

        this.nextAt = now + 67
      }

      if (length < 4 || length > 786448) {
        this.status = 'Invalid clip'
        this.playing = false

        return
      }
    }

    const start = Date.now()
    const image = this.video
      ? loadImage(readFileRange(path, this.offset, length))
      : loadImageFile(path)

    if (image.width <= 0 || image.height <= 0) {
      if (this.retries < 2) {
        this.retries++
        this.redraw = true
        this.nextAt = 0

        return
      }

      this.status = 'Cannot decode'
      this.playing = false

      return
    }

    this.retries = 0
    const decoded = Date.now()

    this.offset += length
    // A quarter-size canvas keeps 720p on the integer sampler. The display
    // compositor then scales the canvas to 480 x 270, like the live preview.
    const scale = Math.min(1, 320 / image.width, 180 / image.height)
    const w = Math.round(image.width * scale)
    const h = Math.round(image.height * scale)

    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, 320, 180)
    ctx.drawImage(image, (320 - w) / 2, (180 - h) / 2, w, h)
    image.dispose()
    if (Date.now() - start > 100 || this.offset === length) {
      console.log(
        'Gallery decode ms ' +
          (decoded - start) +
          ' draw ms ' +
          (Date.now() - decoded) +
          ' bytes ' +
          length,
      )
    }
  }

  capture() {
    if (this.saving || this.recording) {
      return
    }

    if (this.mosaico) {
      this.saving = true
      this.status = 'Saving…'
      // A JPEG sink asks the Mosaico worker for exactly one full sensor frame.
      const path = '/nand/photo-' + Date.now() + '.jpg'

      Camera.startRecording({ path, fps: 15 }).then(() => {
        if (!Camera.isRecording()) {
          this.saving = false
          this.status = 'Cannot save'

          return
        }

        setTimeout(() => {
          Camera.stopRecording().then((photo) => {
            this.saving = false
            this.status = photo.durationMs > 0 ? 'Photo saved' : 'Capture failed'
          })
        }, 0)
      })

      return
    }

    Camera.capturePhoto().then((photo) => {
      if (photo.imageId < 0) {
        this.status = 'Capture failed'

        return
      }

      if (this.lastCaptureId >= 0) {
        imageFromId(this.lastCaptureId).dispose()
      }

      this.lastCaptureId = photo.imageId
      this.captureCount++
      this.status = 'Photo ' + this.captureCount + ' · ' + photo.width + 'x' + photo.height
    })
  }

  toggleRecording() {
    if (this.saving) {
      return
    }

    if (this.recording) {
      this.recording = false
      Camera.stopRecording().then((clip) => {
        if (clip.durationMs > 0) {
          this.durationFiles.push(clip.path)
          this.durationValues.push(clip.durationMs)
        }

        this.status =
          clip.durationMs > 0 ? 'Saved ' + Math.round(clip.durationMs) + ' ms' : 'Recording failed'
      })

      return
    }

    const devices = Camera.getDevices()
    const directory =
      devices.length > 0 && devices[0].id === 'mosaico-left-dvp' ? '/nand' : '/sdcard'
    const path = directory + '/clip-' + Date.now() + '.mjpeg'

    Camera.startRecording({ path, fps: 15 }).then(() => {
      this.recording = Camera.isRecording()
      this.status = this.recording ? 'Recording…' : 'Cannot record'
    })
  }
}

export const studio = new CameraStudioStore()
