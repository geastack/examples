#pragma once

// What ocean_boat.S works on: a block of words, filled by ocean_native.h (and
// by scripts/boat-asm.mjs). Offsets are in bytes.

// The arrays of the brush and of the picture, under the names boat.ts has for
// them, the picture's own rows as LEFTS and RIGHTS.
#define B_CELLS 0
#define B_NEAR 4
#define B_FAR 8
#define B_SHARES 12
#define B_COLOR 16
#define B_COVER 20
#define B_LEFTS 24
#define B_RIGHTS 28
// The rows a shape touches.
#define B_Y0 32
#define B_Y1 36
#define B_INK 40
// An outline, and the matrix (a -b e / b a f) it goes through.
#define B_POINTS 44
#define B_ENDS 48
#define B_CONTOURS 52
#define B_A 56
#define B_B 60
#define B_E 64
#define B_F 68
#define B_WORDS 18
