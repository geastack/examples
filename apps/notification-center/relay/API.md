# Relay device HTTP API (v1)

The Relay device serves its management dashboard and this JSON API on port 80
(`http://relay.local/` once mDNS is up, otherwise the IP shown on the device).
In first-boot setup mode the same server runs on the device's own access point
(`Relay-XXXX`, captive portal at `http://192.168.4.1/`).

## Static files

`GET /` and any path that does not start with `/api/` serve the dashboard
(single-page app, gzipped, `Cache-Control: no-cache` for `index.html`,
long-lived for hashed assets). Unknown non-API paths fall back to
`index.html`.

## Auth

Every `/api/*` call except `POST /api/login` and `GET /api/setup` needs
`Authorization: Bearer <token>`; a missing or stale token gets `401`.

| Call | Body | Reply |
| --- | --- | --- |
| `POST /api/login` | `{ "pin": "123456" }` | `{ "token": "..." }` or `401`. The six-digit PIN is shown on the device's status screen; five wrong tries lock login for 60 s (`429` with `Retry-After: <seconds>`) |
| `POST /api/logout` | none | `204`, token revoked |
| `GET /api/setup` | none | `{ "setupMode": true, "deviceName": "Relay" }`. In setup mode (AP only) the PIN is not required and the token is returned by this call as `"token"` |

## Errors

Non-2xx replies carry `{ "error": "<human readable>" }`.

## Types

```ts
interface NotificationItem {
  id: number            // device-local, increasing, stable
  uid: number           // phone-side id (0 for test notifications)
  source: 'ios' | 'android' | 'test'
  appId: string
  appName: string
  title: string
  subtitle: string
  message: string
  time: number          // epoch ms, phone local time
  receivedAt: number    // epoch ms, device clock
  category: number      // ANCS CategoryID
  flags: number         // ANCS EventFlags
  positiveLabel: string
  negativeLabel: string
  read: boolean
  removedOnPhone: boolean
}

interface AppRule {
  mode: 'show' | 'silent' | 'mute'   // show: wake + chime; silent: store, no wake/chime; mute: drop
  priority: boolean                  // shows even during quiet hours
}

interface AppInfo {
  appId: string
  appName: string
  count: number
  lastTime: number
  rule: AppRule
}

interface Settings {
  deviceName: string                // BLE + mDNS name, 1-20 chars
  screenTimeoutSec: number          // 3-60
  brightness: number                // 10-100
  chime: boolean
  vibrate: boolean                  // buzz the motor on wake (boards that have one)
  quietHours: { enabled: boolean; start: string; end: string }  // "HH:MM", device local
  wifiMode: 'always' | 'onDemand'
  wifiTimeoutMin: number            // onDemand only, 1-60
  historyLimit: number              // 50-500
  defaultRule: AppRule              // for apps without their own rule
}

interface Status {
  deviceName: string
  firmware: string
  battery: number          // 0-100
  charging: boolean
  uptimeMs: number
  wifi: { ssid: string; ip: string; rssi: number; mode: 'sta' | 'ap' }
  // state is PhoneLink.state(): 'unsupported' | 'off' | 'advertising' | 'pairing' | 'connected' | 'ready'
  phone: { state: string; platform: 'ios' | 'android' | ''; peerName: string }
  unread: number
  total: number
  seq: number              // bumps on any change to notifications
}
```

## Endpoints

| Call | Body | Reply |
| --- | --- | --- |
| `GET /api/status` | | `Status` |
| `GET /api/notifications?since=<seq>&limit=<n>` | | `{ seq, items: NotificationItem[], deleted: number[], reset: boolean }`, newest first, `limit` defaults to 200. With `since`, only items changed after that seq plus the ids deleted since (the dashboard polls every 2 s). `reset: true` means the cursor is unusable (device rebooted, or the delete log was trimmed past `since`): `items` is then the full list and the client must replace what it has |
| `POST /api/notifications/:id/read` | | `204` |
| `POST /api/notifications/read-all` | | `204` |
| `POST /api/notifications/:id/action` | `{ "positive": boolean }` | `204`; runs the action on the phone. `409` when the phone is not connected |
| `DELETE /api/notifications/:id` | | `204`, removes it from the device history only |
| `DELETE /api/notifications` | | `204`, clears device history |
| `GET /api/apps` | | `AppInfo[]`, most recent first |
| `PUT /api/apps/:appId` | `AppRule` | `AppInfo` |
| `GET /api/settings` | | `Settings` |
| `PUT /api/settings` | partial `Settings` | `Settings` (validated, clamped) |
| `GET /api/phone` | | `{ state, platform, peerName, passkey }`; `passkey` is a six-digit string, `""` when no pairing is in progress |
| `POST /api/phone/forget` | | `204`; deletes bonds, phone must pair again |
| `GET /api/wifi/scan` | | `{ scanning: boolean, networks: { ssid, rssi, secured }[] }`; first call starts a scan |
| `POST /api/wifi` | `{ ssid, password }` | `202`; device joins and leaves setup mode on success, then shows its new IP on screen and answers at `http://relay.local/` |
| `POST /api/test` | `{ title?, message? }` | `NotificationItem`; injects a test notification (wakes the screen like a real one) |
| `POST /api/pin/rotate` | | `204`; new PIN on the device, every token revoked |
