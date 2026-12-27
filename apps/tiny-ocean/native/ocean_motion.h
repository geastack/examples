#pragma once

// What ocean_motion.S works on besides the block of ocean_water.h: a block of
// words, filled by ocean_native.h (and by scripts/water-asm.mjs). Offsets
// are in bytes. All but the seed, the offsets and the pointers are fractions.

#define M_PACE 0
#define M_TILT 4
#define M_LIFT 8
// What the two above go to.
#define M_TO_TILT 12
#define M_TO_LIFT 16
#define M_SWING 20
#define M_SWELL 24
#define M_SEED 28
// Three wanderers, each with the places of its `from`, `to` and `at`.
#define M_SWAY 32
#define M_PUSH 44
#define M_PULL 56
#define M_CYCLE 68
#define M_OFFSET_0 72
#define M_OFFSET_1 76
#define M_BOAT_X 80
#define M_BOAT_VX 84
#define M_BOAT_Y 88
#define M_BOAT_VY 92
#define M_ROLL 96
#define M_SPIN 100
// Where the boat drifts back to, and between which places it stays.
#define M_HOME 104
#define M_PORT 108
#define M_STARBOARD 112
#define M_WORDS 29
