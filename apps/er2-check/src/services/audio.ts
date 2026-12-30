import { Audio, audioContext, readCacheFile, removeCacheFile } from '@geastack/core'

export async function checkAudio() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const path = '/storage/er2-' + Date.now() + '.wav'
  const recorder = new MediaRecorder(stream, { mimeType: 'audio/wav', path })
  recorder.start()
  setTimeout(() => {
    Audio.setVolume(20)
    const osc = audioContext.createOscillator()
    osc.frequency.value = 660
    osc.connect(audioContext.destination)
    osc.start(audioContext.currentTime)
    osc.stop(audioContext.currentTime + 0.25)
  }, 300)
  setTimeout(() => {
    recorder.stop()
    for (const track of stream.getTracks()) track.stop()
    const bytes = readCacheFile(path)
    let peak = 0
    for (let i = 44; i + 1 < bytes.length; i += 2) {
      const sample = bytes[i] + bytes[i + 1] * 256
      peak = Math.max(peak, Math.min(sample, 65536 - sample))
    }
    console.log('mic WAV bytes=' + bytes.length + ' peak=' + peak + ' cleanup=' + removeCacheFile(path))
  }, 1100)
}
