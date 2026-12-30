import { readCacheFile, removeCacheFile, writeCacheFile } from '@geastack/core'

export function checkStorage(root: string) {
  const path = root + '/er2-' + Date.now() + '.bin'
  if (!writeCacheFile(path, new Uint8Array([69, 82, 50]))) {
    console.log(root + ' write unavailable')
    return
  }
  const bytes = readCacheFile(path)
  console.log(
    root + ' readback=' + (bytes.length === 3 && bytes[0] === 69 && bytes[1] === 82 && bytes[2] === 50),
  )
  console.log(root + ' cleanup=' + removeCacheFile(path))
}
