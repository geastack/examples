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
- **Hold a finger still for 0.7 seconds**, anywhere, to switch engines. The name
  of the one that runs stands below the seconds: `TS` or `ASM`.

It also runs on round displays of other sizes, such as the 360 × 360 one of the
[VIEWE DesKnob](https://github.com/VIEWESMART/VIEWE-DesKnob), an ESP32-S31. That
board has no motion sensor, so its ring takes the place of tilting.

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

On the DesKnob the cores share the work differently. Only the second core of the
ESP32-S31 has a vector unit, so that one does the water and the painting, and the
first core fits the finished pictures to the display. Averages over half a minute
each, on a calm sea:

| ms per picture                    | `TS`   | `ASM`  |
| --------------------------------- | ------ | ------ |
| Water, light and foam, core 1     | 17.2   | 8.6    |
| Painting, core 1                  | 15.9   | 6.8    |
| Fitting it to the display, core 0 | 16.4   | 12.2   |
| **Pictures per second**           | **29** | **60** |

With the ring turned back and forth all the time it is 27 against 57.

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
| [`ocean/water.ts`](ocean/water.ts)                               | The water: about 8000 particles on an 80 × 80 grid, its light and foam.     |
| [`ocean/water.worker.ts`](ocean/water.worker.ts)                 | Runs the water and draws the boat on the second core.                       |
| [`ocean/shade.ts`](ocean/shade.ts)                               | Paints the picture, a strip of rows at a time, with `ctx.drawRows`.         |
| [`ocean/ocean.ts`](ocean/ocean.ts)                               | Passes three frames round between the two, and handles touch and engine.    |
| [`ocean/face.ts`](ocean/face.ts), [`glyphs.ts`](ocean/glyphs.ts) | The dial and its numerals, filled from outlines.                            |
| [`ocean/scene.worker.ts`](ocean/scene.worker.ts)                 | Water and painting together on the second core, for other display sizes.    |
| [`ocean/lens.ts`](ocean/lens.ts)                                 | Fits those pictures to the display on the first core.                       |
| [`ocean/listen.ts`](ocean/listen.ts)                             | Asks the water what there is to hear.                                       |
| [`ocean/sound.ts`](ocean/sound.ts)                               | Makes the sound; `surf.worklet.ts` plays it, `speaker.ts` tells it what to. |
| [`native/`](native)                                              | The assembly, and the compiler plugin that binds it to the TypeScript.      |

The numerals and letters are taken from
[Archivo](https://github.com/Omnibus-Type/Archivo), except for the 1, the 4 and
the comma ([license](ocean/Archivo-OFL.txt)).

## Checks

`npm test` sails the whole app without a display. The scripts below need the
`compiler`, `core`, `targets` and `cli` repositories next to this one:

| Script                                           | What it does                                                                                                                                                         |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/{water,motion,boat,paint,lens}-asm.mjs` | Runs the assembly in an emulator, compares it to the TypeScript and counts its cycles. With `--knob=<serial number>` a connected DesKnob does it, over its debugger. |
| `scripts/cycles.mjs`                             | The same for the compiled TypeScript (`--paint` for the painter). Needs one earlier build.                                                                           |
| `scripts/watch.mjs`                              | Switches engines on a connected board and reports the frame rates.                                                                                                   |
| `scripts/sound.mjs`                              | Writes the sound of a calm, a struck, a turned and a rough sea to a file.                                                                                            |
| `scripts/preview.mjs`, `scripts/stats.mjs`       | Draws pictures of the sea, and measures its height, speed and packing.                                                                                               |
