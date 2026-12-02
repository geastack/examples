// Wi-Fi state shared by the network manager (lib/network.ts), the HTTP API and
// the screens. Plain cells only, so module scope never holds a host object.

export const NET_OFF = 0
export const NET_CONNECTING = 1
export const NET_ONLINE = 2
export const NET_SETUP = 3
export const NET_FAILED = 4

export const HTTP_PORT = 80
export const SETUP_ADDRESS = '192.168.4.1'

export const net = {
  state: NET_OFF,
  // Setup mode: no Wi-Fi configured, so the device runs its own access point.
  setupMode: 0,
  apUp: 0,
  apSsid: '',
  connectingSince: 0,
  // onDemand: when Wi-Fi turns itself off again (0 = never).
  offAt: 0,
  // A join requested over HTTP is applied a moment later, after the reply has
  // left on the access point that the join tears down.
  joinAt: 0,
  joinFromSetup: 0,
  // Set when a join requested over HTTP came online: the screen shows the new
  // address once (the controller clears it).
  announce: 0,
  serverHandle: 0,
  serverListening: 0,
  lastActivity: 0,
  lastError: '',
  // Bumped whenever anything above changes, for the screens.
  version: 1
}
