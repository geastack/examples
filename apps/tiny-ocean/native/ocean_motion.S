// What pushes the water of the Ocean and what the boat does on it, by hand. The
// routines do what `force`, `turnOver` and `sail` in water.ts do, and what is
// around them.
//
// Fractions are kept in the bits of a word when they go from one routine to
// another. All of them leave f8 to f15 alone, but for `ocean_wander`.
#include "ocean_chip.h"
#ifdef OCEAN_ASSEMBLY

#include "ocean_motion.h"
#include "ocean_water.h"

    .section .text.ocean, "ax", @progbits

#define G_DEPTH 16640

// `f` is the fraction with these bits.
#define REAL(f, spare, bits) \
    movi spare, bits; \
    wfr f, spare

// One more term of a polynomial of `x`: next = sum * x + the fraction with these
// bits.
#define TERM(next, sum, x, spare, bits) \
    REAL(next, spare, bits); \
    madd.s next, sum, x

#define AT_LEAST(x, low) \
    olt.s b0, x, low; \
    movt.s x, low, b0

#define AT_MOST(x, high) \
    olt.s b0, high, x; \
    movt.s x, high, b0

// to = 1 / of, from a guess that is good to an eighth. Each round squares what
// is left.
#define INVERT_ROUND(to, of, spare) \
    const.s spare, 2; \
    msub.s spare, of, to; \
    mul.s to, to, spare

#define INVERT(to, of, spare, a, b) \
    rfr a, of; \
    movi b, 0x7ef311c7; \
    sub a, b, a; \
    wfr to, a; \
    INVERT_ROUND(to, of, spare); \
    INVERT_ROUND(to, of, spare); \
    INVERT_ROUND(to, of, spare)

// e to the power of x, for x from -20 to 0.
//   ocean_exp(x)
    .balign 4
    .type ocean_exp, @function
ocean_exp:
    entry a1, 32
    // x = whole * ln 2 + the rest
    wfr f0, a2
    REAL(f1, a4, 0x3fb8aa3b)
    mul.s f1, f0, f1
    const.s f2, 3
    sub.s f1, f1, f2
    trunc.s a3, f1, 0
    float.s f1, a3, 0
    REAL(f2, a4, 0x3f317200)
    msub.s f0, f1, f2
    REAL(f2, a4, 0x35bfbe8e)
    msub.s f0, f1, f2
    REAL(f1, a4, 0x3ab6baa0)
    TERM(f2, f1, f0, a4, 0x3c0937da)
    TERM(f1, f2, f0, a4, 0x3d2aaa56)
    TERM(f2, f1, f0, a4, 0x3e2aaa02)
    TERM(f1, f2, f0, a4, 0x3f000000)
    TERM(f2, f1, f0, a4, 0x3f800000)
    TERM(f1, f2, f0, a4, 0x3f800000)
    rfr a2, f1
    slli a3, a3, 23
    add a2, a2, a3
    retw
    .size ocean_exp, . - ocean_exp

// The cosine of x, for x from 0 to a full turn.
//   ocean_cos(x)
    .balign 4
    .type ocean_cos, @function
ocean_cos:
    entry a1, 32
    wfr f0, a2
    REAL(f1, a4, 0x40490fdb)
    REAL(f2, a4, 0x3fc90fdb)
    sub.s f0, f0, f1
    abs.s f0, f0
    movi a3, 1
    ole.s b0, f0, f2
    bt b0, .Lcos_quarter
    sub.s f0, f1, f0
    movi a3, 0
.Lcos_quarter:
    mul.s f0, f0, f0
    REAL(f1, a4, 0xb48bdbc0)
    TERM(f2, f1, f0, a4, 0x37cfb3ee)
    TERM(f1, f2, f0, a4, 0xbab6099b)
    TERM(f2, f1, f0, a4, 0x3d2aaaa2)
    TERM(f1, f2, f0, a4, 0xbf000000)
    TERM(f2, f1, f0, a4, 0x3f800000)
    rfr a2, f2
    slli a3, a3, 31
    xor a2, a2, a3
    retw
    .size ocean_cos, . - ocean_cos

// Noise that never repeats, from five octaves. `places` are where the wanderer
// has its arrays, and `seed` where the last random number is.
//   ocean_wander(places, rate, seed)
    .balign 4
    .type ocean_wander, @function
ocean_wander:
    entry a1, 32
    l32i a5, a2, 0
    l32i a6, a2, 4
    l32i a7, a2, 8
    // f0 is the speed of an octave, f1 the sum and f2 how much an octave weighs.
    wfr f0, a3
    REAL(f1, a8, 0x3c000000)
    mul.s f0, f0, f1
    const.s f1, 0
    const.s f2, 1
    const.s f3, 1
    REAL(f4, a8, 0x3f2147ae)
    const.s f5, 2
    REAL(f6, a8, 0x40400000)
    const.s f7, 3
    REAL(f8, a8, 0x33800000)
    l32i a8, a4, 0
    movi a9, 1664525
    movi a10, 1013904223
    movi a11, 5
.Lwander_octave:
    lsi f9, a7, 0
    add.s f9, f9, f0
.Lwander_past:
    ole.s b0, f3, f9
    bf b0, .Lwander_here
    sub.s f9, f9, f3
    l32i a12, a6, 0
    s32i a12, a5, 0
    mull a8, a8, a9
    add a8, a8, a10
    srli a12, a8, 8
    float.s f10, a12, 0
    mul.s f10, f10, f8
    sub.s f10, f10, f7
    ssi f10, a6, 0
    j .Lwander_past
.Lwander_here:
    ssi f9, a7, 0
    lsi f10, a5, 0
    lsi f11, a6, 0
    sub.s f11, f11, f10
    mov.s f12, f6
    msub.s f12, f5, f9
    mul.s f11, f11, f9
    mul.s f11, f11, f9
    madd.s f10, f11, f12
    madd.s f1, f2, f10
    mul.s f2, f2, f4
    add.s f0, f0, f0
    addi a5, a5, 4
    addi a6, a6, 4
    addi a7, a7, 4
    addi a11, a11, -1
    bnez a11, .Lwander_octave
    s32i a8, a4, 0
    rfr a2, f1
    retw
    .size ocean_wander, . - ocean_wander

// Moves the input on, then works out what pushes the water in this step and the
// numbers its passes go by.
//   ocean_sway(motion, call)
    .balign 4
    .global ocean_sway
    .type ocean_sway, @function
ocean_sway:
    entry a1, 48
#define WANDER(places, bits, slot) \
    lsi f0, a2, M_PACE; \
    REAL(f1, a8, bits); \
    mul.s f0, f0, f1; \
    addi a10, a2, places; \
    rfr a11, f0; \
    addi a12, a2, M_SEED; \
    call8 ocean_wander; \
    s32i a10, a1, slot
    WANDER(M_SWAY, 0x3fcccccd, 0)
    WANDER(M_PUSH, 0x3fd5c28f, 4)
    WANDER(M_PULL, 0x40033333, 8)
    lsi f8, a2, M_PACE
    const.s f9, 1

// to = 1 - e to the power of pace * the fraction with these bits
#define SHARE(to, bits) \
    REAL(f0, a8, bits); \
    mul.s f0, f8, f0; \
    rfr a10, f0; \
    call8 ocean_exp; \
    wfr f0, a10; \
    sub.s to, f9, f0
    SHARE(f10, 0xbdaac3f9)
    // What the hand does is followed with some ease.
    lsi f11, a2, M_TILT
    lsi f0, a2, M_TO_TILT
    sub.s f0, f0, f11
    madd.s f11, f0, f10
    ssi f11, a2, M_TILT
    lsi f12, a2, M_LIFT
    lsi f0, a2, M_TO_LIFT
    sub.s f0, f0, f12
    madd.s f12, f0, f10
    ssi f12, a2, M_LIFT

// Moves an angle on and takes its cosine.
#define SWING(to, angle, bits) \
    lsi f0, a2, angle; \
    REAL(f1, a8, bits); \
    madd.s f0, f8, f1; \
    REAL(f1, a8, 0x40c90fdb); \
    olt.s b0, f1, f0; \
    sub.s f1, f0, f1; \
    movt.s f0, f1, b0; \
    ssi f0, a2, angle; \
    rfr a10, f0; \
    call8 ocean_cos; \
    wfr to, a10
    SWING(f13, M_SWING, 0x3d3851ec)
    SWING(f14, M_SWELL, 0x3d20d994)

    // What a tick of it is worth.
    REAL(f10, a8, 0x4525b05b)
    REAL(f0, a8, 0x3d449ba6)
    mul.s f11, f11, f0
    mul.s f11, f11, f8
    lsi f1, a1, 0
    REAL(f0, a8, 0x3bf0d845)
    madd.s f11, f1, f0
    REAL(f0, a8, 0x3b449ba6)
    madd.s f11, f13, f0
    REAL(f0, a8, 0x3b09a027)
    madd.s f11, f14, f0
    mul.s f11, f11, f10
    mul.s f10, f10, f8
    trunc.s a8, f11, 0
    s32i a8, a3, O_FORCE_U
    REAL(f0, a8, 0x3db020c5)
    mul.s f0, f0, f10
    mul.s f0, f0, f12
    trunc.s a8, f0, 0
    s32i a8, a3, O_FORCE_V

    // The wind blows from both sides to the middle.
    REAL(f0, a8, 0x3dae147b)
    mul.s f0, f0, f10
    lsi f1, a1, 4
    REAL(f2, a8, 0x3f266666)
    add.s f1, f1, f2
    mul.s f1, f1, f0
    trunc.s a8, f1, 0
    lsi f1, a1, 8
    REAL(f2, a9, 0x3f0f5c29)
    add.s f1, f1, f2
    mul.s f1, f1, f0
    trunc.s a9, f1, 0
    neg a9, a9
    // As many cells as start before the middle have the first.
    l32i a10, a3, O_WIND
    l32i a11, a3, O_CENTER_X
    l32i a12, a3, O_ACROSS
    addmi a11, a11, 512
    addi a11, a11, -1
    srli a11, a11, 9
    min a11, a11, a12
    sub a12, a12, a11
    loopnez a11, .Lsway_wind
    s16i a8, a10, 0
    addi a10, a10, 2
.Lsway_wind:
    loopnez a12, .Lsway_lee
    s16i a9, a10, 0
    addi a10, a10, 2
.Lsway_lee:

    // How much of a particle's own velocity survives, of 512.
    SHARE(f10, 0xbd3406e8)
    sub.s f10, f9, f10
    REAL(f0, a8, 0x44000000)
    const.s f1, 3
    madd.s f1, f10, f0
    trunc.s a8, f1, 0
    s32i a8, a3, O_KEEP
    // What crowded cells lose.
    SHARE(f10, 0xc007b266)
    INVERT(f1, f8, f0, a8, a9)
    REAL(f0, a8, 0x427e8b44)
    mul.s f0, f0, f10
    mul.s f0, f0, f1
    trunc.s a8, f0, 0
    s32i a8, a3, O_CROWD
    movi a8, 248
    s32i a8, a3, O_FULL
    // Longer steps push harder, which takes more sweeps to balance.
    REAL(f0, a8, 0x40900000)
    madd.s f0, f8, f8
    trunc.s a8, f0, 0
    movi a9, 13
    min a8, a8, a9
    s32i a8, a3, O_SWEEPS
    // What the surface moves by, of 256.
    SHARE(f10, 0xbe02e6c2)
    trunc.s a8, f10, 8
    s32i a8, a3, O_CALM
    trunc.s a8, f8, 8
    s32i a8, a3, O_TICKS
    // Longer steps carry less foam down, so what there is has to last.
    REAL(f0, a8, 0x3fa66666)
    REAL(f1, a8, 0x3e99999a)
    msub.s f0, f1, f8
    mul.s f0, f0, f8
    trunc.s a8, f0, 8
    s32i a8, a3, O_FADING
    retw
    .size ocean_sway, . - ocean_sway

// Lets one of the two patterns start afresh when its time has come, and works
// out the numbers the passes of the light go by.
//   ocean_turn_over(motion, call)
    .balign 4
    .global ocean_turn_over
    .type ocean_turn_over, @function
ocean_turn_over:
    entry a1, 32
    lsi f8, a2, M_PACE
    lsi f0, a2, M_CYCLE
    add.s f1, f0, f8
    l32i a4, a3, O_TRACKS
    addi a5, a2, M_OFFSET_0
    REAL(f2, a8, 0x42300000)
    ole.s b0, f2, f1
    sub.s f2, f1, f2
    movt.s f1, f2, b0
    ssi f1, a2, M_CYCLE
    bt b0, .Lturn_afresh
    REAL(f2, a8, 0x41b00000)
    ole.s b0, f2, f0
    bt b0, .Lturn_on
    ole.s b0, f2, f1
    bf b0, .Lturn_on
    l32i a8, a3, O_CELLS
    addx2 a4, a8, a4
    addi a5, a2, M_OFFSET_1
.Lturn_afresh:
    // Two records of a byte for each cell.
    movi a8, 0x80808080
    l32i a9, a3, O_CELLS
    srli a9, a9, 1
    loop a9, .Lturn_blank
    s32i a8, a4, 0
    addi a4, a4, 4
.Lturn_blank:
    l32i a8, a2, M_SEED
    movi a9, 1664525
    movi a10, 1013904223
    mull a8, a8, a9
    add a8, a8, a10
    s32i a8, a2, M_SEED
    s32i a8, a5, 0
.Lturn_on:
    trunc.s a8, f8, 8
    s32i a8, a3, O_TICKS
    const.s f0, 1
    sub.s f0, f8, f0
    mul.s f0, f0, f8
    trunc.s a8, f0, 7
    s32i a8, a3, O_AGAIN
    REAL(f0, a8, 0x41a80000)
    mul.s f0, f0, f8
    trunc.s a8, f0, 0
    neg a8, a8
    s32i a8, a3, O_PULL
    REAL(f0, a8, 0x41000000)
    REAL(f1, a8, 0x41800000)
    madd.s f0, f1, f8
    trunc.s a8, f0, 0
    s32i a8, a3, O_REACH
    trunc.s a8, f8, 3
    s32i a8, a3, O_EASE
    REAL(f0, a8, 0xbeb69e18)
    mul.s f0, f0, f8
    rfr a10, f0
    call8 ocean_exp
    wfr f0, a10
    trunc.s a8, f0, 8
    s32i a8, a3, O_FADE
    INVERT(f1, f8, f0, a8, a9)
    REAL(f0, a8, 0x43f40000)
    mul.s f0, f0, f1
    trunc.s a8, f0, 0
    s32i a8, a3, O_BETWEEN
    // What goes on top before the patterns are rounded off: the last four bits
    // of the tick from back to front, so that it is spread over 16 of them.
    l32i a4, a3, O_TICK
    movi a8, 0
    movi a9, 4
    loop a9, .Lturn_odds
    extui a10, a4, 0, 1
    slli a8, a8, 1
    or a8, a8, a10
    srli a4, a4, 1
.Lturn_odds:
    slli a8, a8, 8
    addmi a8, a8, 256
    addi a8, a8, -128
    s32i a8, a3, O_ODDS
    retw
    .size ocean_turn_over, . - ocean_turn_over

// How high the water stands at x, in pixels.
//   ocean_level(call, x)
    .balign 4
    .type ocean_level, @function
ocean_level:
    entry a1, 32
    // f0 of the column a4 + 1 and f1 of the one before it.
    wfr f0, a3
    REAL(f1, a8, 0x3e048d16)
    mul.s f0, f0, f1
    REAL(f1, a8, 0x3f2aacda)
    add.s f0, f0, f1
    trunc.s a4, f0, 0
    float.s f1, a4, 0
    sub.s f0, f0, f1
    const.s f1, 1
    sub.s f1, f1, f0
    REAL(f2, a8, 0x42740000)
    // From where the surface was, down to where there is water, and up again to
    // where there is none.
    l32i a5, a2, O_BOTTOM
    l32i a6, a2, O_SURFACE
    addx4 a5, a4, a5
    addx4 a6, a4, a6
    l32i a5, a5, 0
    l32i a6, a6, 0
    addi a5, a5, -1
    srai a6, a6, 9
    addi a6, a6, 3
    min a6, a6, a5
    l32i a7, a2, O_GRID
    l32i a8, a2, O_CELLS
    l32i a10, a2, O_ACROSS
    addx2 a7, a8, a7
    movi a8, G_DEPTH
    add a7, a7, a8
    mull a8, a6, a10
    slli a10, a10, 1
    add a8, a8, a4
    addx2 a7, a8, a7

// How dense it is here.
#define HERE(to) \
    l16si a8, a7, 0; \
    l16si a9, a7, 2; \
    float.s to, a8, 0; \
    float.s f5, a9, 0; \
    mul.s to, to, f1; \
    madd.s to, f5, f0
    HERE(f3)
.Llevel_down:
    bge a6, a5, .Llevel_bed
    olt.s b0, f3, f2
    bf b0, .Llevel_bed
    addi a6, a6, 1
    add a7, a7, a10
    HERE(f3)
    j .Llevel_down
.Llevel_bed:
    mov.s f4, f3
    movi a5, 3
.Llevel_up:
    blt a6, a5, .Llevel_found
    olt.s b0, f2, f3
    bf b0, .Llevel_found
    addi a6, a6, -1
    sub a7, a7, a10
    mov.s f4, f3
    HERE(f3)
    j .Llevel_up
.Llevel_found:
    // Between the two rows of cells.
    sub.s f4, f4, f3
    REAL(f5, a8, 0x3e99999a)
    AT_LEAST(f4, f5)
    sub.s f3, f2, f3
    INVERT(f5, f4, f6, a8, a9)
    mul.s f3, f3, f5
    const.s f5, 0
    AT_LEAST(f3, f5)
    const.s f5, 1
    AT_MOST(f3, f5)
    float.s f4, a6, 0
    REAL(f5, a8, 0x3f2aacda)
    sub.s f4, f4, f5
    add.s f4, f4, f3
    REAL(f5, a8, 0x40f735d6)
    REAL(f6, a8, 0x40a00000)
    madd.s f6, f4, f5
    rfr a2, f6
    retw
    .size ocean_level, . - ocean_level

// Moves the boat on, and writes the head of the picture.
//   ocean_sail(motion, call)
    .balign 4
    .global ocean_sail
    .type ocean_sail, @function
ocean_sail:
    entry a1, 48
// The level so far beside the boat.
#define BESIDE(to, bits) \
    lsi f0, a2, M_BOAT_X; \
    REAL(f1, a8, bits); \
    add.s f0, f0, f1; \
    mov a10, a3; \
    rfr a11, f0; \
    call8 ocean_level; \
    wfr to, a10
    BESIDE(f8, 0xc1b80000)
    BESIDE(f9, 0x41b80000)
    BESIDE(f10, 0)
    BESIDE(f11, 0x42080000)
    BESIDE(f12, 0xc2080000)
    sub.s f11, f11, f12
    // A crest lifts it less than it is high.
    add.s f12, f8, f9
    const.s f0, 3
    mul.s f1, f12, f0
    sub.s f1, f1, f10
    REAL(f2, a8, 0x3ea8f5c3)
    mul.s f1, f1, f2
    const.s f2, 0
    AT_LEAST(f1, f2)
    REAL(f2, a8, 0x40c00000)
    AT_MOST(f1, f2)
    add.s f12, f12, f10
    add.s f12, f12, f10
    mul.s f12, f12, f0
    mul.s f12, f12, f0
    REAL(f2, a8, 0x40600000)
    sub.s f12, f12, f2
    sub.s f13, f12, f1
    // The current that carries it along.
    REAL(f3, a8, 0x3e048d16)
    REAL(f0, a8, 0x3fa66666)
    madd.s f0, f13, f3
    trunc.s a4, f0, 0
    movi a5, 0
    max a4, a4, a5
    l32i a5, a3, O_DOWN
    addi a5, a5, -2
    min a4, a4, a5
    lsi f1, a2, M_BOAT_X
    REAL(f0, a8, 0x3f2aacda)
    madd.s f0, f1, f3
    trunc.s a5, f0, 0
    l32i a6, a3, O_ACROSS
    mull a4, a4, a6
    add a4, a4, a5
    l32i a5, a3, O_GRID
    l32i a6, a3, O_CELLS
    addx4 a5, a6, a5
    movi a6, G_DEPTH
    add a5, a5, a6
    addx2 a4, a4, a5
    l16si a4, a4, 0
    float.s f14, a4, 0
    REAL(f0, a8, 0x39c5c4ab)
    mul.s f14, f14, f0
    REAL(f0, a8, 0x4009999a)
    mul.s f14, f14, f0
    // How it leans: 0.84 of the slope, up to 0.4. Steeper than 0.52 is past that.
    sub.s f0, f9, f8
    REAL(f1, a8, 0x3c678357)
    mul.s f0, f0, f1
    REAL(f1, a8, 0x3ba8a8a9)
    madd.s f0, f11, f1
    REAL(f1, a8, 0x3f051eb8)
    AT_MOST(f0, f1)
    neg.s f1, f1
    AT_LEAST(f0, f1)
    mul.s f1, f0, f0
    REAL(f2, a8, 0xbd446c3e)
    TERM(f3, f2, f1, a8, 0x3dcbdedc)
    TERM(f2, f3, f1, a8, 0xbe10b3e5)
    TERM(f3, f2, f1, a8, 0x3e4cb385)
    TERM(f2, f3, f1, a8, 0xbeaaaa60)
    TERM(f3, f2, f1, a8, 0x3f800000)
    mul.s f15, f3, f0
    REAL(f1, a8, 0x3f570a3d)
    mul.s f15, f15, f1
    REAL(f1, a8, 0x3ecccccd)
    AT_MOST(f15, f1)
    neg.s f1, f1
    AT_LEAST(f15, f1)

    // The springs are too stiff for more than a tick at a time.
    lsi f8, a2, M_PACE
    mov.s f9, f8
    movi a4, 1
    const.s f0, 1
    olt.s b0, f0, f8
    bf b0, .Lsail_parted
    movi a4, 2
    const.s f0, 3
    mul.s f9, f8, f0
    const.s f0, 2
    olt.s b0, f0, f8
    bf b0, .Lsail_parted
    movi a4, 3
    REAL(f0, a8, 0x3eaaaaab)
    mul.s f9, f8, f0
.Lsail_parted:
    REAL(f0, a8, 0xbf2c6050)
    mul.s f0, f0, f9
    rfr a10, f0
    call8 ocean_exp
    wfr f10, a10
    REAL(f0, a8, 0xbf0712f0)
    mul.s f0, f0, f9
    rfr a10, f0
    call8 ocean_exp
    wfr f11, a10
    REAL(f8, a8, 0x3d75c28f)
    REAL(f12, a8, 0x3ad1b717)
    mul.s f8, f8, f9
    mul.s f12, f12, f9
    lsi f0, a2, M_BOAT_VX
    lsi f1, a2, M_BOAT_X
    lsi f2, a2, M_BOAT_VY
    lsi f3, a2, M_BOAT_Y
    lsi f4, a2, M_SPIN
    lsi f5, a2, M_ROLL
.Lsail_part:
    // Along with the current, and back to its place.
    sub.s f6, f14, f0
    madd.s f0, f6, f8
    lsi f7, a2, M_HOME
    sub.s f7, f7, f1
    madd.s f0, f7, f12
    madd.s f1, f9, f0
    lsi f6, a2, M_PORT
    AT_LEAST(f1, f6)
    lsi f6, a2, M_STARBOARD
    AT_MOST(f1, f6)
    // Up and down.
    mul.s f2, f2, f10
    sub.s f6, f13, f3
    REAL(f7, a8, 0x3e91eb85)
    mul.s f7, f7, f9
    madd.s f2, f6, f7
    madd.s f3, f9, f2
    // And how it rolls.
    mul.s f4, f4, f11
    sub.s f6, f15, f5
    REAL(f7, a8, 0x3dc28f5c)
    mul.s f7, f7, f9
    madd.s f4, f6, f7
    madd.s f5, f9, f4
    addi a4, a4, -1
    bnez a4, .Lsail_part
    ssi f0, a2, M_BOAT_VX
    ssi f1, a2, M_BOAT_X
    ssi f2, a2, M_BOAT_VY
    ssi f3, a2, M_BOAT_Y
    ssi f4, a2, M_SPIN
    ssi f5, a2, M_ROLL

    l32i a4, a3, O_FRAME
    trunc.s a8, f1, 8
    trunc.s a9, f3, 8
    s32i a8, a4, 16
    s32i a9, a4, 20
    add.s f5, f5, f5
    trunc.s a8, f5, 15
    s32i a8, a4, 24
    l32i a8, a3, O_TOP
    s32i a8, a4, 0
    l32i a8, a2, M_OFFSET_0
    l32i a9, a2, M_OFFSET_1
    s32i a8, a4, 8
    s32i a9, a4, 12
    l32i a8, a3, O_DROPS
    l32i a9, a3, O_PEARLS
    s32i a8, a4, 28
    s32i a9, a4, 32
    l32i a8, a3, O_TICK
    s32i a8, a4, 36
    // How far one pattern has given way to the other, of 128.
    lsi f0, a2, M_CYCLE
    REAL(f1, a8, 0x3e123a16)
    mul.s f0, f0, f1
    rfr a10, f0
    call8 ocean_cos
    wfr f0, a10
    REAL(f1, a8, 0x42810000)
    REAL(f2, a8, 0x42800000)
    msub.s f1, f0, f2
    trunc.s a8, f1, 0
    s32i a8, a4, 4
    retw
    .size ocean_sail, . - ocean_sail

#endif
