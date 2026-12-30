import { Accelerometer, Battery, Clock } from '@geastack/core'
import { checkAudio } from './audio'
import { scheduleRadioChecks } from './radios'
import { checkStorage } from './storage'

function checkSensors() {
  Accelerometer.start()
  setTimeout(() => {
    console.log(
      'accel=' +
        Accelerometer.accelerationX +
        ',' +
        Accelerometer.accelerationY +
        ',' +
        Accelerometer.accelerationZ,
    )
    console.log(
      'gyro=' + Accelerometer.gyroscopeX + ',' + Accelerometer.gyroscopeY + ',' + Accelerometer.gyroscopeZ,
    )
    Accelerometer.close()
  }, 1000)
}

export function startDiagnostics() {
  setTimeout(() => {
    console.log(
      'ER2 clock=' + Clock.epochMs() + ' battery=' + Battery.level() + ' charging=' + Battery.charging(),
    )
    checkStorage('/storage')
    checkStorage('/sdcard')
    checkSensors()
    checkAudio()
  }, 2500)
  scheduleRadioChecks()
}
