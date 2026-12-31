# Photo Frame

Turn a Geastack ESP32 board into a standalone slideshow. Join its Wi-Fi, pick up to five photos in your browser and choose how long each stays on screen. The frame saves the processed images on microSD and plays them without a phone, router or internet connection.

## Install

Choose a board with Wi-Fi access point support, a writable FAT microSD card, a display large enough for two QR codes and enough memory to decode a panel-sized image.

With Node.js 22.12 or later, npm and Git installed, run these commands from the directory where you want to create the project. The CLI installs the dependencies automatically.

```sh
npm i -g @geastack/cli
gea create photo-frame --example photo-frame --yes
cd photo-frame
gea setup
```

Choose **Known supported board**, select your board and save its USB serial number and alias. Install the toolchain if prompted. For the [Waveshare ER2](https://github.com/geastack/waveshare/tree/main/epaper-1.69-er2), use the commands below. For other boards, replace `er2` with your alias. Flashing replaces the installed firmware.

```sh
gea boards show er2
gea flash --board er2 --app photo-frame
```

On the Waveshare ER2 the first screen takes about 18 seconds to appear. Upgrading from `er2-frame` moves the old album directory and saved Wi-Fi key to the new names when the destinations do not exist. Keep a backup if you plan to switch back to the old firmware.

## Add photos

1. Scan **1. Wi-Fi** and confirm the join. The network name and password also appear on screen. Stay connected if your phone warns that there is no internet.
2. Scan **2. Photos** or open [the local album](http://192.168.4.1/) in your browser. The macOS Wi-Fi Join window blocks file selection. The frame skips captive portal redirects. On macOS you can run [open.command](open.command) before joining to open the browser automatically. It waits up to two minutes without changing network settings.
3. Choose photos and tap a thumbnail for a larger preview. Set each duration to 1–15 minutes. The default is three minutes.
4. Tap **Save & play** and wait for confirmation. Slides follow slot order and wrap to the first photo. The interval includes the panel refresh. A single photo stays displayed without repeated refreshes.
5. Use **Show QR** in the browser, tap a touchscreen, or press a button mapped to `User` or `Enter` to return to setup. Tap or press again to resume. After boot or setup a saved album resumes automatically after 90 seconds. With no photos the QR codes remain visible.

To replace a saved photo, tap × and confirm. Deletion is immediate. The next photo fills the first free slot. Uploads and duration changes take effect on **Save & play**. Anyone who joins the frame's network can view and change the album.

## How the display controls the result

The device serves its capabilities at `/album`. The browser center-crops and resizes each original before uploading. The original and its EXIF metadata stay on the client.

| Display property | How Photo Frame uses it |
| --- | --- |
| `width`, `height` | Output size and aspect ratio in the current orientation |
| `cornerRadius` | Scales the physical radius to the thumbnail and preview. A 400 × 400 panel with radius 200 appears circular. |
| `palette` | Up to 16 nominal hex colors trigger Floyd–Steinberg dithering and 4-bit indexed PNG. An empty array selects full-color JPEG. |
| `refreshTime` | Estimated full refresh in milliseconds. Zero omits the estimate. |

The frame reads the saved image directly through `<img src={frame.source} />`. Each slot keeps two alternating file names under `/sdcard/photo-frame/`. A two-byte `.idx` file selects the verified copy and duration. The Wi-Fi key lives in `/storage/photo-frame.key`.

## Source and verification

- `src/components/Frame.tsx` displays the photo over the setup canvas drawn by `src/display/setup.ts`.
- `src/stores/FrameStore.ts` owns playback, setup, input events and a single timeout.
- `src/services/` handles storage, Wi-Fi and HTTP.
- `src/portal/` is the offline Gea web app. The ESP32 prebuild runs `build-portal.mjs` to bundle the runtime, components and styles into one HTML document.

Run `npm run check` and `npm test` here. Use `npm run build:portal` to build just the browser UI. For a hardware check, upload three different photos at one minute each, reboot, and verify that playback resumes after setup and returns to the first photo after three transitions.
