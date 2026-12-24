// Fits a row of the Ocean's picture to a display of another width, by hand: what
// `blend` in lens.ts does. The ESP32-S31 has no vector unit on the core that does
// this, so there are two pixels to a register, and none of a vector's.
#include "ocean_chip.h"
#ifdef OCEAN_ASSEMBLY

#define L_ABOVE 0
#define L_OUT 4
#define L_LINE 8
#define L_BEFORE 12
#define L_SHARE 16
#define L_NEAR 20
#define L_WIDTH 24
#define L_LOW 28
// To the pixel below.
#define ROW 932

    .section .text.ocean, "ax", @progbits

//   ocean_lens(call)
    .balign 4
    .global ocean_lens
    .type ocean_lens, @function
ocean_lens:
    entry a1, 32
    // The columns that count, from an even one on, in pairs.
    l32i a3, a2, L_NEAR
    l32i a4, a2, L_BEFORE
    l32i a5, a2, L_WIDTH
    sub a5, a5, a3
    addx4 a6, a3, a4
    l32i a6, a6, 0
    addi a5, a5, -1
    addx4 a7, a5, a4
    l32i a7, a7, 0
    srli a6, a6, 1
    slli a6, a6, 1
    addi a7, a7, 3
    sub a7, a7, a6
    srli a7, a7, 1
    l32i a8, a2, L_ABOVE
    l32i a9, a2, L_LINE
    addx2 a8, a6, a8
    addx4 a9, a6, a9
    l32i a11, a2, L_LOW
    movi a10, 32
    sub a10, a10, a11
    // Red and blue of the first pixel with green of the second, 0x07e0f81f, and
    // the other way round.
    movi a13, 0x7e1
    slli a12, a13, 16
    sub a12, a12, a13
    movi a13, -1
    slli a3, a13, 16
    xor a13, a13, a12

    // One row between two of the picture: green in the upper half of each word,
    // so that all of a pixel can be multiplied at once.
    loop a7, .Llens_down
    l32i a5, a8, 0
    l32i a6, a8, ROW
    addi a8, a8, 4
    and a7, a5, a12
    and a14, a6, a12
    mull a7, a7, a10
    mull a14, a14, a11
    and a5, a5, a13
    and a6, a6, a13
    srli a5, a5, 5
    srli a6, a6, 5
    mull a5, a5, a10
    mull a6, a6, a11
    add a7, a7, a14
    srli a7, a7, 5
    and a7, a7, a12
    add a5, a5, a6
    and a5, a5, a13
    extui a14, a7, 0, 16
    slli a15, a5, 16
    or a14, a14, a15
    srli a5, a5, 16
    s32i a14, a9, 0
    and a7, a7, a3
    or a7, a7, a5
    s32i a7, a9, 4
    addi a9, a9, 8
.Llens_down:

    // Black, the pixels between two of that row, and black.
    l32i a6, a2, L_LINE
    l32i a5, a2, L_OUT
    l32i a3, a2, L_BEFORE
    l32i a4, a2, L_SHARE
    l32i a15, a2, L_NEAR
    l32i a2, a2, L_WIDTH
    addx4 a3, a15, a3
    addx4 a4, a15, a4
    sub a2, a2, a15
    sub a2, a2, a15
    movi a7, 0
    loopnez a15, .Llens_before
    s16i a7, a5, 0
    addi a5, a5, 2
.Llens_before:
    srli a14, a2, 1
    loopnez a14, .Llens_across
    l32i a7, a3, 0
    l32i a8, a3, 4
    l32i a9, a4, 0
    l32i a10, a4, 4
    addx4 a7, a7, a6
    addx4 a8, a8, a6
    l32i a11, a7, 0
    l32i a7, a7, 4
    l32i a13, a8, 0
    l32i a8, a8, 4
    sub a7, a7, a11
    mull a7, a7, a9
    sub a8, a8, a13
    mull a8, a8, a10
    slli a11, a11, 5
    slli a13, a13, 5
    add a11, a11, a7
    add a13, a13, a8
    srli a11, a11, 5
    srli a13, a13, 5
    and a11, a11, a12
    and a13, a13, a12
    srli a7, a11, 16
    srli a8, a13, 16
    or a11, a11, a7
    or a13, a13, a8
    s16i a11, a5, 0
    s16i a13, a5, 2
    addi a3, a3, 8
    addi a4, a4, 8
    addi a5, a5, 4
.Llens_across:
    extui a2, a2, 0, 1
    beqz a2, .Llens_even
    l32i a7, a3, 0
    l32i a9, a4, 0
    addx4 a7, a7, a6
    l32i a11, a7, 0
    l32i a7, a7, 4
    sub a7, a7, a11
    mull a7, a7, a9
    slli a11, a11, 5
    add a11, a11, a7
    srli a11, a11, 5
    and a11, a11, a12
    srli a7, a11, 16
    or a11, a11, a7
    s16i a11, a5, 0
    addi a5, a5, 2
.Llens_even:
    movi a7, 0
    loopnez a15, .Llens_behind
    s16i a7, a5, 0
    addi a5, a5, 2
.Llens_behind:
    retw
    .size ocean_lens, . - ocean_lens

#endif
