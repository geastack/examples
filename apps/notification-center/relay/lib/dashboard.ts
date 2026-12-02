import type { HttpReply } from '@geastack/core'

// Static serving of the web dashboard (examples/apps/notification-center/relay/web).
//
// The dashboard build is compiled into the firmware as the "relay-dashboard"
// asset bundle (web/device/relay_dashboard_assets.cpp, listed in
// gea.nativeSources and kept by the esp32 linkOptions). The native http layer
// serves "asset://relay-dashboard<path>" from flash with gzip, ETag/304, cache
// headers, the index.html fallback for extensionless (client-side) routes and
// 404 for missing assets; the reply's status and contentType are ignored for
// bundle files.

export const DASHBOARD_BUNDLE = 'asset://relay-dashboard'

// One static request. `path` is the request path without the query string.
export function serveDashboard(path: string): HttpReply {
  return { status: 200, file: DASHBOARD_BUNDLE + path }
}
