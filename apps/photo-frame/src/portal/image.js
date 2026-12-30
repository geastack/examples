import { dither, indexedPng } from './png.js'

export async function prepare(file, width, height, colors) {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight)
    const w = width / scale,
      h = height / scale
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(
      image,
      (image.naturalWidth - w) / 2,
      (image.naturalHeight - h) / 2,
      w,
      h,
      0,
      0,
      width,
      height,
    )
    if (!colors.length) {
      return await new Promise((resolve, reject) => {
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(Error('Could not encode photo.'))),
          'image/jpeg',
          0.9,
        )
      })
    }
    if (colors.length > 16) throw Error('This palette exceeds the 4-bit PNG limit.')
    const palette = colors.map((color) => {
      const rgb = parseInt(color.slice(1), 16)
      return [rgb >> 16, (rgb >> 8) & 255, rgb & 255]
    })
    const rows = dither(ctx.getImageData(0, 0, width, height).data, width, height, palette)
    const bytes = await indexedPng(rows, width, height, palette)
    return new Blob([bytes], { type: 'image/png' })
  } finally {
    URL.revokeObjectURL(url)
  }
}
