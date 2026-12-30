function uint32(value) {
  const bytes = new Uint8Array(4)
  new DataView(bytes.buffer).setUint32(0, value)
  return bytes
}

function chunk(name, data) {
  const type = new TextEncoder().encode(name)
  let crc = -1
  for (const bytes of [type, data]) {
    for (const byte of bytes) {
      crc ^= byte
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
  }
  return new Blob([uint32(data.length), type, data, uint32(~crc)])
}

// PNG color type 3, 4 bits per index, filter 0 on each scanline.
export async function indexedPng(rows, width, height, palette) {
  const stream = new Blob([rows]).stream().pipeThrough(new CompressionStream('deflate'))
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer())
  const png = new Blob(
    [
      Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
      chunk('IHDR', Uint8Array.of(...uint32(width), ...uint32(height), 4, 3, 0, 0, 0)),
      chunk('PLTE', Uint8Array.from(palette.flat())),
      chunk('IDAT', compressed),
      chunk('IEND', new Uint8Array()),
    ],
    { type: 'image/png' },
  )
  return new Uint8Array(await png.arrayBuffer())
}

// Diffuse quantization error in the browser so preview and panel use identical ink codes.
export function dither(rgba, width, height, palette) {
  const rowBytes = 1 + Math.ceil(width / 2)
  const stride = width * 4
  const data = new Uint8Array(rowBytes * height)
  const work = new Float32Array(rgba)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const k = y * stride + x * 4
      let best = Infinity,
        code = 0
      for (let i = 0; i < palette.length; i++) {
        const c = palette[i]
        const d = (work[k] - c[0]) ** 2 + (work[k + 1] - c[1]) ** 2 + (work[k + 2] - c[2]) ** 2
        if (d < best) {
          best = d
          code = i
        }
      }
      data[1 + y * rowBytes + (x >> 1)] |= x % 2 ? code : code << 4
      for (let j = 0; j < 3; j++) {
        const e = (work[k + j] - palette[code][j]) / 16
        if (x + 1 < width) work[k + j + 4] += 7 * e
        if (y + 1 < height) {
          if (x > 0) work[k + j + stride - 4] += 3 * e
          work[k + j + stride] += 5 * e
          if (x + 1 < width) work[k + j + stride + 4] += e
        }
      }
    }
  }
  return data
}
