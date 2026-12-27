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
#define O_LEFTS 124
#define O_RIGHTS 128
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
// The outline of the sea, 512 to a cell: the box its corners are drawn around,
// their radius, and one over that as a fraction.
#define O_CORE_X 336
#define O_CORE_Y 340
#define O_RADIUS 344
#define O_PER_RADIUS 348
// How far the glass is from the middle in rows 36 to 55, in 1/256 cell.
#define O_CHORDS 352
// The same outline for the bubbles, in cells and as fractions: the box, and the
// radius squared.
#define O_PEARL_BOX_X 356
#define O_PEARL_BOX_Y 360
#define O_PEARL_REACH 364
// The grid: the cells of a row, the rows, and all the cells; where its middle
// is, 512 to a cell; and the first of the twenty rows that the glass shoves.
#define O_ACROSS 368
#define O_DOWN 372
#define O_CELLS 376
#define O_CENTER_X 380
#define O_CENTER_Y 384
#define O_SHOVE_TOP 388
// The first row whose gains go on at the start of `chip`: one pass tells the
// others.
#define O_WRAP 392
// The last place a ray of light may have, in 1/256 sample, and where the
// tables of the light start in `chip`.
#define O_SHAFT_END 396
#define O_TABLES 400
#define O_WORDS 101

#ifdef __ASSEMBLER__
// For passes that have the block at a2. The cells of a row, eight and sixteen
// at a time, and the bytes of `rows` rows of lanes.
#define GROUPS(to) \
    l32i to, a2, O_ACROSS; \
    srli to, to, 3
#define HALVES(to) \
    l32i to, a2, O_ACROSS; \
    srli to, to, 4
#define ROWS(to, rows) \
    l32i to, a2, O_ACROSS; \
    mull to, to, rows; \
    slli to, to, 1
#endif
