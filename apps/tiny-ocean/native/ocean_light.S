// How deep the Ocean's water is, what it carries along and where light falls in
// it, by hand, for the vector units of ocean_chip.h: what water.ts works out for
// the painter after each step, to the bit. The passes run in the order they
// have here and hand things on in `chip`.

#include "ocean_chip.h"
#ifdef OCEAN_ASSEMBLY

#include "ocean_vectors.h"
#include "ocean_water.h"

// Where the fields are in the grid, in bytes: the depths, and after them one
// as long as there are cells after the other. `base` is a row of the grid.
#define G_DEPTH 16640
#define DENSITY_AT(to, base) \
    l32i to, a2, O_CELLS; \
    slli to, to, 1; \
    add to, to, base; \
    addmi to, to, G_DEPTH
#define DRIFT_X_AT(to, base) \
    l32i to, a2, O_CELLS; \
    slli to, to, 2; \
    add to, to, base; \
    addmi to, to, G_DEPTH
#define DRIFT_Y_AT(to, base) \
    l32i to, a2, O_CELLS; \
    addx2 to, to, to; \
    slli to, to, 1; \
    add to, to, base; \
    addmi to, to, G_DEPTH
#define SHARE_AT(to, base) \
    l32i to, a2, O_CELLS; \
    slli to, to, 3; \
    add to, to, base; \
    addmi to, to, G_DEPTH

// What is in `chip`: the depth of each cell, then what is to become of it,
// two bytes for each cell after as many. After those, which rows stay shut,
// what is kept of a row, and the constants.
#define SHUT 0
#define SPARE 128
#define CONSTANTS 256

#define DEEP 1600

    .section .text.ocean, "ax", @progbits
    .literal_position

// Fills `count` times 16 bytes with a number of 16 bits.
//   ocean_fill(at, count, value)
    .balign 4
    .type ocean_fill, @function
ocean_fill:
    entry a1, 32
    s16i a4, a1, 0
    movi a6, 40
.Lfill:
    min a5, a6, a3
    sub a3, a3, a5
    MASK(a7)
    ee.vldbc.16.ip q0, a1, 0
    loopnez a5, .Lfill_one
    ee.vst.128.ip q0, a2, 16
.Lfill_one:
    UNMASK(a7)
    bgei a3, 1, .Lfill
    retw
    .size ocean_fill, . - ocean_fill

    .section .rodata
    .balign 4
.Ldensities_table:
    .short 255, 58, 1
    .balign 4
    .section .text.ocean, "ax", @progbits

// The density of each cell from the water in it, half of it from what is in the
// ones around it. Air is marked with how deep it lay before, less the way it may
// have come since: with 1 where it was open, or as good as open.
//   ocean_densities(call)
    .section .rodata
    .balign 4
.Ldensities_arrays:
    .short O_GRID, 2, 0, 0
    .short O_GRID, 2, G_DEPTH, 8
    .short O_GRID, 2, G_DEPTH, 2
    .short O_GRID, 2, G_DEPTH, 0
    .short O_HOLLOW, 2, 0, 0

    .section .text.ocean, "ax", @progbits
    .balign 4
    .global ocean_densities
    .type ocean_densities, @function
ocean_densities:
    entry a1, 64
    s32i a2, a1, 8
    l32i a7, a2, O_TOP
    l32i a6, a2, O_GRID
    l32i a8, a2, O_DRY
    bgeu a8, a7, .Ldensities_dry
    // What the water has left behind since.
    sub a11, a7, a8
    GROUPS(a9)
    mull a11, a11, a9
    ROWS(a9, a8)
    add a8, a9, a6
    s32i a11, a1, 0
    s32i a8, a1, 4
    DENSITY_AT(a10, a8)
    movi a12, 0
    call8 ocean_fill
    l32i a11, a1, 0
    l32i a8, a1, 4
    addmi a10, a8, G_DEPTH
    movi a12, 0
    call8 ocean_fill
.Ldensities_dry:
    l32i a11, a2, O_CHIP
    l32i a8, a2, O_CELLS
    addx4 a11, a8, a11
    addmi a11, a11, CONSTANTS
    PLACE(a8, .Ldensities_table)
    mov a9, a11
    addmi a10, a2, 256
    MASK(a15)
    ee.vldbc.16.ip q0, a8, 2
    ee.vst.128.ip q0, a9, 16
    addi a12, a10, O_EASE - 256
    ee.vldbc.16.ip q0, a12, 0
    ee.vst.128.ip q0, a9, 16
    addi a12, a10, O_REACH - 256
    ee.vldbc.16.ip q0, a12, 0
    ee.vst.128.ip q0, a9, 16
    ee.vldbc.16.ip q0, a8, 2
    ee.vst.128.ip q0, a9, 16
    ee.vldbc.16.ip q0, a8, 2
    ee.vst.128.ip q0, a9, 16
    UNMASK(a15)
    ssai 16
    ROWS(a8, a7)
    l32i a9, a2, O_HOLLOW
    add a9, a9, a8
    l32i a10, a2, O_CHIP
    l32i a12, a2, O_CELLS
    add a10, a10, a8
    addx2 a10, a12, a10
    add a3, a6, a8
    l32i a13, a2, O_ACROSS
    slli a13, a13, 1
    sub a4, a3, a13
    add a5, a3, a13
    SHARE_AT(a6, a3)
    DENSITY_AT(a8, a3)
    l32i a13, a2, O_DOWN
    addmi a14, a3, G_DEPTH
    addi a13, a13, -1
    sub a2, a13, a7
    mov a7, a14
.Ldensities:
    s32i a8, a1, 12
    s32i a9, a1, 16
    s32i a10, a1, 20
    l32i a10, a1, 8
    PLACE(a11, .Ldensities_arrays)
    movi a12, 5
    l32i a14, a10, O_DOWN
    addi a14, a14, -1
    sub a14, a14, a2
    mov a13, a14
    movi a15, 5
    call8 ocean_ahead
    l32i a11, a1, 8
    l32i a12, a11, O_CELLS
    l32i a13, a11, O_ACROSS
    l32i a11, a11, O_CHIP
    addx4 a11, a12, a11
    addmi a11, a11, CONSTANTS
    l32i a8, a1, 12
    l32i a9, a1, 16
    l32i a10, a1, 20
    srli a12, a13, 3
    movi a13, 14
    movi a14, 2
    MASK(a15)
    addi a3, a3, -16
    ee.vld.128.ip q0, a3, 16
    ee.vld.128.ip q1, a3, 16
    loop a12, .Ldensities_group
    ee.vld.128.ip q2, a3, 16
    wur.sar_byte a13
    ee.src.q q3, q0, q1
    mov a12, a11
    wur.sar_byte a14
    ee.src.q q4, q1, q2
    ee.vadds.s16.ld.incp q5, a4, q3, q3, q4
    ee.vadds.s16.ld.incp q6, a5, q4, q1, q1
    ee.vadds.s16.ld.incp q7, a6, q3, q3, q5
    ee.vadds.s16 q4, q4, q4
    ee.vadds.s16.ld.incp q5, a12, q3, q3, q6
    ee.vadds.s16.ld.incp q6, a7, q3, q3, q4
    ee.vld.128.ip q4, a12, 16
    ee.vmul.s16 q3, q3, q7
    ee.vld.128.ip q7, a8, 0
    ee.vmin.s16 q3, q3, q5
    // No further from what it was than may have changed, if there was water.
    ee.vsubs.s16 q5, q7, q4
    ee.vadds.s16.ld.incp q4, a12, q7, q7, q4
    ee.vmin.s16 q7, q7, q3
    ee.vsubs.s16.ld.incp q4, a12, q6, q6, q4
    ee.vmax.s16.ld.incp q5, a12, q7, q7, q5
    ee.vmax.s16 q5, q6, q5
    ee.vcmp.eq.s16 q6, q5, q6
    ee.xorq q7, q7, q3
    ee.andq q7, q7, q6
    ee.vcmp.gt.s16 q4, q4, q3
    ee.xorq q7, q7, q3
    ee.vld.128.ip q6, a9, 16
    ee.andq q5, q5, q4
    ee.zero.q q4
    ee.vst.128.ip q7, a8, 16
    ee.vsubs.s16 q4, q4, q6
    ee.orq q0, q1, q1
    ee.andq q5, q5, q4
    ee.orq q1, q2, q2
    ee.vst.128.ip q5, a10, 16
.Ldensities_group:
    addi a3, a3, -16
    UNMASK(a15)
    addi a2, a2, -1
    bnez a2, .Ldensities
    retw
    .size ocean_densities, . - ocean_densities

// Opens the air of a row that was open before, that is eight cells wide, or that
// the row `by` bytes away leads to, and what lies beside that. Returns 1 for any,
// and 2 more if some stays shut.
//   ocean_open(call, row, by)
    .balign 4
    .type ocean_open, @function
ocean_open:
    entry a1, 32
    l32i a5, a2, O_LEFTS
    l32i a6, a2, O_RIGHTS
    addx4 a5, a3, a5
    addx4 a6, a3, a6
    l32i a5, a5, 0
    l32i a6, a6, 0
    l32i a7, a2, O_CHIP
    l32i a15, a2, O_CELLS
    ROWS(a14, a3)
    slli a15, a15, 1
    add a7, a7, a15
    add a3, a14, a7
    addx2 a6, a6, a3
    addx2 a3, a5, a3
    movi a2, 0
.Lopen_water:
    sub a8, a6, a3
    srai a8, a8, 1
    blti a8, 1, .Lopen_done
    loop a8, .Lopen_none
    l16si a5, a3, 0
    addi a3, a3, 2
    bnez a5, .Lopen_air
.Lopen_none:
.Lopen_done:
    retw
.Lopen_air:
    addi a3, a3, -2
    mov a7, a3
    sub a9, a3, a15
    add a10, a9, a4
    addi a11, a3, 14
.Lopen_run:
    beqi a5, 1, .Lopen_found
    l16si a12, a10, 0
    l16si a13, a9, 0
    beqz a12, .Lopen_found
    beqz a13, .Lopen_found
    beq a3, a11, .Lopen_found
    addi a3, a3, 2
    addi a9, a9, 2
    addi a10, a10, 2
    bgeu a3, a6, .Lopen_shut
    l16si a5, a3, 0
    bnez a5, .Lopen_run
.Lopen_shut:
    movi a5, 2
    or a2, a2, a5
    addi a3, a3, 2
    j .Lopen_water
.Lopen_found:
    movi a5, 1
    or a2, a2, a5
    sub a8, a6, a3
    srli a8, a8, 1
    loop a8, .Lopen_end
    l16si a5, a3, 0
    addi a3, a3, 2
    beqz a5, .Lopen_past
.Lopen_end:
    addi a3, a3, 2
.Lopen_past:
    sub a8, a3, a7
    srli a8, a8, 1
    addi a8, a8, -1
    sub a9, a7, a15
    movi a5, 0
    loop a8, .Lopen_fill
    s16i a5, a9, 0
    addi a9, a9, 2
.Lopen_fill:
    j .Lopen_water
    .size ocean_open, . - ocean_open

    .section .rodata
    .balign 4
.Ldistances_table:
    .short 1, 16, 23
    .balign 4
    .section .text.ocean, "ax", @progbits

// How far each cell is from the open air, 16 to a cell. Only air connected to the
// sky counts: a narrow pocket under a breaking crest lets no light in.
//   ocean_distances(call)
#define D_CALL 0
#define D_LAST 4
#define D_ROWS 8
#define D_PS 12
// The cells of a row, eight at a time, and its bytes.
#define D_GROUPS 16
#define D_ROW 20
    .balign 4
    .global ocean_distances
    .type ocean_distances, @function
ocean_distances:
    entry a1, 64
    l32i a3, a2, O_TOP
    l32i a4, a2, O_CHIP
    ROWS(a5, a3)
    l32i a11, a2, O_ACROSS
    add a5, a5, a4
    srli a8, a11, 3
    s32i a8, a1, D_GROUPS
    slli a8, a11, 1
    s32i a8, a1, D_ROW
    sub a10, a5, a8
    sub a10, a10, a8
    srli a11, a11, 2
    movi a12, 0
    call8 ocean_fill
    l32i a11, a2, O_DOWN
    l32i a8, a1, D_GROUPS
    sub a11, a11, a3
    mull a11, a11, a8
    mov a10, a5
    movi a12, DEEP
    call8 ocean_fill
    // Down to where there is only water, but not just that of a crest.
    l32i a6, a2, O_CELLS
    addx4 a6, a6, a4
    mov a7, a3
    movi a5, 1
.Ldistances_down:
    l32i a8, a2, O_DOWN
    addi a9, a8, -1
    bge a7, a9, .Ldistances_sunk
    bnez a5, .Ldistances_try
    srli a8, a8, 1
    addi a8, a8, 1
    bge a7, a8, .Ldistances_sunk
.Ldistances_try:
    mov a10, a2
    mov a11, a7
    l32i a12, a1, D_ROW
    neg a12, a12
    call8 ocean_open
    mov a5, a10
    add a8, a6, a7
    srli a9, a5, 1
    s8i a9, a8, 0
    addi a7, a7, 1
    j .Ldistances_down
    // Air under an overhang is reached from below.
.Ldistances_sunk:
    addi a7, a7, -1
    blt a7, a3, .Ldistances_found
    add a8, a6, a7
    l8ui a9, a8, 0
    beqz a9, .Ldistances_sunk
    mov a10, a2
    mov a11, a7
    l32i a12, a1, D_ROW
    call8 ocean_open
    j .Ldistances_sunk

.Ldistances_found:
    s32i a2, a1, D_CALL
    l32i a14, a2, O_DOWN
    l32i a8, a2, O_CELLS
    addi a14, a14, -1
    sub a14, a14, a3
    s32i a14, a1, D_ROWS
    addx4 a13, a8, a4
    addmi a13, a13, CONSTANTS
    addi a2, a13, SPARE - CONSTANTS
    PLACE(a8, .Ldistances_table)
    mov a9, a13
    MASK(a15)
    SPREAD(3, .Ldistances_constants)
    // Sideways first, as far as three cells. A pocket that has just grown wide
    // lights up over a few steps, so there it counts how deep it lay.
    l32i a12, a1, D_CALL
    l32i a5, a12, O_ACROSS
    l32i a12, a12, O_CELLS
    mull a3, a3, a5
    slli a3, a3, 1
    add a3, a3, a4
    addx2 a4, a12, a3
    mov a5, a4
    ee.zero.q q0
    ee.vld.128.ip q1, a3, 16
    ee.vld.128.ip q3, a4, 16
    ee.vld.128.ip q6, a13, 0
    ee.vcmp.eq.s16 q4, q1, q0
    ee.vsubs.s16 q3, q3, q6
    ee.andq q3, q3, q4
    ee.orq q1, q1, q3
    ee.vst.128.ip q0, a2, 16
    ee.vst.128.ip q1, a2, -16
    UNMASK(a15)
    movi a6, 14
    movi a7, 12
    movi a8, 10
    movi a9, 2
    movi a10, 4
    movi a11, 6
.Ldistances_across:
    MASK(a15)
    ee.vld.128.ip q0, a2, 16
    ee.vld.128.ip q1, a2, -16
    addi a12, a13, 16
    ee.vld.128.ip q7, a12, 0
    l32i a12, a1, D_GROUPS
    loop a12, .Ldistances_side
    ee.vld.128.ip q2, a3, 16
    ee.vld.128.ip q3, a4, 16
    ee.vld.128.ip q6, a13, 0
    ee.zero.q q4
    ee.vsubs.s16 q3, q3, q6
    ee.vcmp.eq.s16 q4, q2, q4
    wur.sar_byte a8
    ee.andq q3, q3, q4
    ee.src.q q5, q0, q1
    ee.orq q2, q2, q3
    wur.sar_byte a11
    ee.src.q q6, q1, q2
    wur.sar_byte a7
    ee.vmin.s16 q5, q5, q6
    ee.src.q q3, q0, q1
    ee.vadds.s16 q5, q5, q7
    wur.sar_byte a10
    ee.src.q q4, q1, q2
    ee.vmin.s16 q5, q5, q3
    wur.sar_byte a6
    ee.vmin.s16 q5, q5, q4
    ee.src.q q3, q0, q1
    ee.vadds.s16 q5, q5, q7
    wur.sar_byte a9
    ee.src.q q4, q1, q2
    ee.vmin.s16 q5, q5, q3
    ee.orq q0, q1, q1
    ee.vmin.s16 q5, q5, q4
    ee.vadds.s16 q5, q5, q7
    ee.vmin.s16 q5, q5, q1
    ee.orq q1, q2, q2
    ee.vst.128.ip q5, a5, 16
.Ldistances_side:
    ee.vst.128.ip q0, a2, 16
    ee.vst.128.ip q1, a2, -16
    UNMASK(a15)
    addi a14, a14, -1
    bnez a14, .Ldistances_across

    // Then down from row to row.
#define SPAN(above, below) \
    ee.ld.128.usar.ip q0, above, 16; \
    ee.vld.128.ip q1, above, 0; \
    ee.src.q q2, q0, q1; \
    ee.ld.128.usar.ip q0, below, 16; \
    ee.vld.128.ip q3, below, 0; \
    ee.vadds.s16 q1, q1, q7; \
    ee.src.q q4, q0, q3; \
    ee.vmin.s16 q2, q2, q4
    l32i a2, a1, D_CALL
    l32i a14, a1, D_ROWS
    l32i a3, a2, O_TOP
    l32i a4, a2, O_CHIP
    ROWS(a8, a3)
    add a3, a8, a4
    l32i a8, a2, O_CELLS
    addx2 a5, a8, a3
    l32i a8, a1, D_ROW
    sub a6, a3, a8
    addi a7, a6, 2
    addi a6, a6, -2
.Ldistances_rows:
    MASK(a15)
    addi a12, a13, 16
    ee.vld.128.ip q7, a12, 16
    ee.vld.128.ip q6, a12, 0
    l32i a12, a1, D_GROUPS
    loop a12, .Ldistances_group
    SPAN(a6, a7)
    ee.vld.128.ip q5, a5, 16
    ee.vadds.s16 q2, q2, q6
    ee.vmin.s16 q1, q1, q5
    ee.vmin.s16 q1, q1, q2
    ee.vst.128.ip q1, a3, 16
.Ldistances_group:
    UNMASK(a15)
    addi a14, a14, -1
    bnez a14, .Ldistances_rows

    // And back up below a breaking crest. a3 is where the last row starts, for
    // which it goes without saying.
    l32i a8, a2, O_GRID
    l32i a9, a2, O_DOWN
    addi a9, a9, -2
    ROWS(a10, a9)
    add a9, a10, a8
    addmi a9, a9, G_DEPTH
    l32i a10, a1, D_ROW
    sub a3, a3, a10
    MASK(a15)
    l32i a12, a1, D_GROUPS
    slli a12, a12, 1
    loop a12, .Ldistances_deepest
    ee.vld.128.ip q0, a3, 16
    nop
    ee.vst.128.ip q0, a9, 16
.Ldistances_deepest:
    UNMASK(a15)
    addx2 a11, a10, a10
    sub a3, a3, a11
    sub a9, a9, a11
    l32i a14, a1, D_ROWS
    addi a14, a14, -1
    beqz a14, .Ldistances_end
.Ldistances_up:
    // Row j at a3, from the one below it.
    l32i a6, a1, D_ROW
    add a6, a6, a3
    addi a7, a6, 2
    addi a6, a6, -2
    mov a5, a3
    MASK(a15)
    addi a12, a13, 16
    ee.vld.128.ip q7, a12, 16
    ee.vld.128.ip q6, a12, 0
    l32i a12, a1, D_GROUPS
    loop a12, .Ldistances_back
    SPAN(a6, a7)
    ee.vld.128.ip q5, a5, 16
    ee.vadds.s16 q2, q2, q6
    ee.vmin.s16 q1, q1, q5
    ee.vmin.s16 q1, q1, q2
    ee.vst.128.ip q1, a3, 16
    ee.vst.128.ip q1, a9, 16
.Ldistances_back:
    UNMASK(a15)
    l32i a10, a1, D_ROW
    slli a10, a10, 1
    sub a3, a3, a10
    sub a9, a9, a10
    addi a14, a14, -1
    bnez a14, .Ldistances_up
.Ldistances_end:
    retw
    .size ocean_distances, . - ocean_distances

// What the patterns need, a row at a time: tables of words, what is worked out
// for one row, and the constants. All of it lies after the depths, and is
// counted from there.
#define STEEPS 0
#define KEEPS 6656
#define ROW_LEAN 7168
#define ROW_SHEAR 7328
#define ROW_DOWN 7488
#define ROW_ASIDE 7648
#define ROW_STEEP 7808
#define ROW_FAR_X 7968
#define ROW_KEEP 8288
#define F_CONSTANTS 8448

// Where the planes of a frame are: each has a byte for each cell. `base` is a
// row of the first one, and a5 is free.
#define PLANES 256
#define CARRIED 10
#define PLANE_AT(to, base, n) \
    l32i to, a2, O_CELLS; \
    movi a5, n; \
    mull to, to, a5; \
    add to, to, base

    .section .rodata
    .balign 4
.Lfields_table:
    .short -32767, 127, -127, 48, 116, 11, 30
    .balign 4
.Lfields_more:
    .short 109, 0x8080, 11, 7, 2, 255, -101, 35, 128
    .balign 4
    .section .text.ocean, "ax", @progbits
#define C_LOW (F_CONSTANTS + 0)
#define C_FAR (F_CONSTANTS + 16)
#define C_DEEP (F_CONSTANTS + 80)
#define C_WEAR (F_CONSTANTS + 112)
#define C_ROW (F_CONSTANTS + 128)
#define C_FLIP (F_CONSTANTS + 144)
#define C_CHURN (F_CONSTANTS + 160)
#define C_BELOW (F_CONSTANTS + 224)
#define C_TRACK (F_CONSTANTS + 256)

// How much air is in each cell, of what water there is.
//   ocean_measure_gas(call)
    .section .rodata
    .balign 4
.Lgas_arrays:
    .short O_AIR, 4, 0, 0
    .short O_GAS, 2, 0, 0
    .short O_GRID, 2, 0, 0

    .section .text.ocean, "ax", @progbits
    .balign 4
    .type ocean_measure_gas, @function
ocean_measure_gas:
    entry a1, 32
    l32i a3, a2, O_TOP
    movi a15, 0
.Lgas_row:
    l32i a4, a2, O_FOAMY
    l32i a5, a2, O_GASSY
    addx4 a4, a3, a4
    addx4 a5, a3, a5
    addi a4, a4, -4
    l32i a6, a4, 0
    l32i a7, a4, 4
    l32i a8, a5, 0
    or a6, a6, a7
    movi a7, 1
    moveqz a7, a6, a6
    s32i a7, a5, 0
    or a8, a8, a7
    beqz a8, .Lgas_next
    // There is some, or there was.
    ROWS_AHEAD(.Lgas_arrays, 3, a3, 3)
    movi a15, 0
    ROWS(a4, a3)
    l32i a5, a2, O_GAS
    l32i a9, a2, O_GRID
    l32i a8, a2, O_AIR
    add a5, a5, a4
    add a9, a9, a4
    addx2 a8, a4, a8
    l32i a10, a2, O_ACROSS
    srli a10, a10, 1
    mov a11, a5
    loop a10, .Lgas_clear
    s32i a15, a11, 0
    addi a11, a11, 4
.Lgas_clear:
    beqz a7, .Lgas_next
    l32i a10, a2, O_ACROSS
    srli a10, a10, 2
.Lgas_cells:
    l32i a11, a8, 0
    l32i a12, a8, 4
    l32i a13, a8, 8
    l32i a14, a8, 12
    or a6, a11, a12
    or a7, a13, a14
    or a6, a6, a7
    beqz a6, .Lgas_none
#define GAS(foam, n) \
    blti foam, 1, 1f; \
    l16si a6, a9, (n) * 2; \
    movi a7, 32; \
    max a6, a6, a7; \
    quou foam, foam, a6; \
    movi a7, 255; \
    srli foam, foam, 2; \
    min foam, foam, a7; \
    s16i foam, a5, (n) * 2; \
1:
    GAS(a11, 0)
    GAS(a12, 1)
    GAS(a13, 2)
    GAS(a14, 3)
.Lgas_none:
    addi a8, a8, 16
    addi a9, a9, 8
    addi a5, a5, 8
    addi a10, a10, -1
    bnez a10, .Lgas_cells
.Lgas_next:
    addi a3, a3, 1
    l32i a4, a2, O_DOWN
    addi a4, a4, -1
    blt a3, a4, .Lgas_row
    retw
    .size ocean_measure_gas, . - ocean_measure_gas

// Spreads `count` times eight numbers from `at` over words, as they are.
//   ocean_widen(at, to, count)
    .balign 4
    .type ocean_widen, @function
ocean_widen:
    entry a1, 32
    movi a6, 40
.Lwiden:
    min a5, a6, a4
    sub a4, a4, a5
    MASK(a7)
    loopnez a5, .Lwiden_one
    ee.vld.128.ip q0, a2, 16
    ee.zero.q q1
    ee.vzip.16 q0, q1
    ee.vst.128.ip q0, a3, 16
    ee.vst.128.ip q1, a3, 16
.Lwiden_one:
    UNMASK(a7)
    bnez a4, .Lwiden
    retw
    .size ocean_widen, . - ocean_widen

// What the water in one row carries along, how it bends what lies behind it, how
// churned and how deep it is.
//   ocean_field(call, row)
#define F_PS 16
#define F_NARROW 20
#define F_GRID 24
#define F_ROW 28
    .balign 4
    .type ocean_field, @function
ocean_field:
    entry a1, 64
    s32i a3, a1, F_ROW
    l32i a4, a2, O_ACROSS
    l32i a15, a2, O_CHIP
    mull a4, a4, a3
    l32i a7, a2, O_GRID
    slli a3, a4, 1
    s32i a4, a1, F_NARROW
    add a6, a15, a3
    add a7, a7, a3
    s32i a7, a1, F_GRID
    // The tables lie after the depths.
    l32i a8, a2, O_CELLS
    addx2 a15, a8, a15

    // The slope of the depth and the shear between the cells on either side...
    addi a8, a6, -2
    addi a9, a6, 2
    DRIFT_Y_AT(a10, a7)
    addi a10, a10, -2
    addi a11, a10, 4
    AT(a12, a15, ROW_LEAN)
    AT(a13, a15, ROW_SHEAR)
    AT(a14, a15, C_LOW)
    MASK(a5)
    s32i a5, a1, F_PS
    ee.vld.128.ip q7, a14, 0
    GROUPS(a5)
    loop a5, .Lfield_across
    ee.ld.128.usar.ip q0, a8, 16
    ee.vld.128.ip q1, a8, 0
    ee.src.q q2, q0, q1
    ee.ld.128.usar.ip q0, a9, 16
    ee.vld.128.ip q1, a9, 0
    ee.src.q q3, q0, q1
    ee.ld.128.usar.ip q4, a10, 16
    ee.vld.128.ip q5, a10, 0
    ee.vsubs.s16 q3, q3, q2
    ee.src.q q6, q4, q5
    ee.vst.128.ip q3, a12, 16
    ee.ld.128.usar.ip q4, a11, 16
    ee.vld.128.ip q5, a11, 0
    ee.src.q q3, q4, q5
    ee.vsubs.s16 q3, q3, q6
    ee.vmax.s16 q3, q3, q7
    ee.vst.128.ip q3, a13, 16
.Lfield_across:
    // ... and above and below.
    l32i a5, a2, O_ACROSS
    slli a5, a5, 1
    add a8, a6, a5
    sub a9, a8, a5
    sub a9, a9, a5
    DRIFT_X_AT(a10, a7)
    add a10, a10, a5
    sub a11, a10, a5
    sub a11, a11, a5
    AT(a12, a15, ROW_DOWN)
    AT(a13, a15, ROW_ASIDE)
    GROUPS(a5)
    loop a5, .Lfield_down
    ee.vld.128.ip q0, a8, 16
    ee.vld.128.ip q1, a9, 16
    ee.vld.128.ip q2, a10, 16
    ee.vsubs.s16.ld.incp q3, a11, q0, q0, q1
    nop
    ee.vsubs.s16.st.incp q0, a12, q2, q2, q3
    ee.vmax.s16 q2, q2, q7
    ee.vst.128.ip q2, a13, 16
.Lfield_down:
    mov a8, a6
    addmi a9, a15, STEEPS
    AT(a10, a15, ROW_STEEP)
    GROUPS(a5)
    loop a5, .Lfield_steep
    ee.vld.128.ip q1, a8, 16
    nop
    GATHER(q2, q3, q1, a9)
    nop
    ee.vunzip.16 q2, q3
    ee.vst.128.ip q2, a10, 16
.Lfield_steep:
    l32i a5, a1, F_PS
    UNMASK(a5)

    // Together they are how far what lies behind is shifted, in 1/8 sample.
    MASK(a5)
    AT(a14, a15, C_FAR)
    ee.vld.128.ip q4, a14, 16
    ee.vld.128.ip q5, a14, 16
    ee.vld.128.ip q6, a14, 16
    ee.vld.128.ip q7, a14, 16
    movi a14, 14
#define SHIFT(lean, shear, along, label) \
    AT(a8, a15, lean); \
    AT(a9, a15, shear); \
    along(a10, a7); \
    AT(a11, a15, ROW_STEEP); \
    GROUPS(a5); \
    loop a5, label; \
    ee.zero.qacc; \
    ee.vld.128.ip q0, a8, 16; \
    ee.vld.128.ip q1, a11, 16; \
    ee.vld.128.ip q2, a9, 16; \
    ee.vmulas.s16.qacc.ld.ip q3, a10, 16, q0, q1; \
    ee.vmulas.s16.qacc q2, q6; \
    ee.vmulas.s16.qacc q3, q7; \
    ee.srcmb.s16.qacc q0, a14, 0; \
    ee.vmin.s16 q0, q0, q4; \
    ee.vmax.s16 q0, q0, q5; \
    ee.vst.128.ip q0, a12, 16; \
label:
    AT(a12, a15, ROW_FAR_X)
    SHIFT(ROW_LEAN, ROW_SHEAR, DRIFT_X_AT, .Lfield_far_x)
    SHIFT(ROW_DOWN, ROW_ASIDE, DRIFT_Y_AT, .Lfield_far_y)

    // How fast it wears the patterns down: by shearing, and with the depth.
    ssai 6
    AT(a14, a15, C_DEEP)
    ee.vld.128.ip q5, a14, 16
    ee.vld.128.ip q6, a14, 16
    AT(a13, a15, C_ROW)
    ee.vld.128.ip q7, a13, 0
    mov a8, a6
    AT(a9, a15, ROW_SHEAR)
    AT(a10, a15, ROW_ASIDE)
    AT(a11, a15, KEEPS)
    AT(a12, a15, ROW_KEEP)
    movi a13, 12
    GROUPS(a5)
    loop a5, .Lfield_keep
    ee.vld.128.ip q0, a8, 16
    ee.vld.128.ip q1, a9, 16
    ee.vmul.s16 q0, q0, q5
    ee.vld.128.ip q2, a10, 16
    ee.zero.q q3
    ee.vsubs.s16 q4, q3, q1
    ee.vsubs.s16 q3, q3, q2
    ee.vmin.s16 q0, q0, q6
    ee.vmax.s16 q1, q1, q4
    ee.vmax.s16 q2, q2, q3
    ee.zero.qacc
    ee.vsmulas.s16.qacc q0, q7, 1
    ee.vsmulas.s16.qacc q1, q7, 0
    ee.vsmulas.s16.qacc q2, q7, 0
    ee.vld.128.ip q4, a14, 0
    ee.srcmb.s16.qacc q1, a13, 0
    ee.vmin.s16 q1, q1, q4
    nop
    GATHER(q2, q3, q1, a11)
    nop
    ee.vunzip.16 q2, q3
    ee.vst.128.ip q2, a12, 16
.Lfield_keep:
    l32i a5, a1, F_PS
    UNMASK(a5)

    // Two of the arrays that a row goes through are fetched with each row.
    l32i a4, a1, F_ROW
    slli a5, a4, 1
    addi a5, a5, 1
    TURN_AHEAD(.Lfields_arrays, 18, a5, a4, 9)
    l32i a15, a2, O_CHIP
    l32i a5, a2, O_CELLS
    addx2 a15, a5, a15

    // Now the frame: a14 is where the row starts in its first plane.
    l32i a4, a1, F_NARROW
    l32i a14, a2, O_FRAME
    add a14, a14, a4
    AT(a14, a14, PLANES)
    MASK(a5)
    AT(a13, a15, C_FLIP)
    ee.vld.128.ip q7, a13, 0
    AT(a8, a15, ROW_FAR_X)
#define PACK(to, label, flip) \
    HALVES(a5); \
    loop a5, label; \
    ee.vld.128.ip q0, a8, 16; \
    ee.vld.128.ip q1, a8, 16; \
    nop; \
    ee.vunzip.8 q0, q1; \
    flip \
    ee.vst.128.ip q0, to, 16; \
label:
#define FLIP ee.xorq q0, q0, q7;
#define PLAIN
    PLANE_AT(a9, a14, 5)
    PACK(a9, .Lfield_pack_x, FLIP)
    PLANE_AT(a9, a14, 7)
    PACK(a9, .Lfield_pack_y, FLIP)
    l32i a8, a2, O_GAS
    add a8, a8, a3
    mov a9, a14
    PACK(a9, .Lfield_gas, PLAIN)
    DENSITY_AT(a8, a7)
    PLANE_AT(a9, a14, 6)
    PACK(a9, .Lfield_density, PLAIN)

    // How churned it is.
    // The second of the two lies right after the first, however long a row is.
    AT(a8, a15, ROW_FAR_X)
    l32i a9, a2, O_ACROSS
    addx2 a9, a9, a8
    l32i a10, a2, O_GAS
    add a10, a10, a3
    PLANE_AT(a11, a14, 8)
    AT(a13, a15, C_CHURN)
    ee.vld.128.ip q5, a13, 16
    ee.vld.128.ip q6, a13, 16
    ee.vld.128.ip q7, a13, 16
    movi a12, 0
#define CHURN(to) \
    ee.vld.128.ip q1, a8, 16; \
    ee.vld.128.ip q2, a9, 16; \
    ee.zero.q q3; \
    ee.vsubs.s16 q4, q3, q1; \
    ee.vsubs.s16 q3, q3, q2; \
    ee.vmax.s16 q1, q1, q4; \
    ee.vmax.s16 q2, q2, q3; \
    ee.zero.qacc; \
    ee.vmulas.s16.qacc.ld.ip q4, a10, 16, q1, q5; \
    ee.vmulas.s16.qacc.ld.ip q3, a13, 0, q2, q6; \
    ee.vmulas.s16.qacc q4, q7; \
    ee.srcmb.s16.qacc to, a12, 0; \
    ee.vmin.s16 to, to, q3
    // a13 is at the 255.
    HALVES(a5)
    loop a5, .Lfield_churn
    CHURN(q0)
    ee.vst.128.ip q0, a1, 0
    CHURN(q1)
    ee.vld.128.ip q0, a1, 0
    nop
    ee.vunzip.8 q0, q1
    ee.vst.128.ip q0, a11, 16
.Lfield_churn:

    // How deep it is, in units of 1.78 on the dial, less the way from a cell's
    // edge to its centre.
    mov a8, a6
    ee.vld.128.ip q6, a13, 16
    addi a10, a13, 16
    ee.vld.128.ip q7, a10, 0
    PLANE_AT(a11, a14, 9)
    movi a12, 7
    ee.zero.q q4
    HALVES(a5)
    loop a5, .Lfield_depth
    ee.vld.128.ip q0, a8, 16
    ee.ldqa.s16.128.ip a13, 0
    ee.vmulas.s16.qacc.ld.ip q1, a8, 16, q0, q7
    ee.srcmb.s16.qacc q0, a12, 0
    ee.ldqa.s16.128.ip a13, 0
    ee.vmulas.s16.qacc q1, q7
    ee.vmax.s16 q0, q0, q4
    ee.srcmb.s16.qacc q1, a12, 0
    ee.vmin.s16 q0, q0, q6
    ee.vmax.s16 q1, q1, q4
    ee.vmin.s16 q1, q1, q6
    nop
    ee.vunzip.8 q0, q1
    ee.vst.128.ip q0, a11, 16
.Lfield_depth:
    l32i a5, a1, F_PS
    UNMASK(a5)

    // Where the water of each pattern came from, in both directions.
    MASK(a5)
    AT(a13, a15, C_TRACK)
    AT(a11, a13, 32)
    ee.vld.128.ip q7, a13, 0
    ee.vld.128.ip q6, a11, -16
    AT(a10, a15, C_FAR)
    ee.vld.128.ip q2, a10, 16
    ee.vld.128.ip q3, a10, 0
    movi a12, 12
    l32i a8, a2, O_TRACKS
    add a8, a8, a4
#define FOLLOW(n, along, label) \
    PLANE_AT(a9, a14, (n) + 1); \
    along(a10, a7); \
    AT(a13, a15, ROW_KEEP); \
    HALVES(a5); \
    loop a5, label; \
    ee.vld.128.ip q0, a8, 0; \
    ee.zero.q q1; \
    ee.vld.128.ip q4, a13, 16; \
    ee.vzip.8 q0, q1; \
    ee.ldqa.s16.128.ip a11, 0; \
    ee.vsubs.s16 q0, q0, q7; \
    ee.vsubs.s16 q1, q1, q7; \
    ee.vmulas.s16.qacc.ld.ip q5, a10, 16, q0, q4; \
    ee.vmulas.s16.qacc.ld.ip q4, a13, 16, q5, q6; \
    ee.srcmb.s16.qacc q0, a12, 0; \
    ee.ldqa.s16.128.ip a11, 0; \
    ee.vmulas.s16.qacc.ld.ip q5, a10, 16, q1, q4; \
    ee.vmulas.s16.qacc q5, q6; \
    ee.vmin.s16 q0, q0, q2; \
    ee.srcmb.s16.qacc q1, a12, 0; \
    ee.vmax.s16 q0, q0, q3; \
    ee.vmin.s16 q1, q1, q2; \
    ee.vadds.s16 q0, q0, q7; \
    ee.vmax.s16 q1, q1, q3; \
    ee.vadds.s16 q1, q1, q7; \
    nop; \
    ee.vunzip.8 q0, q1; \
    ee.vst.128.ip q0, a8, 16; \
    ee.vst.128.ip q0, a9, 16; \
label:
// The same row of the next record.
#define NEXT_TRACK \
    l32i a5, a2, O_CELLS; \
    add a8, a8, a5; \
    l32i a5, a2, O_ACROSS; \
    sub a8, a8, a5
    FOLLOW(0, DRIFT_X_AT, .Lfield_follow_0)
    NEXT_TRACK
    FOLLOW(1, DRIFT_Y_AT, .Lfield_follow_1)
    NEXT_TRACK
    FOLLOW(2, DRIFT_X_AT, .Lfield_follow_2)
    NEXT_TRACK
    FOLLOW(3, DRIFT_Y_AT, .Lfield_follow_3)
    l32i a5, a1, F_PS
    UNMASK(a5)
    retw
    .size ocean_field, . - ocean_field

// Carries the water out to the glass, where cells are partly outside it: from the
// pair `n` on as far as both cells are among the first `known`. Returns the
// first one left.
//   ocean_carry(call, n, known)
    .balign 4
    .type ocean_carry, @function
ocean_carry:
    entry a1, 32
    l32i a5, a2, O_EDGE
    l32i a6, a2, O_EDGES
    l32i a7, a2, O_TOP
    l32i a8, a2, O_FRAME
    l32i a9, a2, O_ACROSS
    l32i a15, a2, O_CELLS
    addx4 a5, a3, a5
    mull a7, a7, a9
    slli a9, a9, 1
    sub a9, a7, a9
    AT(a8, a8, PLANES)
.Lcarry:
    bge a3, a6, .Lcarry_end
    l32i a10, a5, 0
    extui a11, a10, 0, 16
    srli a10, a10, 16
    bge a10, a4, .Lcarry_end
    bge a11, a4, .Lcarry_end
    addi a5, a5, 4
    addi a3, a3, 1
    blt a10, a9, .Lcarry
    blt a11, a7, .Lcarry
    add a10, a10, a8
    add a11, a11, a8
    movi a12, CARRIED
    loop a12, .Lcarry_plane
    l8ui a13, a11, 0
    add a11, a11, a15
    s8i a13, a10, 0
    add a10, a10, a15
.Lcarry_plane:
    j .Lcarry
.Lcarry_end:
    mov a2, a3
    retw
    .size ocean_carry, . - ocean_carry

// Everything the painter wants to know of each cell but the light.
//   ocean_fields(call)
    .section .rodata
    .balign 4
.Lfields_arrays:
    .short O_GRID, 2, G_DEPTH, 4
    .short O_FRAME, 1, PLANES, 0
    .short O_FRAME, 1, PLANES, 1
    .short O_FRAME, 1, PLANES, 2
    .short O_GRID, 2, G_DEPTH, 6
    .short O_FRAME, 1, PLANES, 3
    .short O_FRAME, 1, PLANES, 4
    .short O_FRAME, 1, PLANES, 5
    .short O_GRID, 2, G_DEPTH, 2
    .short O_FRAME, 1, PLANES, 6
    .short O_FRAME, 1, PLANES, 7
    .short O_FRAME, 1, PLANES, 8
    .short O_GAS, 2, 0, 0
    .short O_FRAME, 1, PLANES, 9
    .short O_TRACKS, 1, 0, 0
    .short O_TRACKS, 1, 0, 1
    .short O_TRACKS, 1, 0, 2
    .short O_TRACKS, 1, 0, 3

    .section .text.ocean, "ax", @progbits
    .balign 4
    .global ocean_fields
    .type ocean_fields, @function
ocean_fields:
    entry a1, 48
    l32i a15, a2, O_CHIP
    l32i a11, a2, O_CELLS
    l32i a10, a2, O_STEEP
    addx2 a11, a11, a15
    // As deep as it goes, and no further: 1600.
    movi a12, 201
    call8 ocean_widen
    // How much of a pattern lasts in a step, by how fast it wears down, from 9 on
    // and in 1/4096.
    l32i a15, a2, O_CHIP
    l32i a8, a2, O_CELLS
    addx2 a15, a8, a15
    AT(a8, a15, KEEPS)
    l32i a4, a2, O_TICKS
    l32i a5, a2, O_AGAIN
    movi a6, 9
    movi a7, 256
    movi a14, 110
    loop a14, .Lfields_keep
    mull a9, a6, a4
    mull a10, a6, a6
    srai a9, a9, 8
    mull a10, a10, a5
    sub a9, a7, a9
    srai a10, a10, 16
    addi a6, a6, 1
    add a9, a9, a10
    extui a9, a9, 0, 9
    slli a9, a9, 4
    s32i a9, a8, 0
    addi a8, a8, 4
.Lfields_keep:
    AT(a9, a15, F_CONSTANTS)
    PLACE(a8, .Lfields_table)
    MASK(a14)
    SPREAD(7, .Lfields_constants)
    PLACE(a8, .Lfields_more)
    ee.vldbc.16.ip q0, a8, 2
    ee.vst.128.ip q0, a9, 32
    movi a10, 8
    loop a10, .Lfields_constants_more
    ee.vldbc.16.ip q0, a8, 2
    ee.vst.128.ip q0, a9, 16
.Lfields_constants_more:
    // What is rounded off, and what the water carries them by.
    addmi a10, a2, 256
    addi a8, a10, O_ODDS - 256
    ee.vldbc.16.ip q0, a8, 0
    ee.vst.128.ip q0, a9, 16
    addi a8, a10, O_PULL - 256
    ee.vldbc.16.ip q0, a8, 0
    ee.vst.128.ip q0, a9, 0
    UNMASK(a14)
    AT(a9, a15, C_ROW)
    movi a8, 46
    s16i a8, a9, 0
    movi a8, 4096
    s16i a8, a9, 2

    // The two rows above the water may hold an older frame.
    l32i a3, a2, O_TOP
    l32i a6, a2, O_ACROSS
    l32i a5, a2, O_FRAME
    mull a4, a3, a6
    add a5, a5, a4
    addmi a5, a5, PLANES
    sub a5, a5, a6
    sub a5, a5, a6
    movi a7, CARRIED
.Lfields_above:
    mov a10, a5
    GROUPS(a11)
    movi a12, 0
    call8 ocean_fill
    l32i a8, a2, O_CELLS
    add a5, a5, a8
    addi a7, a7, -1
    bnez a7, .Lfields_above
    mov a10, a2
    call8 ocean_measure_gas
    movi a4, 0
.Lfields_row:
    slli a5, a3, 1
    TURN_AHEAD(.Lfields_arrays, 18, a5, a3, 9)
    mov a10, a2
    mov a11, a3
    call8 ocean_field
    // A cell at the rim takes after one up to four rows further down.
    addi a3, a3, 1
    l32i a5, a2, O_DOWN
    l32i a12, a2, O_ACROSS
    addi a5, a5, -1
    mull a12, a12, a3
    blt a3, a5, .Lfields_known
    l32i a12, a2, O_CELLS
.Lfields_known:
    mov a10, a2
    mov a11, a4
    call8 ocean_carry
    mov a4, a10
    blt a3, a5, .Lfields_row
    retw
    .size ocean_fields, . - ocean_fields

// Light falls in half of the rows each step, in samples of a third of a cell. The
// tables after them are what a ray leaves, for each place it can have among eight
// samples, and how much light comes down to each depth. They start `O_TABLES`
// into `chip`: no earlier than on the first watch, and past the samples.
#define SHAFTS 0
#define TABLES 20480
#define KERNELS 0
#define BEAMS 4096
#define ROW_BEAM 5120
#define SAMPLES 5376
#define C_LIGHT 5632

    .section .rodata
    .balign 4
.Llight_table:
    .short 665, 4, 1, 128, 1024
    .balign 4
    .section .text.ocean, "ax", @progbits

// One ray, from the surface down: `level` is where, in 1/512 cell, and `slope` that
// of the surface in 1/3072 cell for each cell. `x` is in 1/256 sample.
//   ocean_ray(call, level, slope, x)
    .balign 4
    .type ocean_ray, @function
ocean_ray:
    entry a1, 32
    // Too steep for the light to get in.
    movi a6, -6908
    blt a4, a6, .Lray_end
    movi a6, 12288
    add a4, a4, a6
    movi a6, 24575
    min a4, a4, a6
    l32i a7, a2, O_LEANS
    srli a6, a4, 5
    addx2 a7, a6, a7
    l16si a8, a7, 0
    l16si a9, a7, 2
    extui a4, a4, 0, 5
    sub a9, a9, a8
    mull a9, a9, a4
    srai a9, a9, 5
    add a8, a8, a9
    // Rows are cell centres; columns are samples with a three-sample margin.
    addmi a6, a3, 256
    l32i a7, a2, O_TOP
    srai a6, a6, 9
    l32i a9, a2, O_TICK
    max a6, a6, a7
    l32i a10, a2, O_DOWN
    xor a9, a9, a6
    extui a9, a9, 0, 1
    add a6, a6, a9
    bge a6, a10, .Lray_end
    slli a11, a6, 9
    addmi a11, a11, 256
    sub a11, a11, a3
    mull a11, a11, a8
    movi a12, -768
    srai a11, a11, 10
    add a5, a5, a11
    l32i a13, a2, O_SHAFT_END
    addmi a13, a13, -768
    add a12, a5, a12
    bltu a13, a12, .Lray_end
    addi a14, a10, 1
    sub a14, a14, a6
    srli a14, a14, 1
    addi a15, a14, -1
    mull a15, a15, a8
    add a15, a15, a12
    bgeu a13, a15, .Lray_inside
    // It leaves at the side.
    sub a13, a13, a12
    bgez a8, .Lray_right
    neg a15, a8
    quou a14, a12, a15
    addi a14, a14, 1
    j .Lray_inside
.Lray_right:
    quou a14, a13, a8
    addi a14, a14, 1
.Lray_inside:
    srli a6, a6, 1
    // A row of samples: three to a cell, two bytes each.
    l32i a13, a2, O_ACROSS
    l32i a10, a2, O_CHIP
    addx2 a13, a13, a13
    l32i a7, a2, O_TABLES
    slli a13, a13, 1
    mull a9, a6, a13
    add a7, a7, a10
    add a6, a9, a10
    movi a12, 127 * 32
    MASK(a15)
    loop a14, .Lray
    slli a11, a5, 1
    srli a10, a5, 8
    and a11, a11, a12
    addx2 a10, a10, a6
    add a11, a11, a7
    WHOLE(a10)
    ee.vld.128.ip q1, a10, 16
    ee.vld.128.ip q0, a11, 16
    ee.vld.128.ip q3, a10, -16
    ee.vadds.s16.ld.incp q2, a11, q1, q1, q0
    add a5, a5, a8
    add a6, a6, a13
    ee.vadds.s16 q3, q3, q2
    ee.vst.128.ip q1, a10, 16
    ee.vst.128.ip q3, a10, 0
.Lray:
    UNMASK(a15)
.Lray_end:
    retw
    .size ocean_ray, . - ocean_ray

// Keeps the light that fell on a row this time, 249 at the most. Its samples are
// told apart by which third of a cell they are in.
//   ocean_renew(call, row)
    .balign 4
    .type ocean_renew, @function
ocean_renew:
    entry a1, 32
    l32i a4, a2, O_CHIP
    l32i a9, a2, O_ACROSS
    l32i a8, a2, O_TABLES
    srli a5, a3, 1
    addx2 a9, a9, a9
    mull a5, a5, a9
    add a4, a4, a8
    sub a6, a4, a8
    addx2 a6, a5, a6
    AT(a7, a4, SAMPLES)
    AT(a8, a4, C_LIGHT)
    ssai 3
    MASK(a15)
    ee.vld.128.ip q5, a8, 16
    ee.vld.128.ip q6, a8, 16
    ee.vld.128.ip q7, a8, 16
    // Sixteen samples at a time, and one more of those than there are.
    srli a9, a9, 4
    addi a9, a9, 1
    loop a9, .Lrenew
    ee.vld.128.ip q0, a6, 16
    ee.vld.128.ip q1, a6, 16
    ee.vmin.s16 q0, q0, q5
    ee.vmin.s16 q1, q1, q5
    ee.vadds.s16 q2, q0, q0
    ee.vadds.s16 q3, q1, q1
    ee.vadds.s16 q0, q0, q6
    ee.vadds.s16 q1, q1, q6
    ee.vadds.s16 q0, q0, q2
    ee.vadds.s16 q1, q1, q3
    ee.vmul.s16 q0, q0, q7
    ee.vmul.s16 q1, q1, q7
    nop
    ee.vunzip.8 q0, q1
    ee.vst.128.ip q0, a7, 16
.Lrenew:
    UNMASK(a15)
    AT(a7, a4, SAMPLES + 3)
    l32i a5, a2, O_RAYS
    l32i a9, a2, O_ACROSS
    addx2 a6, a9, a9
    mull a6, a6, a3
    add a5, a5, a6
    // The three thirds, one after the other.
    add a13, a5, a9
    add a14, a13, a9
    srli a9, a9, 2
    loop a9, .Lrenew_parts
#define PART(n) \
    l8ui a10, a7, (n) * 3; \
    l8ui a11, a7, (n) * 3 + 1; \
    l8ui a12, a7, (n) * 3 + 2; \
    s8i a10, a5, (n); \
    s8i a11, a13, (n); \
    s8i a12, a14, (n)
    PART(0)
    PART(1)
    PART(2)
    PART(3)
    addi a7, a7, 12
    addi a5, a5, 4
    addi a13, a13, 4
    addi a14, a14, 4
.Lrenew_parts:
    retw
    .size ocean_renew, . - ocean_renew

// Lets the light in a row fade over a few steps, and works out how much of it comes
// past the numerals and down to each depth.
//   ocean_linger(call, row)
    .balign 4
    .type ocean_linger, @function
ocean_linger:
    entry a1, 48
    l32i a4, a2, O_CHIP
    l32i a5, a2, O_ACROSS
    l32i a8, a2, O_TABLES
    mull a5, a5, a3
    l32i a6, a2, O_FRAME
    l32i a7, a2, O_CELLS
    add a4, a4, a8
    add a6, a6, a5
    addx8 a7, a7, a7
    add a7, a7, a6
    addmi a7, a7, PLANES
    addmi a8, a4, BEAMS
    addmi a9, a4, ROW_BEAM
    MASK(a15)
    HALVES(a10)
    loop a10, .Llinger_beam
    ee.vld.128.ip q0, a7, 16
    ee.zero.q q1
    nop
    ee.vzip.8 q0, q1
    nop
    GATHER(q2, q3, q0, a8)
    GATHER(q4, q5, q1, a8)
    ee.vunzip.16 q2, q3
    ee.vst.128.ip q2, a9, 16
    ee.vunzip.16 q4, q5
    ee.vst.128.ip q4, a9, 16
.Llinger_beam:
    // a3 is three times as far, for the rows of samples.
    addx2 a5, a5, a5
    l32i a7, a2, O_RAYS
    l32i a13, a2, O_CELLS
    add a7, a7, a5
    // What there was is as many samples further on, and the light has the
    // plane after those that are carried.
    addx2 a8, a13, a13
    add a8, a8, a7
    l32i a10, a2, O_SUN
    l32i a6, a2, O_FRAME
    add a10, a10, a5
    add a6, a6, a5
    addx4 a13, a13, a13
    addx2 a6, a13, a6
    addmi a6, a6, PLANES
    AT(a11, a4, C_LIGHT + 48)
    addi a12, a11, 16
    // 256 parts of what comes and of what is left.
    l32i a13, a2, O_FADE
    movi a14, 256
    sub a14, a14, a13
    s16i a14, a1, 0
    s16i a13, a1, 2
    ee.vld.128.ip q7, a1, 0
    ssai 7
    movi a13, 8
    movi a14, 11
    movi a3, 3
.Llinger:
    addmi a9, a4, ROW_BEAM
    HALVES(a5)
    loop a5, .Llinger_samples
    ee.vld.128.ip q0, a7, 16
    ee.vld.128.ip q2, a8, 0
    ee.zero.q q1
    ee.zero.q q3
    ee.vzip.8 q0, q1
    ee.vzip.8 q2, q3
    ee.ldqa.s16.128.ip a11, 0
    ee.vsmulas.s16.qacc q0, q7, 0
    ee.vsmulas.s16.qacc q2, q7, 1
    ee.vld.128.ip q4, a10, 16
    ee.srcmb.s16.qacc q0, a13, 0
    ee.ldqa.s16.128.ip a11, 0
    ee.vsmulas.s16.qacc q1, q7, 0
    ee.vsmulas.s16.qacc q3, q7, 1
    ee.zero.q q5
    ee.orq q2, q0, q0
    ee.srcmb.s16.qacc q1, a13, 0
    ee.vzip.8 q4, q5
    ee.orq q3, q1, q1
    ee.vmul.s16.ld.incp q6, a9, q0, q0, q4
    ee.vunzip.8 q2, q3
    ee.vmul.s16.ld.incp q4, a9, q1, q1, q5
    ee.vst.128.ip q2, a8, 16
    ee.ldqa.s16.128.ip a12, 0
    ee.vmulas.s16.qacc q0, q6
    ee.srcmb.s16.qacc q0, a14, 0
    ee.ldqa.s16.128.ip a12, 0
    ee.vmulas.s16.qacc q1, q4
    ee.srcmb.s16.qacc q1, a14, 0
    nop
    ee.vunzip.8 q0, q1
    ee.vst.128.ip q0, a6, 16
.Llinger_samples:
    addi a3, a3, -1
    bnez a3, .Llinger
    UNMASK(a15)
    retw
    .size ocean_linger, . - ocean_linger

// Sunlight runs straight below the surface. Neighbouring rays that converge
// brighten the water below a crest.
//   ocean_light(call)
#define T_SURFACE 0
#define T_CELLS 4
    .section .rodata
    .balign 4
.Llight_arrays:
    .short O_RAYS, 3, 0, 0
    .short O_RAYS, 3, 0, 3
    .short O_SUN, 3, 0, 0
    .short O_FRAME, 3, PLANES, CARRIED
    .short O_FRAME, 1, PLANES, 9

    .section .text.ocean, "ax", @progbits
    .balign 4
    .global ocean_light
    .type ocean_light, @function
ocean_light:
    entry a1, 48
    l32i a4, a2, O_CHIP
    // The tables come after the samples of half the rows, three bytes for each
    // cell, and what is read past their end.
    l32i a8, a2, O_CELLS
    movi a9, TABLES
    addx2 a8, a8, a8
    addmi a8, a8, 256
    addi a8, a8, 63
    srli a8, a8, 8
    slli a8, a8, 8
    max a8, a8, a9
    s32i a8, a2, O_TABLES
    // Where the light will fall.
    l32i a5, a2, O_TOP
    l32i a13, a2, O_ACROSS
    l32i a11, a2, O_DOWN
    srli a5, a5, 1
    addx2 a13, a13, a13
    mull a6, a5, a13
    srli a11, a11, 1
    addx2 a10, a6, a4
    // Rows of three vectors for each eight cells, and what the last one is
    // read past its end.
    sub a11, a11, a5
    srli a13, a13, 3
    mull a11, a11, a13
    addi a11, a11, 4
    movi a12, 0
    call8 ocean_fill
    l32i a10, a2, O_BEAM
    l32i a11, a2, O_TABLES
    add a11, a11, a4
    addmi a11, a11, BEAMS
    movi a12, 32
    call8 ocean_widen
    // Five samples a ray, shifted by up to seven.
    l32i a7, a2, O_TABLES
    add a7, a7, a4
    MASK(a15)
    ee.zero.q q0
    movi a8, 0
.Llight_places:
    l32i a9, a2, O_KERNEL
    movi a10, 16
    neg a11, a8
    extui a11, a11, 0, 4
    wur.sar_byte a11
    loop a10, .Llight_place
    ee.vld.128.ip q1, a9, 16
    nop
    ee.src.q q2, q0, q1
    ee.src.q q3, q1, q0
    bnez a8, .Llight_shifted
    ee.orq q2, q1, q1
    ee.orq q3, q0, q0
.Llight_shifted:
    ee.vst.128.ip q2, a7, 16
    ee.vst.128.ip q3, a7, 16
.Llight_place:
    addi a8, a8, 2
    bnei a8, 16, .Llight_places
    l32i a9, a2, O_TABLES
    add a9, a9, a4
    AT(a9, a9, C_LIGHT)
    PLACE(a8, .Llight_table)
    SPREAD(5, .Llight_constants)
    UNMASK(a15)

    // Three rays leave each cell.
    l32i a3, a2, O_SURFACE
    addi a3, a3, 4
    s32i a3, a1, T_SURFACE
    movi a4, 7 * 256
    // From the third cell to the fourth from the end.
    l32i a5, a2, O_ACROSS
    addi a5, a5, -5
.Llight_cell:
    s32i a5, a1, T_CELLS
    // The rays only need what is on the chip. Meanwhile the first rows of what
    // they light up are fetched, two rows of an array with each cell.
    l32i a8, a2, O_ACROSS
    addi a8, a8, -5
    sub a5, a8, a5
    movi a9, 5
    quou a8, a5, a9
    l32i a9, a2, O_TOP
    addx2 a3, a8, a9
    addi a3, a3, -2
    TURN_AHEAD(.Llight_arrays, 5, a5, a3, 2)
    l32i a3, a1, T_SURFACE
    l32i a5, a3, 0
    l32i a6, a3, 4
    l32i a7, a3, 8
    l32i a8, a3, 12
    addi a3, a3, 4
    s32i a3, a1, T_SURFACE
    // What the level and the slope go up by from one to the next.
    sub a9, a7, a5
    sub a8, a8, a6
    addx2 a5, a9, a9
    sub a8, a8, a9
    sub a3, a7, a6
    mov a7, a8
    mov a10, a2
    mov a11, a6
    mov a12, a5
    mov a13, a4
    call8 ocean_ray
    movi a8, 21846
    mull a8, a3, a8
    add a5, a5, a7
    addmi a4, a4, 256
    srai a8, a8, 16
    mov a10, a2
    add a11, a6, a8
    mov a12, a5
    mov a13, a4
    call8 ocean_ray
    movi a8, 43692
    mull a8, a3, a8
    add a5, a5, a7
    addmi a4, a4, 256
    srai a8, a8, 16
    mov a10, a2
    add a11, a6, a8
    mov a12, a5
    mov a13, a4
    call8 ocean_ray
    addmi a4, a4, 256
    l32i a5, a1, T_CELLS
    addi a5, a5, -1
    bnez a5, .Llight_cell

    // The two rows above the water may hold an older frame.
    l32i a3, a2, O_TOP
    addi a4, a3, -2
    l32i a11, a2, O_ACROSS
    l32i a6, a2, O_CELLS
    addx2 a11, a11, a11
    mull a5, a4, a11
    l32i a10, a2, O_FRAME
    addx4 a6, a6, a6
    add a10, a10, a5
    addx2 a10, a6, a10
    addmi a10, a10, PLANES
    srli a11, a11, 3
    movi a12, 0
    call8 ocean_fill
.Llight_row:
    l32i a4, a2, O_TICK
    xor a4, a4, a3
    bbsi a4, 0, .Llight_kept
    mov a10, a2
    mov a11, a3
    call8 ocean_renew
.Llight_kept:
    mov a10, a2
    mov a11, a3
    call8 ocean_linger
    ROWS_AHEAD(.Llight_arrays, 5, a3, 5)
    addi a3, a3, 1
    l32i a4, a2, O_DOWN
    blt a3, a4, .Llight_row
    retw
    .size ocean_light, . - ocean_light

#endif
