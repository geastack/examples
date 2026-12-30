import { BLE, WiFi } from '@geastack/core'

export function scheduleRadioChecks() {
  setTimeout(() => {
    WiFi.setEnabled(true)
    WiFi.startScan()
  }, 6500)
  setTimeout(() => {
    console.log('WiFi scanning=' + WiFi.scanning() + ' networks=' + WiFi.scanCount())
    WiFi.setEnabled(false)
    BLE.init('ER2 check')
    BLE.startAdvertising()
  }, 15000)
  setTimeout(() => {
    console.log('BLE name=' + BLE.deviceName())
    BLE.stopAdvertising()
  }, 30000)
}
