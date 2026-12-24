#pragma once

// What ocean_water.S works on: a block of words, filled by ocean_native.h
// (and by scripts/water-asm.mjs). Offsets are in bytes.

// The arrays of water.ts, under the names they have there.
#define O_X 0
#define O_Y 4
#define O_U 8
#define O_V 12
#define O_FOAM 16
#define O_CHIP 20
#define O_GRID 24
#define O_FACE_U 28
#define O_FACE_V 32
#define O_BASE_U 36
#define O_BASE_V 40
#define O_SHARE 44
#define O_FACE_X 48
#define O_FACE_Y 52
#define O_ROOM 56
#define O_AIR 60
#define O_FOAMY 64
#define O_GAS 68
#define O_GASSY 72
#define O_TRACKS 76
#define O_SURFACE 80
#define O_BOTTOM 84
#define O_WALL 88
#define O_SUN 92
#define O_BEAM 96
#define O_RIMS 100
#define O_RIM_ROWS 104
#define O_SHORE 108
#define O_SHORES 112
#define O_WIND 116
#define O_EDGE 120
#define O_NEAR 124
#define O_FAR 128
#define O_HOLLOW 132
#define O_RAYS 136
#define O_KERNEL 140
#define O_LEANS 144
#define O_STEEP 148
#define O_FLYING 152
#define O_FRAME 156
#define O_WHOLE 160
#define O_RAMP 168
#define O_SHORE_ROWS 172
#define O_SKIN 180
#define O_CLOSED 184
#define O_MEMORY 188

// And numbers.
#define O_COUNT 192
#define O_TOP 196
#define O_FLIGHTS 200
#define O_EMPTY 204
#define O_FORCE_U 208
#define O_FORCE_V 212
#define O_KEEP 216
#define O_CROWD 220
#define O_FULL 224
#define O_SWEEPS 228
// What the surface moves by, of 256.
#define O_CALM 232
// Ticks in a step and how much foam fades, of 256.
#define O_TICKS 236
#define O_FADING 240
#define O_WALL_TOP 244
#define O_WALL_ROWS 248
#define O_TICK 252
// Of the second order of what wears the patterns down, and what carries them.
#define O_AGAIN 256
#define O_PULL 260
#define O_EDGES 264
// How far air reaches down in a step, and how fast water may thin out.
#define O_REACH 268
#define O_EASE 272
// How much of the light is left after a step, of 256.
#define O_FADE 276
// Where the lists of cells that the glass cuts end, and the row to start from:
// the passes tell each other.
#define O_RED_END 280
#define O_BLACK_END 284
#define O_FIRST 288
// Rows from the top that hold neither water nor depth since the last step, and
// what goes on top before the patterns are rounded off.
#define O_DRY 292
#define O_ODDS 296
// How many drops and bubbles there are, the bubbles, and where to look for new
// ones.
#define O_DROPS 300
#define O_PEARLS 304
#define O_PEARL_X 308
#define O_PEARL_Y 312
#define O_PEARL_R 316
#define O_PEARL_AGE 320
#define O_SIFT 324
#define O_BETWEEN 328
// Ticks in a step, as a fraction.
#define O_PACE 332
#define O_WORDS 84
