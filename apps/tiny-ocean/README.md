# Tiny Ocean

A watch face with a sea in it, for the round 466 × 466 display of the
[M5Stack StopWatch](https://docs.m5stack.com/en/core/StopWatch). The water
breaks against the numerals, throws foam and spray, bends what lies behind it
and carries a small boat. Light falls past the numerals and leaves their shadows
in the water.

![A wave breaks over the time and lifts the boat](screenshot.png)

Left alone, the sea only rocks gently. The big waves are yours to make:

- **Tilt** the watch and the water runs to the lower side.
- **Turn the ring**, on a board that has a rotary, and each click pushes the water:
  clockwise to the left. Quick clicks add up, and turning back and forth builds
  waves.
- **Tap** or **drag** to strike the water.
- **Tap twice** quickly to hear the sea, and twice again to silence it. It starts
  silent.
- **Hold a finger still for 0.7 seconds**, anywhere, to switch engines. The name
  of the one that runs stands below the seconds: `TS` or `ASM`.

## Any display

The sea is made for the display it runs on, and painted in that display's own
pixels: nothing is enlarged or reduced. The water is a grid of cells of six
pixels, and a display gets as many of them as it takes to cover it, in sixteens
across and in pairs down. The picture is what the grid shows, less seven pixels
along each side: 466 × 466 for the 80 × 80 cells of the StopWatch. The dial, its
marks, the numerals, the seconds, the boat and the light all take their sizes
and places from that outline, which is measured once at the start, in
[`ocean/bezel.ts`](ocean/bezel.ts). Both engines take the size of the grid as a
value, so the same code runs every display.

| Display                                                                                                             | Cells   | Picture   |
| ------------------------------------------------------------------------------------------------------------------- | ------- | --------- |
| Round 466 × 466, the StopWatch                                                                                      | 80 × 80 | 466 × 466 |
| 410 × 502 with corners, the [Waveshare Touch AMOLED 2.06](https://www.waveshare.com/esp32-s3-touch-amoled-2.06.htm) | 80 × 86 | 466 × 502 |
| Round 412 × 412                                                                                                     | 80 × 72 | 466 × 418 |
| Round 360 × 360, the [VIEWE DesKnob](https://github.com/VIEWESMART/VIEWE-DesKnob)                                   | 64 × 64 | 370 × 370 |
| 360 × 480 with corners                                                                                              | 64 × 84 | 370 × 490 |
| 240 × 320 with corners                                                                                              | 48 × 56 | 274 × 322 |

A round display shows a circle of its picture. Any other is filled out to its
edges and follows the corners the board says its glass has. Where the picture is
a few pixels larger than the display, the display shows the middle of it.

The limits:

- The grid has 32 to 80 cells across and 32 to 86 down. A display wider than 466
  pixels has the sea in the middle of its columns, with black beside it: a round
  480 × 480 one shows the 466-pixel sea with a dark ring of 7 pixels around it. One
  taller than 502 has the sea at the bottom, and the rows above it hold the top
  of the dial and no water.
- A display of fewer than 178 pixels either way shows the middle of a sea of 32
  cells.
- The water finds its way back from past the glass by the radius of the corner,
  so a corner counts as at least 40 pixels round. That holds while a step carries
  the water less than three quarters of that, which it does down to some 30 cells
  across. A display smaller than that would need coarser cells than six pixels,
  and there is no setting for that: the cell size is fixed.
- A grid of more than 6500 cells, such as the 80 × 86 one, takes a longer block
  of the chip's own memory: three lanes for each cell instead of two.

The DesKnob has no motion sensor, so its ring takes the place of tilting.

The time comes from the board's clock.

## Sound

The sea is heard as well, and nothing of it is recorded. With every picture the
water says how much of it breaks, how fast it moves, how many drops fly and how
many bubbles rise, and an `AudioWorklet` makes the sound of that:

- a deep body for the water that moves, a wash that gets brighter the more of it
  breaks, and the hiss of the foam, which lasts longest;
- drops, gurgles and the plop after a tap, each a pocket of air that rings at a
  pitch that its size decides, as real ones do;
- a knock of the hull when a wave hits the boat.

It is made at 24000 samples a second. On the DesKnob that happens on the first core, which
has time to spare, so there are as many pictures per second as without sound.

`node scripts/sound.mjs sea.wav` writes it to a file, without a board.

## Two engines

The app is written in TypeScript, and that is what runs after a start. The same
passes also exist as hand-written vector assembly for the ESP32-S3 and the
ESP32-S31. Both make the same sea, so switching compares nothing but the code.
Averages over one minute each on the watch, taken when the sea still rocked harder
by itself:

| ms per picture              | `TS`   | `ASM`  |
| --------------------------- | ------ | ------ |
| Water, on the second core   | 18.4   | 7.7    |
| Light and foam, second core | 12.1   | 6.7    |
| Painting, first core        | 24.4   | 11.4   |
| **Pictures per second**     | **30** | **54** |

A calm sea reaches the display's 60 pictures per second with `ASM`, a rough one
41 to 45. In that engine the second core also shades part of the picture, as many
rows as it takes for both cores to finish together.

The DesKnob has not been measured since its sea became one of its own size, 64 ×
64 cells, painted by the first core as on the other boards. Only the second core
of the ESP32-S31 has a vector unit.

Both chips run the same assembly files. They are written in the instructions of the
ESP32-S3; [`native/ocean_chip.h`](native/ocean_chip.h) has a macro for each of them
that says how the ESP32-S31, a RISC-V processor with nearly the same vector unit,
does it.

## Run it

After `npm install` at the root of this repository, and `npx gea setup` to
register the board:

```sh
npx gea flash tiny-ocean --board <alias>
```

Other processors than these two run the `TS` engine only. On the ESP32-S3, PSRAM and
flash run at 120 MHz, which ESP-IDF calls experimental; remove `overclock` from
`package.json` for the standard clocks.

## How it works

| Path                                                             | Purpose                                                                     |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------- |
| [`ocean/water.ts`](ocean/water.ts)                               | The water: particles on a grid the size of the display, its light and foam. |
| [`ocean/bezel.ts`](ocean/bezel.ts)                               | The outline of the glass, from the display's size and corners.              |
| [`ocean/water.worker.ts`](ocean/water.worker.ts)                 | Runs the water and draws the boat on the second core.                       |
| [`ocean/shade.ts`](ocean/shade.ts)                               | Paints the picture, a strip of rows at a time, with `ctx.drawRows`.         |
| [`ocean/ocean.ts`](ocean/ocean.ts)                               | Passes three frames round between the two, and handles touch and engine.    |
| [`ocean/face.ts`](ocean/face.ts), [`glyphs.ts`](ocean/glyphs.ts) | The dial and its numerals, filled from outlines.                            |
| [`ocean/pane.ts`](ocean/pane.ts)                                 | Shows the part of the picture that lies behind a display of another size.   |
| [`ocean/listen.ts`](ocean/listen.ts)                             | Asks the water what there is to hear.                                       |
| [`ocean/sound.ts`](ocean/sound.ts)                               | Makes the sound; `surf.worklet.ts` plays it, `speaker.ts` tells it what to. |
| [`native/`](native)                                              | The assembly, and the compiler plugin that binds it to the TypeScript.      |

The numerals and letters are taken from
[Archivo](https://github.com/Omnibus-Type/Archivo), except for the 1, the 4 and
the comma ([license](ocean/Archivo-OFL.txt)).

## Checks

`npm test` sails the whole app without a display. The scripts below need the
`compiler`, `core`, `targets` and `cli` repositories next to this one:

| Script                                      | What it does                                                                                                                                                         |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/{water,motion,boat,paint}-asm.mjs` | Runs the assembly in an emulator, compares it to the TypeScript and counts its cycles. With `--knob=<serial number>` a connected DesKnob does it, over its debugger. |
| `scripts/cycles.mjs`                        | The same for the compiled TypeScript (`--paint` for the painter). Needs one earlier build.                                                                           |
| `scripts/watch.mjs`                         | Switches engines on a connected board and reports the frame rates.                                                                                                   |
| `scripts/sound.mjs`                         | Writes the sound of a calm, a struck, a turned and a rough sea to a file.                                                                                            |
| `scripts/preview.mjs`, `scripts/stats.mjs`  | Draws pictures of the sea, and measures its height, speed and packing.                                                                                               |

The water, motion and paint checkers and the preview take `--display=<width>x<height>:<corners>`
for a display other than the StopWatch's, with the radius of its corners in
pixels, or -1 for a round one: `node scripts/paint-asm.mjs --display=410x502:70`.
