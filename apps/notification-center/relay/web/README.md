# Relay dashboard

The web dashboard a Relay device serves over Wi-Fi: a geajs single-page app
(`@geajs/core` + `@geajs/vite-plugin`, TypeScript strict) that talks to the
JSON API in [`../API.md`](../API.md). It is compiled into the firmware and
served gzipped straight from flash.

Pages: PIN login, live feed (2 s polling, search, per-app filter, read, delete,
phone actions, clear all, test notification), apps (show / silent / mute and
priority per app), settings, phone (link state, pairing code, forget, pairing
steps for iPhone and Android) and Wi-Fi (scan and join; also the first-boot
setup flow when `GET /api/setup` reports `setupMode`).

## Develop

```sh
npm run dev        # http://localhost:5181 with the mock API, PIN 123456
npm run check      # tsc --noEmit
```

The mock (`mock/api.ts`, mounted as Vite middleware for `dev` and `preview`)
implements the whole API in memory and adds a fake notification every 9-16 s.
`RELAY_MOCK_SETUP=1 npm run dev` starts in setup mode (or `POST /__mock/setup`
at runtime); `RELAY_MOCK_FEED=0` stops the fake feed.

Dependencies resolve from the `examples/` workspace's `node_modules`; run
`npm install` here only when using this package on its own.

## Build for the device

```sh
npm run build:device
```

1. `vite build` writes `dist/` (one hashed JS, one hashed CSS, `index.html`)
   plus a `.gz` sibling for each file.
2. `scripts/emit-device-assets.mjs` turns the gzipped files into
   `device/relay_dashboard_assets.cpp`: a `gea::host::HttpEmbeddedBundle`
   named `relay-dashboard` whose bytes live in flash `.rodata`, with content
   type, ETag and cache policy per file.

Commit the regenerated `device/relay_dashboard_assets.cpp`; the firmware build
compiles it from the tree and needs no web toolchain.

## Serving it from the device app

The http layer (`core/packages/host`) serves any `HttpReply` whose `file` starts
with `asset://<bundle>` from a registered bundle, on the server worker task:

- `Content-Encoding: gzip`, `Vary: Accept-Encoding`, the file's content type;
- `Cache-Control: public, max-age=31536000, immutable` for `/assets/*`
  (content-hashed names) and `no-cache` for `index.html`;
- a strong `ETag`; a matching `If-None-Match` gets `304` with no body;
- `/` serves `/index.html`; a path whose last segment has no `.` (a client
  route such as `/settings`) also serves `index.html`; a missing file
  (`/assets/old-123.js`, `/favicon.ico`) is a `404`;
- `HEAD` gets the headers without a body.

The bytes never pass through JS, the frame task or the heap.

### 1. `package.json` of the relay app

```json
"gea": {
  "nativeSources": ["web/device/relay_dashboard_assets.cpp"],
  "targets": {
    "esp32": {
      "linkOptions": ["-Wl,-u,gea_http_bundle_relay_dashboard"]
    }
  }
}
```

App native sources are archived into `libmain.a`, and the linker drops an
archive member nothing references. The `-u` makes the bundle's anchor symbol a
real undefined reference, which pulls the object in, and its static
initializer registers the bundle. (`esp32: { ... }` enables the target just as
`esp32: true` does.) On targets other than ESP32 the file compiles to nothing.

### 2. The handler

```ts
import type { HttpReply } from '@geastack/core'

// Everything that is not /api/* is the dashboard.
export function serveDashboard(path: string): HttpReply {
  return { status: 200, file: 'asset://relay-dashboard' + path }
}
```

`status` and `contentType` in the reply are ignored for bundle files (the
bundle decides), and extra `headers` are added unless they name one the bundle
sets. Pass `req.path` (query already stripped).

## Size

Measured on this build: 117.3 KB JS -> 29.5 KB gz, 21.9 KB CSS -> 5.6 KB gz,
1.0 KB HTML -> 0.5 KB gz; **35.6 KB in flash in total**. No web fonts (the
device's setup hotspot has no internet): system UI, rounded and mono stacks.
