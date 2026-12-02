import { WiFi } from '@geastack/core'
import { WIFI_ON_DEMAND } from '../shared/types'
import { startServer, stopServer } from './api'
import { relay } from './model'
import { NET_CONNECTING, NET_FAILED, NET_OFF, NET_ONLINE, NET_SETUP, net } from './netState'

// Wi-Fi policy:
//  - No network configured: setup mode. The device runs an open access point
//    "Relay-XXXX" with a captive portal; the dashboard (same server) collects
//    the home network through POST /api/wifi.
//  - wifiMode "always": joined at boot and kept on.
//  - wifiMode "onDemand" (default): off until turned on from the status
//    screen or a long PWR press, then off again after wifiTimeoutMin without
//    dashboard requests.

const CONNECT_TIMEOUT_MS = 30000

function setState(state: number) {
  if (net.state != state) {
    net.state = state
    net.version++
  }
}

function apSuffix(): string {
  const mac = WiFi.accessPointMac()
  let hex = ''
  for (let i = 0; i < mac.length; i++) {
    const ch = mac.charAt(i)
    if (ch != ':') hex += ch
  }
  return hex.length >= 4 ? hex.substring(hex.length - 4).toUpperCase() : '0000'
}

export function startSetupMode() {
  net.setupMode = 1
  net.apSsid = 'Relay-' + apSuffix()
  net.apUp = WiFi.startAccessPoint(net.apSsid) ? 1 : 0
  if (net.apUp) {
    WiFi.startCaptivePortal()
    startServer()
  } else {
    net.lastError = 'Access point unavailable'
  }
  setState(NET_SETUP)
}

function leaveSetupMode() {
  if (!net.setupMode) return
  stopServer()
  WiFi.stopCaptivePortal()
  WiFi.stopAccessPoint()
  net.setupMode = 0
  net.apUp = 0
  net.version++
}

function offDeadline(nowMs: number): number {
  if (relay.settings.wifiMode != WIFI_ON_DEMAND) return 0
  return nowMs + relay.settings.wifiTimeoutMin * 60000
}

export function wifiOn(nowMs: number) {
  if (net.setupMode) return
  if (relay.wifiSsid.length == 0) {
    startSetupMode()
    return
  }
  net.offAt = offDeadline(nowMs)
  net.lastActivity = nowMs
  if (net.state == NET_ONLINE || net.state == NET_CONNECTING) return
  net.lastError = ''
  net.connectingSince = nowMs
  WiFi.configure(relay.wifiSsid, relay.wifiPassword)
  setState(NET_CONNECTING)
}

export function wifiOff() {
  if (net.setupMode) return
  stopServer()
  WiFi.setEnabled(false)
  net.offAt = 0
  setState(NET_OFF)
}

export function wifiActive(): boolean {
  return net.state == NET_ONLINE || net.state == NET_CONNECTING || net.state == NET_SETUP
}

export function initNetwork(nowMs: number) {
  if (relay.wifiSsid.length == 0) {
    startSetupMode()
    return
  }
  if (relay.settings.wifiMode != WIFI_ON_DEMAND) wifiOn(nowMs)
  // The platform may bring the radio up with build-time credentials; on
  // demand means off until asked.
  else if (WiFi.enabled()) WiFi.setEnabled(false)
}

// The Wi-Fi mode changed in settings.
export function applyWifiMode(nowMs: number) {
  if (net.setupMode) return
  if (relay.settings.wifiMode != WIFI_ON_DEMAND) wifiOn(nowMs)
  else if (net.state == NET_ONLINE || net.state == NET_CONNECTING) net.offAt = offDeadline(nowMs)
}

export function tickNetwork(nowMs: number) {
  // A join requested over HTTP (from setup mode or to change networks).
  if (net.joinAt != 0 && nowMs >= net.joinAt) {
    net.joinAt = 0
    leaveSetupMode()
    stopServer()
    net.state = NET_OFF
    wifiOn(nowMs)
    net.joinFromSetup = 1
  }

  if (net.state == NET_CONNECTING) {
    if (WiFi.connected()) {
      setState(NET_ONLINE)
      startServer()
      if (net.joinFromSetup) net.announce = 1
      net.joinFromSetup = 0
    } else if (nowMs - net.connectingSince > CONNECT_TIMEOUT_MS) {
      net.lastError = 'Could not join ' + relay.wifiSsid
      if (net.joinFromSetup) {
        // The new credentials did not work: go back to the access point so the
        // dashboard can be reached again.
        net.joinFromSetup = 0
        WiFi.setEnabled(false)
        startSetupMode()
      } else {
        setState(NET_FAILED)
      }
    }
  } else if (net.state == NET_ONLINE) {
    if (!WiFi.connected()) {
      net.connectingSince = nowMs
      setState(NET_CONNECTING)
    }
  }

  if (net.state == NET_ONLINE || net.state == NET_CONNECTING || net.state == NET_FAILED) {
    if (net.offAt != 0) {
      // Dashboard traffic keeps an on-demand connection alive.
      const extended = offDeadline(net.lastActivity)
      if (extended > net.offAt) net.offAt = extended
      if (nowMs >= net.offAt) wifiOff()
    }
  }
}

// Seconds until an on-demand connection turns off, 0 when it stays on.
export function wifiSecondsLeft(nowMs: number): number {
  if (net.offAt == 0) return 0
  const left = Math.ceil((net.offAt - nowMs) / 1000)
  return left > 0 ? left : 0
}
