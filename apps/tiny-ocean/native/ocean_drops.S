// The loose water of the Ocean, by hand: spray in the air and air in the water.
// The routines do what those of the same name in water.ts do.
#include "ocean_chip.h"
#ifdef OCEAN_ASSEMBLY

#include "ocean_water.h"

    .section .text.ocean, "ax", @progbits

#define G_DEPTH 16640
// Where a picture has its drops, after thirteen bytes for each cell, and its
// bubbles after those, and how many at the most.
#define DROPS 256
#define PEARLS 2560
#define MOST_DROPS 637
#define MOST_PEARLS 64

// Each particle in the air is a parcel of water, so it is drawn as three drops
// that fly together: y << 18 | x << 4 | size, in 1/16 pixel.
//   ocean_spray(call)
    .balign 4
    .global ocean_spray
    .type ocean_spray, @function
ocean_spray:
    entry a1, 64
    l32i a3, a2, O_FRAME
    l32i a4, a2, O_CELLS
    addx4 a5, a4, a4
    addx8 a4, a4, a5
    add a3, a3, a4
    addmi a3, a3, DROPS
    s32i a3, a1, 16
    l32i a4, a2, O_FLYING
    l32i a5, a2, O_FLIGHTS
    movi a15, 0
    beqz a5, .Lspray_done
.Lspray_flight:
    // a15 of them are drawn.
    movi a8, MOST_DROPS
    bge a15, a8, .Lspray_done
    l32i a6, a4, 0
    addi a4, a4, 4
    l32i a7, a2, O_X
    l32i a8, a2, O_Y
    addx2 a7, a6, a7
    addx2 a8, a6, a8
    l16si a7, a7, 0
    l16si a8, a8, 0
    l32i a9, a2, O_CENTER_X
    add a7, a7, a9
    l32i a9, a2, O_CENTER_Y
    add a8, a8, a9
    movi a9, 40503
    mull a9, a6, a9
    s32i a5, a1, 20
    s32i a9, a1, 24
    movi a10, 0
    movi a11, 0
// A drop a10 and a11 from the particle, which is number a6 and at a7, a8.
#define DROP(done) \
    movi a5, 341; \
    mull a12, a10, a5; \
    mull a13, a11, a5; \
    srai a12, a12, 6; \
    srai a13, a13, 6; \
    add a12, a12, a7; \
    add a13, a13, a8; \
    srai a12, a12, 9; \
    srai a13, a13, 9; \
    l32i a5, a2, O_ACROSS; \
    mull a13, a13, a5; \
    add a12, a12, a13; \
    l32i a13, a2, O_GRID; \
    extui a12, a12, 0, 13; \
    addx2 a12, a12, a13; \
    l16si a12, a12, 0; \
    movi a13, 93; \
    bge a12, a13, done; \
    addmi a12, a7, -512; \
    addmi a13, a8, -512; \
    addi a12, a12, -85; \
    addi a13, a13, -85; \
    addx2 a12, a12, a12; \
    addx2 a13, a13, a13; \
    srai a12, a12, 4; \
    srai a13, a13, 4; \
    add a12, a12, a10; \
    add a13, a13, a11; \
    bltz a12, done; \
    bltz a13, done; \
    movi a5, 20165; \
    mull a14, a6, a5; \
    slli a12, a12, 4; \
    slli a13, a13, 18; \
    srli a14, a14, 18; \
    or a12, a12, a13; \
    addx2 a13, a14, a14; \
    slli a13, a13, 2; \
    add a13, a13, a14; \
    sub a13, a6, a13; \
    or a12, a12, a13; \
    s32i a12, a3, 0; \
    addi a3, a3, 4; \
    addi a15, a15, 1; \
done:
    DROP(.Lspray_second)
    l32i a9, a1, 24
    extui a10, a9, 6, 7
    extui a11, a9, 7, 7
    addi a10, a10, -64
    addi a11, a11, -64
    addi a6, a6, 5
    DROP(.Lspray_third)
    l32i a9, a1, 24
    extui a10, a9, 12, 7
    addi a10, a10, -64
    mov a11, a10
    addi a6, a6, 5
    DROP(.Lspray_next)
    l32i a5, a1, 20
    addi a5, a5, -1
    bnez a5, .Lspray_flight
.Lspray_done:
    s32i a15, a2, O_DROPS
    retw
    .size ocean_spray, . - ocean_spray

// Small pockets of air that a breaking crest drags down, rising again.
//   ocean_bubbles(call)
    .balign 4
    .global ocean_bubbles
    .type ocean_bubbles, @function
ocean_bubbles:
    entry a1, 64
    // Looks at eight particles in a row, some way apart, others each step.
    l32i a3, a2, O_SIFT
    movi a4, 488
    addmi a3, a3, 256
    addi a3, a3, 40
    blt a3, a4, .Lbubbles_sift
    sub a3, a3, a4
.Lbubbles_sift:
    s32i a3, a2, O_SIFT
    l32i a4, a2, O_BETWEEN
    blt a3, a4, .Lbubbles_from
.Lbubbles_less:
    sub a3, a3, a4
    bge a3, a4, .Lbubbles_less
.Lbubbles_from:
    l32i a5, a2, O_COUNT
    l32i a15, a2, O_PEARLS
    bge a3, a5, .Lbubbles_found
.Lbubbles_run:
    l32i a6, a2, O_FOAM
    l32i a7, a2, O_V
    addx2 a6, a3, a6
    addx2 a7, a3, a7
    addi a8, a3, 8
    min a8, a8, a5
    sub a8, a8, a3
    s32i a3, a1, 16
.Lbubbles_look:
    l16si a9, a6, 0
    l16si a10, a7, 0
    movi a11, 430
    bge a11, a9, .Lbubbles_not
    movi a11, 92
    bge a11, a10, .Lbubbles_not
    movi a11, MOST_PEARLS
    bge a15, a11, .Lbubbles_found
    // Where it is, and how deep the water is there.
    l32i a9, a2, O_X
    l32i a10, a2, O_Y
    addx2 a9, a3, a9
    addx2 a10, a3, a10
    l16si a9, a9, 0
    l16si a10, a10, 0
    l32i a11, a2, O_CENTER_X
    l32i a12, a2, O_CENTER_Y
    add a9, a9, a11
    add a10, a10, a12
    l32i a13, a2, O_ACROSS
    srai a11, a9, 9
    srai a12, a10, 9
    mull a12, a12, a13
    add a11, a11, a12
    l32i a12, a2, O_GRID
    addx2 a11, a11, a12
    movi a12, G_DEPTH
    add a11, a11, a12
    l16si a11, a11, 0
    addi a11, a11, -11
    movi a12, 51
    bgeu a11, a12, .Lbubbles_not
    float.s f0, a9, 9
    float.s f1, a10, 9
    l32i a11, a2, O_PEARL_X
    l32i a12, a2, O_PEARL_Y
    addx4 a11, a15, a11
    addx4 a12, a15, a12
    ssi f0, a11, 0
    ssi f1, a12, 0
    // Its size goes by its number, of 15 different ones.
    movi a12, 17477
    mull a12, a3, a12
    srli a12, a12, 18
    slli a11, a12, 4
    sub a11, a12, a11
    add a11, a11, a3
    float.s f0, a11, 0
    movi a12, 0x3d6d9168
    wfr f1, a12
    movi a12, 0x3f0ccccd
    wfr f2, a12
    mul.s f0, f0, f1
    add.s f0, f0, f2
    l32i a11, a2, O_PEARL_R
    l32i a12, a2, O_PEARL_AGE
    addx4 a11, a15, a11
    addx4 a12, a15, a12
    ssi f0, a11, 0
    movi a11, 0
    s32i a11, a12, 0
    addi a15, a15, 1
.Lbubbles_not:
    addi a3, a3, 1
    addi a6, a6, 2
    addi a7, a7, 2
    addi a8, a8, -1
    bnez a8, .Lbubbles_look
    l32i a3, a1, 16
    add a3, a3, a4
    blt a3, a5, .Lbubbles_run
.Lbubbles_found:

    // Carries them along, the last ones first. One that is gone makes way for
    // the last of them, which has moved already.
    beqz a15, .Lbubbles_done
    movi a3, 0x394ccccd
    wfr f8, a3
    movi a3, 0x3de147ae
    wfr f9, a3
    l32i a3, a2, O_CENTER_X
    float.s f10, a3, 9
    lsi f11, a2, O_PEARL_REACH
    lsi f14, a2, O_PEARL_BOX_X
    lsi f15, a2, O_PEARL_BOX_Y
    movi a3, 60
    float.s f12, a3, 0
    lsi f13, a2, O_PACE
    l32i a4, a2, O_PEARL_X
    l32i a5, a2, O_PEARL_Y
    l32i a6, a2, O_PEARL_R
    l32i a7, a2, O_PEARL_AGE
    l32i a8, a2, O_GRID
    // The drift across lies four bytes a cell after the depths, and the one
    // down two more.
    l32i a9, a2, O_CELLS
    movi a10, G_DEPTH
    add a10, a8, a10
    slli a11, a9, 1
    s32i a11, a1, 20
    addx4 a9, a9, a10
    l32i a8, a2, O_ACROSS
    addi a3, a15, -1
.Lbubbles_move:
    addx4 a11, a3, a4
    addx4 a12, a3, a5
    lsi f0, a11, 0
    lsi f1, a12, 0
    addx4 a13, a3, a6
    lsi f2, a13, 0
    trunc.s a13, f0, 0
    trunc.s a14, f1, 0
    mull a14, a14, a8
    add a13, a13, a14
    addx2 a13, a13, a9
    l16si a14, a13, 0
    float.s f3, a14, 0
    l32i a14, a1, 20
    add a13, a13, a14
    l16si a13, a13, 0
    float.s f4, a13, 0
    mul.s f3, f3, f8
    mul.s f4, f4, f8
    mul.s f2, f2, f9
    mul.s f3, f3, f13
    sub.s f4, f4, f2
    add.s f0, f0, f3
    mul.s f4, f4, f13
    addx4 a13, a3, a7
    lsi f5, a13, 0
    add.s f1, f1, f4
    add.s f5, f5, f13
    ssi f0, a11, 0
    sub.s f6, f0, f10
    ssi f1, a12, 0
    ssi f5, a13, 0
    l32i a13, a2, O_CENTER_Y
    float.s f3, a13, 9
    sub.s f7, f1, f3
    olt.s b0, f12, f5
    bt b0, .Lbubbles_gone
    // How far past the box that the corners of the glass are drawn around.
    movi a13, 0
    wfr f5, a13
    abs.s f6, f6
    abs.s f7, f7
    sub.s f6, f6, f14
    sub.s f7, f7, f15
    olt.s b0, f6, f5
    movt.s f6, f5, b0
    olt.s b0, f7, f5
    movt.s f7, f5, b0
    mul.s f6, f6, f6
    mul.s f7, f7, f7
    add.s f6, f6, f7
    olt.s b0, f11, f6
    bt b0, .Lbubbles_gone
    trunc.s a13, f0, 0
    trunc.s a14, f1, 0
    mull a14, a14, a8
    add a13, a13, a14
    addx2 a13, a13, a10
    l16si a13, a13, 0
    bgei a13, 7, .Lbubbles_stays
.Lbubbles_gone:
    addi a15, a15, -1
    addx4 a13, a15, a4
    addx4 a14, a15, a5
    l32i a13, a13, 0
    l32i a14, a14, 0
    s32i a13, a11, 0
    s32i a14, a12, 0
    addx4 a11, a15, a6
    addx4 a12, a15, a7
    l32i a11, a11, 0
    l32i a12, a12, 0
    addx4 a13, a3, a6
    addx4 a14, a3, a7
    s32i a11, a13, 0
    s32i a12, a14, 0
.Lbubbles_stays:
    addi a3, a3, -1
    bgez a3, .Lbubbles_move

    // Into the picture: they fade in over 7 steps and out over 15.
    beqz a15, .Lbubbles_done
    movi a3, 0x3f95566d
    wfr f8, a3
    movi a3, 96
    float.s f9, a3, 0
    l32i a8, a2, O_FRAME
    l32i a9, a2, O_CELLS
    addx4 a11, a9, a9
    addx8 a9, a9, a11
    add a8, a8, a9
    addmi a8, a8, DROPS + PEARLS
    movi a9, 9363
    movi a10, 4370
    movi a6, 8191
    loop a15, .Lbubbles_shown
    lsi f0, a4, 0
    lsi f1, a5, 0
    lsi f2, a7, 0
    sub.s f0, f0, f8
    sub.s f1, f1, f8
    trunc.s a11, f2, 0
    mul.s f0, f0, f9
    mul.s f1, f1, f9
    movi a12, 60
    sub a12, a12, a11
    slli a13, a11, 4
    add a11, a11, a13
    slli a13, a12, 4
    add a12, a12, a13
    mull a11, a11, a9
    mull a12, a12, a10
    trunc.s a13, f0, 0
    trunc.s a14, f1, 0
    srai a11, a11, 16
    srai a12, a12, 16
    min a11, a11, a12
    movi a12, 17
    min a11, a11, a12
    movi a12, 0
    max a11, a11, a12
    max a13, a13, a12
    max a14, a14, a12
    min a13, a13, a6
    min a14, a14, a6
    slli a13, a13, 5
    slli a14, a14, 18
    or a11, a11, a13
    or a11, a11, a14
    s32i a11, a8, 0
    addi a4, a4, 4
    addi a5, a5, 4
    addi a7, a7, 4
    addi a8, a8, 4
.Lbubbles_shown:
.Lbubbles_done:
    s32i a15, a2, O_PEARLS
    retw
    .size ocean_bubbles, . - ocean_bubbles

#endif
