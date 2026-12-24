// How deep the Ocean's water is, what it carries along and where light falls in
// it, by hand, for the vector units of ocean_chip.h: what water.ts works out for
// the painter after each step, to the bit. The passes run in the order they
// have here and hand things on in `chip`.

#include "ocean_chip.h"
#ifdef OCEAN_ASSEMBLY

#include "ocean_vectors.h"
#include "ocean_water.h"

// Where the fields are in the grid, in bytes.
#define G_DEPTH 16640
#define G_DENSITY 29440
#define G_DRIFT_X 42240
#define G_DRIFT_Y 55040
#define G_SHARE 67840

// What is in `chip`: the depth of each cell, and what is to become of it.
#define DEPTHS 0
#define MARKS 12800
#define SHUT 25600
#define SPARE 25728
#define CONSTANTS 25856

#define CELLS 6400
#define ROW 160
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
    .short O_GRID, 160
    .word 0
    .short O_GRID, 160
    .word G_SHARE
    .short O_GRID, 160
    .word G_DENSITY
    .short O_GRID, 160
    .word G_DEPTH
    .short O_HOLLOW, 160
    .word 0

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
    addx4 a11, a11, a11
    slli a11, a11, 1
    addx4 a8, a8, a8
    slli a8, a8, 5
    add a8, a8, a6
    s32i a11, a1, 0
    s32i a8, a1, 4
    FAR(a10, a8, G_DENSITY)
    movi a12, 0
    call8 ocean_fill
    l32i a11, a1, 0
    l32i a8, a1, 4
    FAR(a10, a8, G_DEPTH)
    movi a12, 0
    call8 ocean_fill
.Ldensities_dry:
    l32i a11, a2, O_CHIP
    AT(a11, a11, CONSTANTS)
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
    addx4 a8, a7, a7
    slli a8, a8, 5
    l32i a9, a2, O_HOLLOW
    add a9, a9, a8
    l32i a10, a2, O_CHIP
    add a10, a10, a8
    addmi a10, a10, MARKS
    add a3, a6, a8
    addmi a4, a3, -256
    addi a4, a4, 96
    AT(a5, a3, ROW)
    FAR(a6, a3, G_SHARE)
    FAR(a8, a3, G_DENSITY)
    movi a2, 79
    sub a2, a2, a7
    FAR(a7, a3, G_DEPTH)
.Ldensities:
    s32i a8, a1, 12
    s32i a9, a1, 16
    s32i a10, a1, 20
    l32i a10, a1, 8
    PLACE(a11, .Ldensities_arrays)
    movi a12, 5
    movi a14, 79
    sub a14, a14, a2
    mov a13, a14
    movi a15, 5
    call8 ocean_ahead
    l32i a11, a1, 8
    l32i a11, a11, O_CHIP
    AT(a11, a11, CONSTANTS)
    l32i a8, a1, 12
    l32i a9, a1, 16
    l32i a10, a1, 20
    movi a13, 14
    movi a14, 2
    MASK(a15)
    addi a3, a3, -16
    movi a12, 10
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
    l32i a5, a2, O_NEAR
    l32i a6, a2, O_FAR
    addx4 a5, a3, a5
    addx4 a6, a3, a6
    l32i a5, a5, 0
    l32i a6, a6, 0
    l32i a7, a2, O_CHIP
    addx4 a3, a3, a3
    slli a3, a3, 5
    addmi a7, a7, MARKS
    add a3, a3, a7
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
    addmi a9, a3, -MARKS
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
    addmi a9, a7, -MARKS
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
    .balign 4
    .global ocean_distances
    .type ocean_distances, @function
ocean_distances:
    entry a1, 64
    l32i a3, a2, O_TOP
    l32i a4, a2, O_CHIP
    addx4 a5, a3, a3
    slli a5, a5, 5
    add a5, a5, a4
    addmi a10, a5, -512
    addmi a10, a10, 256
    addi a10, a10, -64
    movi a11, 20
    movi a12, 0
    call8 ocean_fill
    movi a11, 80
    sub a11, a11, a3
    addx4 a11, a11, a11
    slli a11, a11, 1
    mov a10, a5
    movi a12, DEEP
    call8 ocean_fill
    // Down to where there is only water, but not just that of a crest.
    AT(a6, a4, SHUT)
    mov a7, a3
    movi a5, 1
.Ldistances_down:
    movi a8, 79
    bge a7, a8, .Ldistances_sunk
    bnez a5, .Ldistances_try
    movi a8, 41
    bge a7, a8, .Ldistances_sunk
.Ldistances_try:
    mov a10, a2
    mov a11, a7
    movi a12, -ROW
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
    movi a12, ROW
    call8 ocean_open
    j .Ldistances_sunk

.Ldistances_found:
    s32i a2, a1, D_CALL
    movi a14, 79
    sub a14, a14, a3
    s32i a14, a1, D_ROWS
    AT(a13, a4, CONSTANTS)
    AT(a2, a4, SPARE)
    PLACE(a8, .Ldistances_table)
    mov a9, a13
    MASK(a15)
    SPREAD(3, .Ldistances_constants)
    // Sideways first, as far as three cells. A pocket that has just grown wide
    // lights up over a few steps, so there it counts how deep it lay.
    addx4 a3, a3, a3
    slli a3, a3, 5
    add a3, a3, a4
    AT(a4, a3, MARKS)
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
    movi a12, 10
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
    addx4 a3, a3, a3
    slli a3, a3, 5
    add a3, a3, a4
    AT(a5, a3, MARKS)
    addmi a6, a3, -256
    addi a7, a6, 96 + 2
    addi a6, a6, 96 - 2
.Ldistances_rows:
    MASK(a15)
    addi a12, a13, 16
    ee.vld.128.ip q7, a12, 16
    ee.vld.128.ip q6, a12, 0
    movi a12, 10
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
    FAR(a9, a8, G_DEPTH + 78 * ROW)
    addmi a3, a3, -256
    addi a3, a3, 96
    MASK(a15)
    movi a12, 20
    loop a12, .Ldistances_deepest
    ee.vld.128.ip q0, a3, 16
    nop
    ee.vst.128.ip q0, a9, 16
.Ldistances_deepest:
    UNMASK(a15)
    addmi a3, a3, -512
    addi a3, a3, 32
    addmi a9, a9, -512
    addi a9, a9, 32
    l32i a14, a1, D_ROWS
    addi a14, a14, -1
    beqz a14, .Ldistances_end
.Ldistances_up:
    // Row j at a3, from the one below it.
    AT(a6, a3, ROW)
    addi a7, a6, 2
    addi a6, a6, -2
    mov a5, a3
    MASK(a15)
    addi a12, a13, 16
    ee.vld.128.ip q7, a12, 16
    ee.vld.128.ip q6, a12, 0
    movi a12, 10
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
    addmi a3, a3, -256
    addi a3, a3, -64
    addmi a9, a9, -256
    addi a9, a9, -64
    addi a14, a14, -1
    bnez a14, .Ldistances_up
.Ldistances_end:
    retw
    .size ocean_distances, . - ocean_distances

// What the patterns need, a row at a time: tables of words after the depths, and
// what is worked out for one row.
#define STEEPS 12800
#define KEEPS 19456
#define ROW_LEAN 19968
#define ROW_SHEAR 20128
#define ROW_DOWN 20288
#define ROW_ASIDE 20448
#define ROW_STEEP 20608
#define ROW_FAR_X 20768
#define ROW_FAR_Y 20928
#define ROW_KEEP 21088

// Where the planes of a frame are, and how large.
#define PLANES 256
#define PLANE 6400
#define CARRIED 10

    .section .rodata
    .balign 4
.Lfields_table:
    .short -32767, 127, -127, 48, 116, 11, 30
    .balign 4
.Lfields_more:
    .short 109, 0x8080, 11, 7, 2, 255, -101, 35, 128
    .balign 4
    .section .text.ocean, "ax", @progbits
#define C_LOW (CONSTANTS + 0)
#define C_FAR (CONSTANTS + 16)
#define C_DEEP (CONSTANTS + 80)
#define C_WEAR (CONSTANTS + 112)
#define C_ROW (CONSTANTS + 128)
#define C_FLIP (CONSTANTS + 144)
#define C_CHURN (CONSTANTS + 160)
#define C_BELOW (CONSTANTS + 224)
#define C_TRACK (CONSTANTS + 256)

// How much air is in each cell, of what water there is.
//   ocean_measure_gas(call)
    .section .rodata
    .balign 4
.Lgas_arrays:
    .short O_AIR, 320
    .word 0
    .short O_GAS, 160
    .word 0
    .short O_GRID, 160
    .word 0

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
    addx4 a4, a3, a3
    slli a4, a4, 5
    l32i a5, a2, O_GAS
    l32i a9, a2, O_GRID
    l32i a8, a2, O_AIR
    add a5, a5, a4
    add a9, a9, a4
    addx2 a8, a4, a8
    movi a10, 40
    mov a11, a5
    loop a10, .Lgas_clear
    s32i a15, a11, 0
    addi a11, a11, 4
.Lgas_clear:
    beqz a7, .Lgas_next
    movi a10, 20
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
    movi a4, 79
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
    addx4 a4, a3, a3
    slli a3, a4, 5
    slli a4, a4, 4
    s32i a4, a1, F_NARROW
    l32i a15, a2, O_CHIP
    l32i a7, a2, O_GRID
    add a6, a15, a3
    add a7, a7, a3
    s32i a7, a1, F_GRID

    // The slope of the depth and the shear between the cells on either side...
    addi a8, a6, -2
    addi a9, a6, 2
    FAR(a10, a7, G_DRIFT_Y - 2)
    addi a11, a10, 4
    AT(a12, a15, ROW_LEAN)
    AT(a13, a15, ROW_SHEAR)
    AT(a14, a15, C_LOW)
    MASK(a5)
    s32i a5, a1, F_PS
    ee.vld.128.ip q7, a14, 0
    movi a5, 10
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
    AT(a8, a6, 160)
    addi a9, a8, -128
    addi a9, a9, -128
    addi a9, a9, -64
    FAR(a10, a7, G_DRIFT_X + 160)
    addmi a11, a10, -256
    addi a11, a11, -64
    AT(a12, a15, ROW_DOWN)
    AT(a13, a15, ROW_ASIDE)
    movi a5, 10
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
    movi a5, 10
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
    FAR(a10, a7, along); \
    AT(a11, a15, ROW_STEEP); \
    movi a5, 10; \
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
    SHIFT(ROW_LEAN, ROW_SHEAR, G_DRIFT_X, .Lfield_far_x)
    SHIFT(ROW_DOWN, ROW_ASIDE, G_DRIFT_Y, .Lfield_far_y)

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
    movi a5, 10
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
    movi a5, 5; \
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
    FAR(a9, a14, 5 * PLANE)
    PACK(a9, .Lfield_pack_x, FLIP)
    FAR(a9, a14, 7 * PLANE)
    PACK(a9, .Lfield_pack_y, FLIP)
    l32i a8, a2, O_GAS
    add a8, a8, a3
    mov a9, a14
    PACK(a9, .Lfield_gas, PLAIN)
    FAR(a8, a7, G_DENSITY)
    FAR(a9, a14, 6 * PLANE)
    PACK(a9, .Lfield_density, PLAIN)

    // How churned it is.
    AT(a8, a15, ROW_FAR_X)
    AT(a9, a15, ROW_FAR_Y)
    l32i a10, a2, O_GAS
    add a10, a10, a3
    FAR(a11, a14, 8 * PLANE)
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
    movi a5, 5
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
    FAR(a11, a14, 9 * PLANE)
    movi a12, 7
    ee.zero.q q4
    movi a5, 5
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
    FAR(a9, a14, ((n) + 1) * PLANE); \
    FAR(a10, a7, along); \
    AT(a13, a15, ROW_KEEP); \
    movi a5, 5; \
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
    FOLLOW(0, G_DRIFT_X, .Lfield_follow_0)
    AT(a8, a8, PLANE - 80)
    FOLLOW(1, G_DRIFT_Y, .Lfield_follow_1)
    AT(a8, a8, PLANE - 80)
    FOLLOW(2, G_DRIFT_X, .Lfield_follow_2)
    AT(a8, a8, PLANE - 80)
    FOLLOW(3, G_DRIFT_Y, .Lfield_follow_3)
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
    addx4 a5, a3, a5
    addx4 a7, a7, a7
    slli a7, a7, 4
    addi a9, a7, -128
    addi a9, a9, -32
    AT(a8, a8, PLANES)
    movi a15, PLANE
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
    .short O_GRID, 160
    .word G_DRIFT_X
    .short O_FRAME, 80
    .word PLANES + 0 * PLANE
    .short O_FRAME, 80
    .word PLANES + 1 * PLANE
    .short O_FRAME, 80
    .word PLANES + 2 * PLANE
    .short O_GRID, 160
    .word G_DRIFT_Y
    .short O_FRAME, 80
    .word PLANES + 3 * PLANE
    .short O_FRAME, 80
    .word PLANES + 4 * PLANE
    .short O_FRAME, 80
    .word PLANES + 5 * PLANE
    .short O_GRID, 160
    .word G_DENSITY
    .short O_FRAME, 80
    .word PLANES + 6 * PLANE
    .short O_FRAME, 80
    .word PLANES + 7 * PLANE
    .short O_FRAME, 80
    .word PLANES + 8 * PLANE
    .short O_GAS, 160
    .word 0
    .short O_FRAME, 80
    .word PLANES + 9 * PLANE
    .short O_TRACKS, 80
    .word 0 * PLANE
    .short O_TRACKS, 80
    .word 1 * PLANE
    .short O_TRACKS, 80
    .word 2 * PLANE
    .short O_TRACKS, 80
    .word 3 * PLANE

    .section .text.ocean, "ax", @progbits
    .balign 4
    .global ocean_fields
    .type ocean_fields, @function
ocean_fields:
    entry a1, 48
    l32i a15, a2, O_CHIP
    l32i a10, a2, O_STEEP
    addmi a11, a15, STEEPS
    // As deep as it goes, and no further: 1600.
    movi a12, 201
    call8 ocean_widen
    // How much of a pattern lasts in a step, by how fast it wears down, from 9 on
    // and in 1/4096.
    l32i a15, a2, O_CHIP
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
    AT(a9, a15, CONSTANTS)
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
    addx4 a4, a3, a3
    slli a4, a4, 4
    l32i a5, a2, O_FRAME
    add a5, a5, a4
    addi a5, a5, PLANES - 160
    movi a7, CARRIED
.Lfields_above:
    mov a10, a5
    movi a11, 10
    movi a12, 0
    call8 ocean_fill
    addmi a5, a5, PLANE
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
    movi a5, 79
    addx4 a12, a3, a3
    slli a12, a12, 4
    blt a3, a5, .Lfields_known
    movi a12, CELLS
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
// samples, and how much light comes down to each depth.
#define SHAFTS 0
#define SHAFT 480
#define KERNELS 20480
#define BEAMS 24576
#define ROW_BEAM 25600
#define SAMPLES 25856
#define C_LIGHT 26112
#define WIDE 240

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
    movi a10, 80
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
    movi a13, 60160 - 768
    add a12, a5, a12
    bltu a13, a12, .Lray_end
    movi a14, 81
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
    slli a9, a6, 4
    sub a9, a9, a6
    l32i a10, a2, O_CHIP
    slli a9, a9, 5
    add a6, a9, a10
    addmi a7, a10, KERNELS
    movi a12, 127 * 32
    movi a13, SHAFT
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
    srli a5, a3, 1
    slli a6, a5, 4
    sub a6, a6, a5
    slli a6, a6, 5
    add a6, a6, a4
    AT(a7, a4, SAMPLES)
    AT(a8, a4, C_LIGHT)
    ssai 3
    MASK(a15)
    ee.vld.128.ip q5, a8, 16
    ee.vld.128.ip q6, a8, 16
    ee.vld.128.ip q7, a8, 16
    movi a9, 16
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
    slli a6, a3, 8
    slli a8, a3, 4
    sub a6, a6, a8
    add a5, a5, a6
    movi a9, 20
    loop a9, .Lrenew_parts
#define PART(n) \
    l8ui a10, a7, (n) * 3; \
    l8ui a11, a7, (n) * 3 + 1; \
    l8ui a12, a7, (n) * 3 + 2; \
    s8i a10, a5, (n); \
    s8i a11, a5, (n) + 80; \
    s8i a12, a5, (n) + 160
    PART(0)
    PART(1)
    PART(2)
    PART(3)
    addi a7, a7, 12
    addi a5, a5, 4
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
    addx4 a5, a3, a3
    slli a5, a5, 4
    l32i a6, a2, O_FRAME
    add a6, a6, a5
    FAR(a7, a6, PLANES + 9 * PLANE)
    addmi a8, a4, BEAMS
    addmi a9, a4, ROW_BEAM
    MASK(a15)
    movi a10, 5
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
    add a7, a7, a5
    FAR(a8, a7, 19200)
    l32i a10, a2, O_SUN
    add a10, a10, a5
    slli a5, a3, 5
    addx4 a5, a5, a5
    add a6, a6, a5
    addmi a6, a6, 32512
    addmi a6, a6, PLANES + CARRIED * PLANE - 32512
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
    movi a5, 5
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
    .short O_RAYS, 240
    .word 0
    .short O_RAYS, 240
    .word 19200
    .short O_SUN, 240
    .word 0
    .short O_FRAME, 240
    .word PLANES + CARRIED * PLANE
    .short O_FRAME, 80
    .word PLANES + 9 * PLANE

    .section .text.ocean, "ax", @progbits
    .balign 4
    .global ocean_light
    .type ocean_light, @function
ocean_light:
    entry a1, 48
    l32i a4, a2, O_CHIP
    // Where the light will fall.
    l32i a5, a2, O_TOP
    srli a5, a5, 1
    slli a6, a5, 4
    sub a6, a6, a5
    slli a6, a6, 5
    add a10, a6, a4
    // Rows of 30 vectors, and what the last one is read past its end.
    movi a11, 40
    sub a11, a11, a5
    slli a13, a11, 5
    slli a11, a11, 1
    sub a11, a13, a11
    addi a11, a11, 4
    movi a12, 0
    call8 ocean_fill
    l32i a10, a2, O_BEAM
    addmi a11, a4, BEAMS
    movi a12, 32
    call8 ocean_widen
    // Five samples a ray, shifted by up to seven.
    addmi a7, a4, KERNELS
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
    AT(a9, a4, C_LIGHT)
    PLACE(a8, .Llight_table)
    SPREAD(5, .Llight_constants)
    UNMASK(a15)

    // Three rays leave each cell.
    l32i a3, a2, O_SURFACE
    addi a3, a3, 4
    s32i a3, a1, T_SURFACE
    movi a4, 7 * 256
    movi a5, 75
.Llight_cell:
    s32i a5, a1, T_CELLS
    // The rays only need what is on the chip. Meanwhile the first rows of what
    // they light up are fetched, two rows of an array with each cell.
    movi a8, 75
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
    slli a5, a4, 8
    slli a6, a4, 4
    sub a5, a5, a6
    l32i a10, a2, O_FRAME
    add a10, a10, a5
    addmi a10, a10, 32512
    addmi a10, a10, PLANES + CARRIED * PLANE - 32512
    movi a11, 30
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
    movi a4, 80
    blt a3, a4, .Llight_row
    retw
    .size ocean_light, . - ocean_light

#endif
