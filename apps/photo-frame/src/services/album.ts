import {
  Display,
  Files,
  loadImage,
  readCacheFile,
  writeCacheFile,
  removeCacheFile,
} from '@geastack/core'

// Each slot records the active image copy and its duration in minutes.
export const slots = 5
export const minutes = [0, 0, 0, 0, 0]
const copies = [0, 0, 0, 0, 0]
const directory = Files.dataDirectory() + '/photo-frame'
const root = directory + '/'
export const indexed = Display.palette.length > 0

function selector(i: number): string {
  return root + i + '.idx'
}
function file(i: number, copy: number): string {
  return root + i + '-' + copy + (indexed ? '.png' : '.jpg')
}
export function photoPath(i: number): string {
  return file(i, copies[i])
}

// Browser canvas JPEGs use baseline SOF0. Check dimensions before allocating a decoded image.
function jpegFits(data: Uint8Array, width: number, height: number): boolean {
  if (data[0] !== 255 || data[1] !== 216) return false
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  let pos = 2
  while (pos + 9 <= data.length && data[pos] === 255) {
    const marker = data[pos + 1]
    const length = view.getUint16(pos + 2)
    if (length < 2 || pos + length + 2 > data.length) return false
    if (marker === 192)
      return length >= 8 && view.getUint16(pos + 5) === height && view.getUint16(pos + 7) === width
    if (marker === 218 || marker === 217) return false
    pos += 2 + length
  }
  return false
}

export function validFrame(data: Uint8Array): boolean {
  const { width, height } = Display
  if (data.length < 33 || data.length > 2 * 1024 * 1024) return false
  if (indexed) {
    if (data.length > width * height + 4096) return false
    if (data[0] !== 137 || data[1] !== 80 || data[2] !== 78 || data[3] !== 71) return false
    const header = new DataView(data.buffer, data.byteOffset, data.byteLength)
    if (
      header.getUint32(16) !== width ||
      header.getUint32(20) !== height ||
      data[24] !== 4 ||
      data[25] !== 3
    )
      return false
  } else if (!jpegFits(data, width, height)) return false
  const image = loadImage(data)
  const valid = image.width === width && image.height === height
  image.dispose()
  return valid
}

export function loadAlbum(): boolean {
  // Preserve the original example's album on upgrade without copying photos.
  const legacy = Files.dataDirectory() + '/er2-frame'
  if (
    indexed &&
    !Files.exists(directory) &&
    Files.exists(legacy) &&
    !Files.rename(legacy, directory)
  )
    return false
  const probe = root + 'ready.tmp'
  if (!writeCacheFile(probe, new Uint8Array([1]))) return false
  removeCacheFile(probe)
  for (let i = 0; i < slots; i++) {
    minutes[i] = 0
    const meta = readCacheFile(selector(i))
    if (meta.length !== 2 || meta[0] > 1 || meta[1] < 1 || meta[1] > 15) continue
    if (!Files.exists(file(i, meta[0]))) continue
    copies[i] = meta[0]
    minutes[i] = meta[1]
  }
  return true
}

export function savePhoto(i: number, data: Uint8Array, duration: number): boolean {
  const copy = 1 - copies[i]
  const path = file(i, copy)
  if (!writeCacheFile(path, data)) return false
  const check = readCacheFile(path)
  if (check.length !== data.length) return false
  for (let j = 0; j < check.length; j++) if (data[j] !== check[j]) return false
  if (!writeCacheFile(selector(i), new Uint8Array([copy, duration]))) return false
  if (minutes[i]) removeCacheFile(photoPath(i))
  copies[i] = copy
  minutes[i] = duration
  return true
}

export function erasePhoto(i: number): boolean {
  if (!minutes[i] || !removeCacheFile(photoPath(i))) return false
  removeCacheFile(selector(i))
  minutes[i] = 0
  return true
}

export function nextPhoto(after: number): number {
  for (let n = 1; n <= slots; n++) {
    const i = (after + n) % slots
    if (minutes[i]) return i
  }
  return -1
}
