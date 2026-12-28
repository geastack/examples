// The Ocean's water, by hand, for the vector units of ocean_chip.h: what a step
// of water.ts does to the particles and the cells, and what the painter needs to
// know of them, to the bit.
//
// `chip` is the only memory of any size that needs no waiting for. It holds, in
// turn, what the particles leave at the faces across one direction, the
// pressures, and what the faces gain.

#include "ocean_chip.h"
#ifdef OCEAN_ASSEMBLY

#include "ocean_vectors.h"
#include "ocean_water.h"

    .section .text.ocean, "ax", @progbits
    .literal_position

// Clears `lines` times 64 bytes from `at` on.
//   ocean_clear(at, lines)
    .balign 4
    .type ocean_clear, @function
ocean_clear:
    entry a1, 32
    MASK(a15)
    ee.zero.q q0
    loopnez a3, .Lclear
    ee.vst.128.ip q0, a2, 16
    ee.vst.128.ip q0, a2, 16
    ee.vst.128.ip q0, a2, 16
    ee.vst.128.ip q0, a2, 16
.Lclear:
    UNMASK(a15)
    retw
    .size ocean_clear, . - ocean_clear

// Adds four words to the four cells around particle `n` of eight, the addition
// itself being the other argument. The lanes of q6 say which cell is the upper left one.
#define LEAVE(n, ...) \
    ee.ldxq.32 q7, q6, a5, 0, n; \
    ee.ldxq.32 q7, q6, a8, 1, n; \
    ee.ldxq.32 q7, q6, a9, 2, n; \
    ee.ldxq.32 q7, q6, a10, 3, n; \
    __VA_ARGS__; \
    ee.stxq.32 q7, q6, a5, 0, n; \
    ee.stxq.32 q7, q6, a8, 1, n; \
    ee.stxq.32 q7, q6, a9, 2, n; \
    ee.stxq.32 q7, q6, a10, 3, n

// Turns what eight particles leave to the first, right, lower and last cell each
// (q0 q1, q2 q4, q3 q6, q5 q7) into the four words of each particle: q0, q2, q3,
// q5, q1, q4, q6, q7.
#define TURN \
    ee.vzip.32 q0, q3; \
    ee.vzip.32 q2, q5; \
    ee.vzip.32 q1, q6; \
    ee.vzip.32 q4, q7; \
    ee.vzip.32 q0, q2; \
    ee.vzip.32 q3, q5; \
    ee.vzip.32 q1, q4; \
    ee.vzip.32 q6, q7

    .section .rodata
    .balign 4
// Positions count from the middle and the grid from its corner, which is past 16
// bits. So the cells are counted from 64 rows and columns further on, by adding
// 2^15 less. The zeros follow the grid: where the middle is across and down, the
// cells of a row, and 64 rows and 64 cells.
.Lscatter_table:
    .short 0, 0, 8, 56, 1, -64, 0, 0, 8191, 64, 16, 0
#define T_X 0
#define T_Y 2
#define T_ACROSS 12
#define T_PAST 14
#define T_AGAIN 22
#define T_SHORTS 12
    .balign 4
    .section .text.ocean, "ax", @progbits

// Adds what `groups` times eight particles leave to the cells. `table` is
// `.Lscatter_table` with its zeros filled in.
//   ocean_leave(x, y, speed, cells, groups, table)
    .balign 4
    .type ocean_leave, @function
ocean_leave:
    entry a1, 240
    mov a8, a7
    addi a7, a1, 48
    mov a9, a7
    mov a15, a6
    movi a11, 5
    // Where the particles of the next block are, then how far down, then what
    // they do: a third of the block goes by in the time each takes. Only a full
    // block has one after it. The last group is on the stack, and the chip stops
    // when it is told to fetch from there.
    bnei a15, 32, .Lleave_start
    slli a13, a15, 4
    add a13, a13, a2
    AHEAD_NEXT(a13, 9, a14, a12, .Lleave_first)
.Lleave_start:
    MASK(a6)
    SPREAD(11, .Lleave_constants)
    ssai 6
    // The cell beside, the one below, and the one beside that.
    l16ui a9, a8, 0
    addi a8, a5, 4
    addx4 a9, a9, a5
    addi a10, a9, 4
.Lleave:
    mov a14, a7
    ee.vld.128.ip q0, a2, 16
    ee.vld.128.ip q1, a3, 16
    ee.vld.128.ip q2, a14, 16
    ee.vld.128.ip q3, a14, 16
    ee.vadds.s16.ld.incp q4, a14, q0, q0, q2
    ee.vadds.s16.ld.incp q5, a14, q1, q1, q3
    ee.vmul.s16.ld.incp q6, a14, q0, q0, q4
    ee.vmul.s16.ld.incp q7, a14, q1, q1, q4
    // Eighths of a cell, times eight, to the right and down.
    ee.andq q2, q0, q5
    ee.andq q3, q1, q5
    ee.andq q1, q1, q7
    ee.vmul.s16.ld.incp q5, a14, q0, q0, q6
    ee.vld.128.ip q6, a14, 16
    ee.vmul.s16.ld.incp q4, a14, q1, q1, q5
    ee.vadds.s16 q0, q0, q6
    ee.vadds.s16.ld.incp q6, a14, q1, q1, q0
    ee.vmul.s16 q5, q2, q3
    mov a12, a1
    ee.andq q1, q1, q4
    // The weights: ahead, below and first of all. The last one is there.
    ee.vsubs.s16 q0, q6, q2
    ee.vst.128.ip q1, a12, 16
    ee.vsubs.s16 q2, q2, q5
    ee.vsubs.s16 q3, q3, q5
    ee.vld.128.ip q7, a4, 16
    ee.vsubs.s16 q0, q0, q3
    ee.ldqa.s16.128.ip a14, 0
    ee.vmulas.s16.qacc q0, q7
    ee.srcmb.s16.qacc q1, a11, 0
    ee.ldqa.s16.128.ip a14, 0
    ee.vmulas.s16.qacc q2, q7
    ee.vzip.16 q0, q1
    ee.srcmb.s16.qacc q4, a11, 0
    ee.ldqa.s16.128.ip a14, 0
    ee.vmulas.s16.qacc q3, q7
    ee.vzip.16 q2, q4
    ee.srcmb.s16.qacc q6, a11, 0
    ee.ldqa.s16.128.ip a14, 0
    ee.vmulas.s16.qacc q5, q7
    ee.vzip.16 q3, q6
    ee.srcmb.s16.qacc q7, a11, 0
    addi a15, a15, -1
    ee.vzip.16 q5, q7
    // Weight in the lower half of a word, momentum in the upper one.
    TURN
    ee.vst.128.ip q6, a12, 16
    ee.vst.128.ip q7, a12, -32
    extui a13, a15, 0, 2
    ee.vld.128.ip q6, a12, 16
    LEAVE(0, ee.vadds.s32 q7, q7, q0)
    LEAVE(1, ee.vadds.s32 q7, q7, q2)
    LEAVE(2, ee.vadds.s32 q7, q7, q3)
    LEAVE(3, ee.vadds.s32 q7, q7, q5)
    LEAVE(4, ee.vadds.s32.ld.incp q0, a12, q7, q7, q1)
    LEAVE(5, ee.vadds.s32.ld.incp q2, a12, q7, q7, q4)
    LEAVE(6, ee.vadds.s32 q7, q7, q0)
    LEAVE(7, ee.vadds.s32 q7, q7, q2)
    bnez a13, .Lleave
    // What waits outside may come in.
    UNMASK(a6)
    beqz a15, .Lleft
    addi a13, a15, -20
    beqz a13, .Lleave_down
    bnei a15, 8, .Lleave_busy
    mov a13, a4
    j .Lleave_ahead
.Lleave_down:
    mov a13, a3
.Lleave_ahead:
    slli a14, a15, 4
    add a13, a13, a14
    AHEAD(a13, 9, a14, a12, .Lleave_busy)
    MASK(a6)
    j .Lleave
.Lleft:
    retw
    .size ocean_leave, . - ocean_leave

    .section .rodata
    .balign 4
.Lfaces:
    .short 2047, 1, 2048
.Lfaces_later:
    .short 255, 9, 256
    .balign 4
    .section .text.ocean, "ax", @progbits

// Turns what the particles left into velocities, a group of cells at a time:
// the momentum by the weight, and a force where there is any water. `more` is
// what else goes on top.
#define FACE(more) \
    mov a14, a7; \
    ee.vld.128.ip q0, a3, 16; \
    ee.vld.128.ip q1, a3, 16; \
    ee.vld.128.ip q7, a14, 16; \
    ee.vunzip.16 q0, q1; \
    ee.vld.128.ip q6, a14, 16; \
    ee.andq q2, q0, q7; \
    ee.andq q4, q0, q6; \
    ee.vmul.s16 q3, q2, q6; \
    ee.vcmp.eq.s16 q4, q4, q6; \
    GATHER(q5, q6, q3, a8); \
    ee.ldqa.s16.128.ip a14, 16; \
    ee.vunzip.16 q5, q6; \
    ee.zero.q q2; \
    ee.xorq q6, q6, q5; \
    ee.andq q6, q6, q4; \
    ee.xorq q5, q5, q6; \
    ee.vcmp.gt.s16 q0, q0, q2; \
    ee.vmulas.s16.qacc.ld.ip q7, a14, 16, q1, q5; \
    ee.vld.128.ip q6, a14, 16; \
    ee.srcmb.s16.qacc q1, a11, 0; \
    ee.ldqa.s16.128.ip a14, 16; \
    ee.vmulas.s16.qacc q1, q7; \
    ee.andq q6, q6, q0; \
    ee.vadds.s16 q1, q1, q6; \
    ee.srcmb.s16.qacc q3, a12, 0; \
    more \
    ee.vst.128.ip q1, a4, 16; \
    ee.vst.128.ip q3, a5, 16

#define SHOVED \
    ee.vld.128.ip q6, a10, 16; \
    ee.andq q6, q6, q0; \
    ee.vadds.s16 q1, q1, q6;

// The velocities of the faces across one direction, and the water in each cell:
// half of it is known after the first direction.
//   ocean_faces(call, down)
    .balign 4
    .type ocean_faces, @function
ocean_faces:
    entry a1, 384
    // 2047, 1, 2048, how much lasts, the force and 255 at 160; 9 and 256 after
    // that. What the glass adds to a row comes first of all.
    movi a11, 160
    add a7, a1, a11
    PLACE(a8, .Lfaces)
    MASK(a15)
    mov a9, a7
    SPREAD(3, .Lfaces_constants)
    addi a8, a2, O_KEEP
    ee.vldbc.16.ip q0, a8, 0
    ee.vst.128.ip q0, a9, 16
    addi a8, a2, O_FORCE_U
    addx4 a8, a3, a8
    ee.vldbc.16.ip q0, a8, 0
    ee.vst.128.ip q0, a9, 16
    PLACE(a8, .Lfaces_later)
    SPREAD(3, .Lfaces_rest)
    UNMASK(a15)
    s32i a3, a1, 288
    // Nothing reads the rows above, but particles do read the shut faces around
    // the glass, so the outermost rows are turned into velocities as well.
    l32i a13, a2, O_TOP
    movi a9, 2
    max a13, a13, a9
    addi a13, a13, -1
    s32i a13, a1, 292
    ROWS(a9, a13)
    addi a8, a2, O_FACE_U
    addx4 a8, a3, a8
    l32i a4, a8, 0
    l32i a5, a8, (O_BASE_U - O_FACE_U)
    l32i a3, a2, O_CHIP
    add a4, a4, a9
    add a5, a5, a9
    addx2 a3, a9, a3
    movi a11, 12
    movi a12, 9
.Lfaces_row:
    // Every four rows the four after the next, in one array and then the other.
    extui a9, a13, 0, 1
    bnez a9, .Lfaces_busy
    mov a14, a4
    bbsi a13, 1, .Lfaces_ahead
    mov a14, a5
.Lfaces_ahead:
    addmi a14, a14, 768
    AHEAD(a14, 11, a10, a9, .Lfaces_busy)
    l32i a8, a1, 288
    l32i a9, a2, O_SHOVE_TOP
    movi a10, 20
    sub a9, a13, a9
    bnez a8, .Lfaces_plain
    bltu a9, a10, .Lfaces_glass
.Lfaces_plain:
    l32i a8, a2, O_SHARE
    MASK(a15)
    ssai 1
    GROUPS(a9)
    loop a9, .Lfaces_group
    FACE()
.Lfaces_group:
    UNMASK(a15)
    j .Lfaces_shut
.Lfaces_glass:
    // The bezel shoves the water near its surface, towards the middle.
    l32i a10, a2, O_CHORDS
    addx2 a10, a9, a10
    l32i a8, a2, O_RAMP
    l32i a9, a2, O_WIND
    mov a6, a1
    MASK(a15)
    ee.vldbc.16.ip q7, a10, 0
    addi a10, a7, 96
    ee.vld.128.ip q6, a10, 16
    ee.vld.128.ip q5, a10, 0
    GROUPS(a14)
    movi a10, 6
    ee.zero.q q4
    loop a14, .Lfaces_shove
    ee.vld.128.ip q0, a8, 16
    ee.zero.qacc
    ee.vsubs.s16 q0, q7, q0
    ee.vmulas.s16.qacc q0, q6
    ee.vld.128.ip q1, a9, 16
    ee.srcmb.s16.qacc q0, a10, 0
    ee.zero.qacc
    ee.vsubs.s16 q0, q5, q0
    ee.vmax.s16 q0, q0, q4
    ee.vmulas.s16.qacc q0, q1
    movi a14, 8
    ee.srcmb.s16.qacc q0, a14, 0
    nop
    ee.vst.128.ip q0, a6, 16
.Lfaces_shove:
    l32i a8, a2, O_SHARE
    mov a10, a1
    ssai 1
    GROUPS(a9)
    loop a9, .Lfaces_shoved
    FACE(SHOVED)
.Lfaces_shoved:
    UNMASK(a15)
.Lfaces_shut:
    // Nothing passes the outermost faces.
    l32i a8, a1, 288
    bnez a8, .Lfaces_next
    l32i a10, a2, O_ACROSS
    slli a10, a10, 1
    sub a9, a4, a10
    s16i a8, a9, 2
    add a9, a9, a10
    addi a9, a9, -2
    s16i a8, a9, 0
.Lfaces_next:
    addi a13, a13, 1
    l32i a9, a2, O_DOWN
    blt a13, a9, .Lfaces_row

    // The water in the cells, from what is at the faces around them.
    l32i a13, a1, 292
    ROWS(a9, a13)
    l32i a3, a2, O_CHIP
    l32i a6, a2, O_GRID
    addx2 a3, a9, a3
    add a6, a6, a9
    l32i a10, a2, O_DOWN
    sub a13, a10, a13
    l32i a8, a1, 288
    bnez a8, .Lfaces_down
.Lmass_row:
    MASK(a15)
    ee.zero.q q7
    movi a10, 2
    wur.sar_byte a10
    ee.vld.128.ip q0, a3, 16
    ee.vld.128.ip q1, a3, 16
    GROUPS(a10)
    ee.vunzip.16 q0, q1
    loop a10, .Lmass_across
    ee.vld.128.ip q2, a3, 16
    ee.vld.128.ip q3, a3, 16
    nop
    ee.vunzip.16 q2, q3
    ee.src.q q4, q0, q2
    ee.vadds.s16 q4, q0, q4
    ee.orq q0, q2, q2
    ee.vmax.s16 q4, q4, q7
    ee.vst.128.ip q4, a6, 16
.Lmass_across:
    UNMASK(a15)
    addi a3, a3, -32
    addi a13, a13, -1
    bnez a13, .Lmass_row
    retw

.Lfaces_down:
    ssai 2
    addi a5, a7, 16
.Lmass_down_row:
    MASK(a15)
    ee.vld.128.ip q7, a5, 0
    l32i a10, a2, O_ACROSS
    addx4 a4, a10, a3
    srli a10, a10, 3
    loop a10, .Lmass_down
    ee.vld.128.ip q0, a3, 16
    ee.vld.128.ip q1, a3, 16
    ee.vld.128.ip q2, a4, 16
    ee.vld.128.ip q3, a4, 16
    ee.vunzip.16 q0, q1
    ee.vunzip.16 q2, q3
    ee.vld.128.ip q4, a6, 0
    ee.vadds.s16 q0, q0, q2
    ee.vadds.s16 q0, q0, q4
    ee.vmul.s16 q0, q0, q7
    nop
    ee.vst.128.ip q0, a6, 16
.Lmass_down:
    UNMASK(a15)
    addi a13, a13, -1
    bnez a13, .Lmass_down_row
    // The top row, if there is one, and the bottom row let nothing through.
    l32i a4, a2, O_FACE_V
    l32i a8, a1, 292
    MASK(a15)
    ee.zero.q q0
    bnei a8, 1, .Lfaces_bottom
    l32i a10, a2, O_ACROSS
    addx2 a5, a10, a4
    srli a10, a10, 3
    loop a10, .Lfaces_bottom
    ee.vst.128.ip q0, a5, 16
.Lfaces_bottom:
    l32i a10, a2, O_ACROSS
    l32i a5, a2, O_CELLS
    sub a5, a5, a10
    addx2 a5, a5, a4
    srli a10, a10, 3
    loop a10, .Lfaces_end
    ee.vst.128.ip q0, a5, 16
.Lfaces_end:
    UNMASK(a15)
    retw
    .size ocean_faces, . - ocean_faces

// Shares out the foam of `count` particles from `from` on over the cells. Most
// of the water carries none worth showing.
//   ocean_aerate(call, from, count)
    .section .rodata
    .balign 4
.Laerate_table:
    // The zeros follow the grid, as in `.Lscatter_table`.
    .short 23, 0, 0, 8, 56, 1, -64, 0, 0, 8191, 64
    .balign 4
    .section .text.ocean, "ax", @progbits
    .balign 4
    .type ocean_aerate, @function
#define A_CELLS 0
#define A_LATER 16
#define A_FOAM 48
#define A_ROWS 64
#define A_CONSTANTS 80
#define A_VALUE 256
// Puts a8, in every lane, where a9 is, and moves a9 on.
#define A_PUT \
    s16i a8, a1, A_VALUE; \
    addi a10, a1, A_VALUE; \
    ee.vldbc.16.ip q0, a10, 0; \
    ee.vst.128.ip q0, a9, 16
#define AERATE(n, share) \
    l16ui a14, a1, A_FOAM + (n) * 2; \
    l16si a12, a1, A_ROWS + (n) * 2; \
    beqz a14, 1f; \
    srai a12, a12, 4; \
    add a12, a12, a13; \
    s32i a6, a12, 0; \
    LEAVE(n, ee.vadds.s32 q7, q7, share); \
1:
ocean_aerate:
    entry a1, 304
    addi a7, a1, A_CONSTANTS
    PLACE(a8, .Laerate_table)
    mov a9, a7
    MASK(a15)
    SPREAD(11, .Laerate_constants)
    // Half a cell before the middle of the sea, less the cell before the grid.
    addi a9, a7, 16
    l32i a8, a2, O_CENTER_X
    addmi a8, a8, -32768
    addmi a8, a8, -256
    addi a8, a8, 32
    A_PUT
    l32i a8, a2, O_CENTER_Y
    addmi a8, a8, -32768
    addmi a8, a8, -256
    addi a8, a8, 32
    A_PUT
    addi a9, a7, 112
    l32i a8, a2, O_ACROSS
    A_PUT
    slli a8, a8, 6
    addi a8, a8, 64
    A_PUT
    l32i a6, a2, O_ACROSS
    UNMASK(a15)
    l32i a8, a2, O_FOAM
    l32i a11, a2, O_X
    l32i a12, a2, O_Y
    slli a3, a3, 1
    l32i a13, a2, O_FOAMY
    l32i a5, a2, O_AIR
    add a2, a11, a3
    add a11, a8, a3
    add a3, a12, a3
    // Rows are counted from 64 rows further on, sixty-four to a row.
    addmi a13, a13, 256
    addi a8, a5, 4
    addx4 a9, a6, a5
    addi a10, a9, 4
    // The foam of the block after this one.
    addmi a14, a11, 512
    AHEAD(a14, 9, a6, a12, .Laerate_busy)
.Laerate:
    mov a14, a7
    MASK(a15)
    ee.vld.128.ip q0, a14, 16
    ee.vld.128.ip q7, a11, 16
    movi a6, 0
    ee.vcmp.gt.s16 q0, q7, q0
    ee.zero.accx
    ee.vmulas.s16.accx q0, q0
    ee.andq q7, q7, q0
    addi a4, a4, -8
    ee.srs.accx a6, a6, 0
    bnez a6, .Laerate_some
    UNMASK(a15)
    addi a2, a2, 16
    addi a3, a3, 16
    bgei a4, 1, .Laerate
    retw
.Laerate_some:
    ssai 6
    addi a12, a1, A_FOAM
    ee.vld.128.ip q0, a2, 16
    ee.vld.128.ip q1, a3, 16
    ee.vld.128.ip q2, a14, 16
    ee.vst.128.ip q7, a12, 16
    ee.vadds.s16.ld.incp q3, a14, q0, q0, q2
    ee.vadds.s16.ld.incp q4, a14, q1, q1, q3
    ee.vld.128.ip q5, a14, 16
    ee.vmul.s16.ld.incp q6, a14, q0, q0, q4
    ee.vmul.s16.ld.incp q7, a14, q1, q1, q4
    ee.andq q2, q0, q5
    ee.andq q3, q1, q5
    ee.andq q1, q1, q7
    ee.vmul.s16.ld.incp q5, a14, q0, q0, q6
    ee.vst.128.ip q1, a12, -16
    ee.vld.128.ip q6, a14, 16
    ee.vmul.s16.ld.incp q4, a14, q1, q1, q5
    ee.vadds.s16 q0, q0, q6
    ee.vadds.s16.ld.incp q6, a14, q1, q1, q0
    ee.vmul.s16 q5, q2, q3
    ee.andq q1, q1, q4
    ee.vsubs.s16 q0, q6, q2
    ee.vsubs.s16 q2, q2, q5
    ee.vld.128.ip q7, a12, -48
    ee.vsubs.s16 q3, q3, q5
    ee.vst.128.ip q1, a12, 16
    ssai 0
    ee.vsubs.s16 q0, q0, q3
    // Up to 64 times 1023, which has no sign.
    ee.vmul.u16 q2, q2, q7
    ee.vmul.u16 q3, q3, q7
    ee.vmul.u16 q5, q5, q7
    ee.vmul.u16 q0, q0, q7
    movi a6, 1
    ee.zero.q q4
    ee.zero.q q1
    ee.zero.q q6
    ee.zero.q q7
    ee.vzip.16 q0, q1
    ee.vzip.16 q2, q4
    ee.vzip.16 q3, q6
    ee.vzip.16 q5, q7
    TURN
    ee.vst.128.ip q6, a12, 16
    ee.vst.128.ip q7, a12, -32
    ee.vld.128.ip q6, a12, 0
    AERATE(0, q0)
    AERATE(1, q2)
    AERATE(2, q3)
    addi a12, a1, A_LATER
    ee.vld.128.ip q0, a12, 16
    ee.vld.128.ip q2, a12, 0
    AERATE(3, q5)
    AERATE(4, q1)
    AERATE(5, q4)
    AERATE(6, q0)
    AERATE(7, q2)
    UNMASK(a15)
    bgei a4, 1, .Laerate_more
    retw
.Laerate_more:
    j .Laerate
    .size ocean_aerate, . - ocean_aerate

// All that the particles tell the cells.
//   ocean_scatter(call)
#define S_X 0
#define S_Y 16
#define S_SPEED 32
#define S_DOWN 48
#define S_TABLE_U 64
#define S_TABLE_V 96
    .balign 4
    .global ocean_scatter
    .type ocean_scatter, @function
ocean_scatter:
    entry a1, 160
    // The tables for the two directions: the faces across lie half a cell
    // before the middles of the cells.
    PLACE(a8, .Lscatter_table)
    addi a9, a1, S_TABLE_U
    movi a10, T_SHORTS
    loop a10, .Lscatter_tables
    l16ui a11, a8, 0
    addi a8, a8, 2
    s16i a11, a9, 0
    s16i a11, a9, S_TABLE_V - S_TABLE_U
    addi a9, a9, 2
.Lscatter_tables:
    l32i a10, a2, O_CENTER_X
    l32i a11, a2, O_CENTER_Y
    addmi a10, a10, -32768
    addmi a11, a11, -32768
    addi a12, a10, 32
    s16i a12, a1, S_TABLE_U + T_X
    addi a12, a11, 32
    s16i a12, a1, S_TABLE_V + T_Y
    addmi a10, a10, -256
    addmi a11, a11, -256
    addi a10, a10, 32
    addi a11, a11, 32
    s16i a10, a1, S_TABLE_V + T_X
    s16i a11, a1, S_TABLE_U + T_Y
    l32i a10, a2, O_ACROSS
    s16i a10, a1, S_TABLE_U + T_ACROSS
    s16i a10, a1, S_TABLE_V + T_ACROSS
    s16i a10, a1, S_TABLE_U + T_AGAIN
    s16i a10, a1, S_TABLE_V + T_AGAIN
    slli a10, a10, 6
    addi a10, a10, 64
    s16i a10, a1, S_TABLE_U + T_PAST
    s16i a10, a1, S_TABLE_V + T_PAST
    // Only the rows that held foam need clearing.
    l32i a3, a2, O_FOAMY
    l32i a4, a2, O_AIR
    l32i a5, a2, O_DOWN
.Lscatter_clear:
    l32i a6, a3, 0
    beqz a6, .Lscatter_clean
    movi a6, 0
    s32i a6, a3, 0
    mov a10, a4
    GROUPS(a11)
    call8 ocean_clear
.Lscatter_clean:
    addi a3, a3, 4
    l32i a8, a2, O_ACROSS
    addx4 a4, a8, a4
    addi a5, a5, -1
    bnez a5, .Lscatter_clear
    movi a6, 0
.Lscatter_way:
    s32i a6, a1, S_DOWN
    // One row more than there are: the last cells look at the ones after them.
    l32i a8, a2, O_TOP
    movi a9, 2
    max a8, a8, a9
    addi a8, a8, -2
    l32i a12, a2, O_ACROSS
    l32i a11, a2, O_DOWN
    mull a9, a12, a8
    slli a9, a9, 2
    l32i a10, a2, O_CHIP
    add a10, a10, a9
    addi a11, a11, 1
    sub a11, a11, a8
    srli a12, a12, 4
    mull a11, a11, a12
    call8 ocean_clear

    movi a3, 0
.Lscatter_block:
    l32i a5, a2, O_COUNT
    sub a5, a5, a3
    movi a8, 256
    min a5, a5, a8
    srli a14, a5, 3
    beqz a14, .Lscatter_rest
    slli a8, a3, 1
    l32i a10, a2, O_X
    l32i a11, a2, O_Y
    addi a12, a2, O_U
    addx4 a12, a6, a12
    l32i a12, a12, 0
    add a10, a10, a8
    add a11, a11, a8
    add a12, a12, a8
    l32i a13, a2, O_CHIP
    addi a15, a1, S_TABLE_U
    addi a8, a1, S_TABLE_V
    movnez a15, a8, a6
    call8 ocean_leave
.Lscatter_rest:
    // Fewer than eight are left at the end. The rest of the vector stands at the
    // corner of a cell of the last row, and is taken away again.
    extui a7, a5, 0, 3
    beqz a7, .Lscatter_foam
    l32i a8, a2, O_CENTER_X
    l32i a9, a2, O_DOWN
    l32i a10, a2, O_CENTER_Y
    extui a8, a8, 0, 9
    neg a8, a8
    addi a9, a9, -1
    slli a9, a9, 9
    sub a9, a9, a10
    addi a8, a8, -32
    addmi a9, a9, 256
    addi a9, a9, -32
    beqz a6, .Lscatter_place
    addmi a8, a8, 256
    addmi a9, a9, -256
.Lscatter_place:
    movi a10, 0
    mov a11, a1
    movi a12, 8
    loop a12, .Lscatter_blank
    s16i a8, a11, S_X
    s16i a9, a11, S_Y
    s16i a10, a11, S_SPEED
    addi a11, a11, 2
.Lscatter_blank:
    add a8, a3, a5
    sub a8, a8, a7
    slli a8, a8, 1
    l32i a9, a2, O_X
    l32i a10, a2, O_Y
    addi a12, a2, O_U
    addx4 a12, a6, a12
    l32i a12, a12, 0
    add a9, a9, a8
    add a10, a10, a8
    add a12, a12, a8
    mov a11, a1
    loop a7, .Lscatter_last
    l16si a8, a9, 0
    l16si a13, a10, 0
    l16si a14, a12, 0
    s16i a8, a11, S_X
    s16i a13, a11, S_Y
    s16i a14, a11, S_SPEED
    addi a9, a9, 2
    addi a10, a10, 2
    addi a12, a12, 2
    addi a11, a11, 2
.Lscatter_last:
    mov a10, a1
    addi a11, a1, S_Y
    addi a12, a1, S_SPEED
    l32i a13, a2, O_CHIP
    movi a14, 1
    addi a15, a1, S_TABLE_U
    addi a8, a1, S_TABLE_V
    movnez a15, a8, a6
    call8 ocean_leave
    l32i a8, a2, O_CELLS
    l32i a9, a2, O_ACROSS
    l32i a10, a2, O_CENTER_X
    sub a8, a8, a9
    srli a10, a10, 9
    add a8, a8, a10
    l32i a9, a2, O_CHIP
    addx4 a8, a8, a9
    l32i a9, a8, 0
    addi a10, a7, -8
    slli a10, a10, 6
    add a9, a9, a10
    s32i a9, a8, 0
.Lscatter_foam:
    beqz a6, .Lscatter_next
    mov a10, a2
    mov a11, a3
    mov a12, a5
    call8 ocean_aerate
.Lscatter_next:
    add a3, a3, a5
    l32i a8, a2, O_COUNT
    blt a3, a8, .Lscatter_block
    mov a10, a2
    mov a11, a6
    call8 ocean_faces
    addi a6, a6, 1
    blti a6, 2, .Lscatter_way
    retw
    .size ocean_scatter, . - ocean_scatter

// The pressures lie in `chip` by colour, like the squares of a chess board:
// while the red ones change, the black ones around them hold still. A row has
// as many of each. What a cell lacks is kept the same way, and the lowest number there
// means that a cell is no whole one with water in it. Last come the cells that
// the glass cuts, red ones first.
// Each of the four is as many bytes as there are cells.

// One of those: where it is and where the ones to its left and right begin among
// the other colour, how open it is there, above, below and altogether, how much
// it gives way, and 64 times what it lacks.
#define R_AT 0
#define R_SIDE 2
#define R_LEFT 4
#define R_RIGHT 6
#define R_ABOVE 8
#define R_BELOW 10
#define R_OPEN 12
#define R_EASE 14
#define R_LACK 16
#define R_BYTES 20

// Has rows fetched in the background for a pass that goes from row to row
// through several arrays. `list` has them: where the call has the array, how
// many bytes a cell has, and where in the array the first row is: after how
// many bytes, and then how many times as many as there are cells. `turn` counts
// up from call to call, and each time the next of the `count` arrays gets `rows`
// rows, from the one after the next on.
//   ocean_ahead(call, list, count, turn, row, rows)
    .balign 4
    .global ocean_ahead
    .type ocean_ahead, @function
ocean_ahead:
    entry a1, 32
    remu a5, a5, a4
    addx8 a3, a5, a3
    l16ui a4, a3, 0
    l16ui a5, a3, 2
    l16ui a8, a3, 4
    l16ui a9, a3, 6
    l32i a10, a2, O_CELLS
    l32i a11, a2, O_ACROSS
    mull a9, a9, a10
    mull a5, a5, a11
    add a3, a8, a9
    add a4, a4, a2
    l32i a4, a4, 0
    addi a6, a6, 2
    add a3, a3, a4
    l32i a8, a2, O_DOWN
    sub a8, a8, a6
    min a7, a7, a8
    blti a7, 1, .Lahead_done
    mull a6, a6, a5
    mull a7, a7, a5
    add a3, a3, a6
    BEHIND_CACHE(a3, a8, .Lahead_done)
    // All the lines that hold a part of it.
    extui a8, a3, 0, 6
    add a7, a7, a8
    addi a7, a7, 63
    FETCH_COUNT(a7)
    movi a8, FETCHER
.Lahead_wait:
    l32i a9, a8, 0
    bbci a9, 1, .Lahead_wait
    s32i a3, a8, 4
    s32i a7, a8, 8
    movi a9, 1
    s32i a9, a8, 0
.Lahead_done:
    retw
    .size ocean_ahead, . - ocean_ahead

    .section .rodata
    .balign 4
.Lbalance_arrays:
    .short O_GRID, 2, 0, 0
    .short O_FACE_U, 2, 0, 0
    .short O_FACE_V, 2, 0, 0
.Lbalance_table:
    // Water from this weight on; what makes a mark of no water; a whole cell of
    // 128; the lowest lack there is.
    .short 86, -32768, 128, -32767
    .balign 4
    .section .text.ocean, "ax", @progbits

// What is out of balance, and a first guess at the pressures.
//   ocean_balance(call)
#define B_PRESS 0
#define B_MARKS 160
#define B_LACK 320
#define B_COLUMNS 480
#define B_WET 640
#define B_NONE 656
#define B_FAR 672
#define B_LEAST 688
#define B_PUSH 704
#define B_FULL 720
#define B_FACTORS 736
#define B_LOW 768
#define B_HIGH 784
#define B_PS 800
#define B_ROW 804
#define B_RED 808
#define B_BLACK 812
    .balign 4
    .type ocean_balance, @function
ocean_balance:
    entry a1, 848
    AT(a9, a1, B_WET)
    PLACE(a8, .Lbalance_table)
    MASK(a15)
    SPREAD(4, .Lbalance_constants)
    // The weight of the water above is most of the pressure there will be.
    l32i a8, a2, O_FORCE_V
    srai a8, a8, 2
    s16i a8, a9, 0
    ee.vldbc.16.ip q0, a9, 0
    ee.vst.128.ip q0, a9, 16
    addi a8, a2, O_FULL
    ee.vldbc.16.ip q0, a8, 0
    ee.vst.128.ip q0, a9, 16
    // Nothing is above the first row.
    mov a8, a1
    ee.zero.q q0
    movi a10, 10
    loop a10, .Lbalance_blank
    ee.vst.128.ip q0, a8, 16
.Lbalance_blank:
    UNMASK(a15)
    movi a8, 1
    s16i a8, a9, 0
    movi a8, -1
    s16i a8, a9, 2
    l32i a8, a2, O_CROWD
    s16i a8, a9, 4
    AT(a9, a1, B_COLUMNS)
    movi a8, 0
    movi a10, 80
    loop a10, .Lbalance_columns
    s16i a8, a9, 0
    addi a8, a8, 1
    addi a9, a9, 2
.Lbalance_columns:
    l32i a8, a2, O_CHIP
    l32i a9, a2, O_CELLS
    addx4 a9, a9, a8
    addmi a10, a1, 768
    s32i a9, a10, (B_RED - 768)
    l32i a8, a2, O_RIM_ROWS
    l32i a11, a2, O_DOWN
    addx2 a8, a11, a8
    l16ui a8, a8, 0
    addx4 a8, a8, a8
    addx4 a9, a8, a9
    s32i a9, a10, (B_BLACK - 768)
    l32i a7, a2, O_FIRST

.Lbalance_row:
    ROWS_AHEAD(.Lbalance_arrays, 3, a7, 3)
    MASK(a15)
    addmi a8, a1, 768
    s32i a15, a8, (B_PS - 768)
    s32i a7, a8, (B_ROW - 768)
    ROWS(a6, a7)
    l32i a3, a2, O_GRID
    add a3, a3, a6
    l32i a9, a2, O_WHOLE
    addx4 a9, a7, a9
    l16si a10, a9, 0
    addi a10, a10, -1
    s16i a10, a8, (B_LOW - 768)
    l16si a10, a9, 2
    s16i a10, a8, (B_HIGH - 768)
    addi a8, a8, (B_LOW - 768)
    ee.vldbc.16.ip q6, a8, 16
    ee.vldbc.16.ip q7, a8, 0
    // The pressures, and which cells take part in what follows.
    AT(a11, a1, B_WET)
    ee.vld.128.ip q4, a11, 16
    mov a12, a11
    AT(a8, a1, B_PUSH)
    ee.vld.128.ip q5, a8, 0
    mov a8, a1
    AT(a9, a1, B_COLUMNS)
    addi a10, a1, 80
    addi a10, a10, 80
    GROUPS(a13)
    loop a13, .Lbalance_press
    ee.vld.128.ip q0, a3, 16
    ee.vld.128.ip q1, a8, 0
    ee.vld.128.ip q2, a9, 16
    ee.vcmp.gt.s16 q0, q0, q4
    ee.vsubs.s16 q1, q1, q5
    ee.vcmp.gt.s16 q3, q2, q6
    ee.vcmp.gt.s16 q2, q7, q2
    ee.andq q1, q1, q0
    ee.andq q3, q3, q2
    ee.vld.128.ip q2, a12, 0
    ee.andq q3, q3, q0
    ee.vst.128.ip q1, a8, 16
    ee.xorq q3, q3, q2
    ee.vst.128.ip q3, a10, 16
.Lbalance_press:
    // What flows out of each cell, less than comes in.
    l32i a13, a2, O_ACROSS
    slli a13, a13, 1
    sub a3, a3, a13
    addi a4, a3, 0
    addi a3, a3, -16
    add a5, a4, a13
    sub a4, a4, a13
    l32i a8, a2, O_FACE_V
    add a8, a8, a6
    l32i a7, a2, O_FACE_U
    add a7, a7, a6
    add a9, a8, a13
    AT(a14, a1, B_FACTORS)
    ee.vld.128.ip q7, a14, 0
    addi a10, a1, 80
    addi a10, a10, 80
    AT(a11, a1, B_FAR)
    AT(a6, a1, B_LACK)
    movi a12, 14
    movi a13, 2
    GROUPS(a14)
    loop a14, .Lbalance_lack
    ee.vld.128.ip q0, a3, 16
    ee.vld.128.ip q1, a3, 16
    ee.vld.128.ip q2, a3, -16
    wur.sar_byte a12
    ee.src.q q3, q0, q1
    wur.sar_byte a13
    ee.src.q q4, q1, q2
    ee.vld.128.ip q5, a4, 16
    ee.vld.128.ip q6, a5, 16
    ee.vmin.s16 q3, q3, q4
    ee.vmin.s16 q5, q5, q6
    ee.vld.128.ip q4, a11, 48
    ee.vmin.s16 q3, q3, q5
    ee.vld.128.ip q5, a11, -64
    ee.vcmp.gt.s16 q3, q3, q4
    ee.vld.128.ip q4, a11, 32
    ee.vsubs.s16 q1, q1, q5
    ee.zero.qacc
    // Thin water draws in, unless there is air beside it.
    ee.andq q3, q3, q4
    ee.vsmulas.s16.qacc.ld.incp q0, a7, q1, q7, 2
    ee.vld.128.ip q2, a7, 0
    ee.srcmb.s16.qacc q1, a13, 0
    ee.src.q q4, q0, q2
    ee.zero.qacc
    ee.vmax.s16 q1, q1, q3
    ee.vsmulas.s16.qacc.ld.incp q5, a8, q0, q7, 1
    ee.vsmulas.s16.qacc.ld.incp q6, a9, q4, q7, 0
    ee.vsmulas.s16.qacc q5, q7, 1
    ee.vsmulas.s16.qacc.ld.incp q2, a10, q6, q7, 0
    ee.vsmulas.s16.qacc q1, q7, 1
    ee.vld.128.ip q3, a11, -16
    ee.srcmb.s16.qacc q1, a13, 0
    ee.vmax.s16 q1, q1, q3
    ee.vmin.s16 q1, q1, q2
    ee.vst.128.ip q1, a6, 16
.Lbalance_lack:
    addmi a8, a1, 768
    l32i a7, a8, (B_ROW - 768)
    // Cells of this row among those of one colour.
    l32i a6, a2, O_ACROSS
    l32i a13, a2, O_CELLS
    mull a6, a6, a7
    l32i a9, a2, O_CHIP
    add a9, a9, a6
    add a10, a9, a13
    add a11, a10, a13
    add a12, a11, a13
    // The first cell of an even row is black.
    bbsi a7, 0, .Lbalance_odd
    mov a13, a9
    mov a9, a10
    mov a10, a13
    mov a13, a11
    mov a11, a12
    mov a12, a13
.Lbalance_odd:
    mov a13, a1
    AT(a14, a1, B_LACK)
    l32i a3, a2, O_ACROSS
    srli a3, a3, 4
    loop a3, .Lbalance_split
    ee.vld.128.ip q0, a13, 16
    ee.vld.128.ip q1, a13, 16
    ee.vld.128.ip q2, a14, 16
    ee.vld.128.ip q3, a14, 16
    ee.vunzip.16 q0, q1
    ee.vunzip.16 q2, q3
    ee.vst.128.ip q0, a9, 16
    ee.vst.128.ip q1, a10, 16
    ee.vst.128.ip q2, a11, 16
    ee.vst.128.ip q3, a12, 16
.Lbalance_split:
    l32i a15, a8, (B_PS - 768)
    UNMASK(a15)

    // Cells past the glass hold no pressure, whatever is counted in them.
    l32i a5, a2, O_DOWN
    addi a5, a5, -1
    bge a7, a5, .Lbalance_done
    l32i a3, a2, O_SHORE_ROWS
    movi a4, 0
.Lbalance_colour:
    addx2 a8, a7, a3
    l16ui a9, a8, 0
    l16ui a10, a8, 2
    sub a10, a10, a9
    l32i a11, a2, O_SHORE
    addx2 a11, a9, a11
    l32i a8, a2, O_CHIP
    add a8, a8, a4
    movi a13, 0
    loopnez a10, .Lbalance_shore
    l16ui a12, a11, 0
    addi a11, a11, 2
    srli a12, a12, 1
    addx2 a12, a12, a8
    s16i a13, a12, 0
.Lbalance_shore:
    l32i a9, a2, O_DOWN
    l32i a12, a2, O_CELLS
    addx2 a3, a9, a3
    add a4, a4, a12
    add a8, a8, a12
    l32i a9, a2, O_CHIP
    add a9, a9, a12
    beq a8, a9, .Lbalance_colour

    // And those that the glass cuts.
    addmi a10, a1, 768
    l32i a14, a10, (B_RED - 768)
    l32i a3, a2, O_RIM_ROWS
    mov a10, a2
    mov a11, a7
    mov a12, a14
    mov a13, a3
    call8 ocean_measure
    addmi a8, a1, 768
    s32i a10, a8, (B_RED - 768)
    l32i a12, a8, (B_BLACK - 768)
    mov a10, a2
    mov a11, a7
    l32i a13, a2, O_DOWN
    addx2 a13, a13, a3
    call8 ocean_measure
    addmi a8, a1, 768
    s32i a10, a8, (B_BLACK - 768)
    addi a7, a7, 1
    j .Lbalance_row
.Lbalance_done:
    addmi a8, a1, 768
    l32i a9, a8, (B_RED - 768)
    movi a10, O_RED_END
    add a10, a10, a2
    s32i a9, a10, 0
    l32i a9, a8, (B_BLACK - 768)
    s32i a9, a10, 4
    retw
    .size ocean_balance, . - ocean_balance

// Lists the cells of `row` that the glass cuts, those of one colour that hold
// water, at `to`, and returns where the list ends.
//   ocean_measure(call, row, to, rows)
    .balign 4
    .type ocean_measure, @function
ocean_measure:
    entry a1, 48
    addx2 a5, a3, a5
    l16ui a6, a5, 0
    l16ui a5, a5, 2
    bgeu a6, a5, .Lmeasure_none
    l32i a7, a2, O_RIMS
    addx2 a7, a6, a7
    sub a5, a5, a6
    s32i a5, a1, 0
.Lmeasure:
    l16ui a8, a7, 0
    addmi a9, a7, 3584 * 2
    l16si a10, a9, 0
    l32i a11, a2, O_GRID
    addx2 a11, a8, a11
    l16si a11, a11, 0
    bge a10, a11, .Lmeasure_next
    // What it holds too much of.
    l32i a12, a2, O_ROOM
    add a12, a12, a8
    l8ui a12, a12, 0
    l32i a13, a2, O_FULL
    mull a12, a12, a13
    srai a12, a12, 6
    sub a11, a11, a12
    movi a12, 0
    max a11, a11, a12
    l32i a13, a2, O_CROWD
    mull a11, a11, a13
    srai a11, a11, 2
    // And what flows through its faces.
    l32i a12, a2, O_FACE_X
    add a12, a12, a8
    l32i a13, a2, O_FACE_U
    addx2 a13, a8, a13
    l8ui a14, a12, 0
    l16si a15, a13, 0
    mull a14, a14, a15
    l8ui a12, a12, 1
    l16si a15, a13, 2
    mull a12, a12, a15
    sub a10, a12, a14
    l32i a12, a2, O_FACE_Y
    add a12, a12, a8
    l32i a13, a2, O_FACE_V
    addx2 a13, a8, a13
    l8ui a14, a12, 0
    l16si a15, a13, 0
    mull a14, a14, a15
    l32i a15, a2, O_ACROSS
    add a12, a12, a15
    addx2 a13, a15, a13
    l8ui a12, a12, 0
    l16si a15, a13, 0
    mull a12, a12, a15
    sub a10, a10, a14
    add a10, a10, a12
    srai a10, a10, 6
    sub a10, a10, a11
    srai a10, a10, 2
    clamps a10, a10, 15
    slli a10, a10, 6
    s32i a10, a4, R_LACK
    // Its place among those of its colour. The one to the left is the one at the
    // same place among the others, or the one before that.
    srli a9, a8, 1
    slli a9, a9, 1
    s16i a9, a4, R_AT
    extui a8, a8, 0, 1
    addx2 a9, a8, a9
    addi a9, a9, -2
    s16i a9, a4, R_SIDE
    addmi a9, a7, 512 * 2
    l16ui a10, a9, 0
    addmi a9, a9, 512 * 2
    l16ui a11, a9, 0
    addmi a9, a9, 512 * 2
    l16ui a12, a9, 0
    addmi a9, a9, 512 * 2
    l16ui a13, a9, 0
    addmi a9, a9, 512 * 2
    l16ui a14, a9, 0
    addmi a9, a9, 512 * 2
    l16ui a15, a9, 0
    s16i a10, a4, R_LEFT
    s16i a11, a4, R_RIGHT
    s16i a12, a4, R_ABOVE
    s16i a13, a4, R_BELOW
    s16i a14, a4, R_OPEN
    s16i a15, a4, R_EASE
    addi a4, a4, R_BYTES
.Lmeasure_next:
    addi a7, a7, 2
    l32i a5, a1, 0
    addi a5, a5, -1
    s32i a5, a1, 0
    bnez a5, .Lmeasure
.Lmeasure_none:
    mov a2, a4
    retw
    .size ocean_measure, . - ocean_measure

    .section .rodata
    .balign 4
.Lsweep_table:
    .short 1, -4, 28180, 16384, 2, -32768
    .balign 4
    .section .text.ocean, "ax", @progbits

// Eight cells of one colour give way to what is around them. Beside them are
// those of `plain` and, a cell further on, of `low` and `high`, for which the
// next ones are fetched to `more`.
#define SWEEP(plain, low, high, more) \
    ee.ldqa.s16.128.ip a13, 0; \
    ee.vsmulas.s16.qacc.ld.incp q3, a7, plain, q7, 0; \
    ee.src.q.ld.ip more, a8, 16, low, high; \
    ee.vsmulas.s16.qacc.ld.incp q4, a9, low, q7, 0; \
    ee.vsmulas.s16.qacc.ld.incp q5, a10, q3, q7, 1; \
    ee.vsmulas.s16.qacc.ld.incp low, a4, q4, q7, 0; \
    ee.vsmulas.s16.qacc q5, q7, 0; \
    ee.vsmulas.s16.qacc low, q7, 0; \
    ee.vcmp.gt.s16 low, low, q6; \
    ee.srcmb.s16.qacc q4, a11, 0; \
    ee.zero.qacc; \
    ee.andq q4, q4, low; \
    ee.vsmulas.s16.qacc q3, q7, 3; \
    ee.vsmulas.s16.qacc q4, q7, 2; \
    ee.srcmb.s16.qacc q4, a12, 0; \
    ee.vst.128.ip q4, a2, 16

// One colour of the cells from `here` on gives way, the other one holds still.
// `odd` says whether the first row is one where the cells are in odd columns,
// and `across` how many cells a row has, of both colours.
//   ocean_sweep(here, other, lack, rows, odd, across)
    .balign 4
    .type ocean_sweep, @function
ocean_sweep:
    entry a1, 80
    MASK(a15)
    PLACE(a8, .Lsweep_table)
    ee.vldbc.16.ip q0, a8, 0
    l32i a9, a8, 0
    l32i a10, a8, 4
    s32i a9, a1, 0
    s32i a10, a1, 4
    addi a8, a8, 8
    ee.vldbc.16.ip q0, a8, 2
    ee.vldbc.16.ip q6, a8, 0
    addi a13, a1, 16
    ee.vst.128.ip q0, a13, 0
    mov a14, a1
    ee.vld.128.ip q7, a14, 0
    sub a9, a3, a7
    add a10, a3, a7
    mov a8, a3
    // Eights of this colour in a row: two at least, five at most.
    srli a3, a7, 4
    mov a7, a2
    movi a11, 2
    movi a12, 14
    bnez a6, .Lsweep_odd
    addi a8, a8, -16
.Lsweep_even:
    // Beside column 2k are places k - 1 and k of the other colour.
    wur.sar_byte a12
    ee.vld.128.ip q0, a8, 16
    ee.vld.128.ip q1, a8, 16
    SWEEP(q1, q0, q1, q2)
    SWEEP(q2, q1, q2, q0)
    beqi a3, 2, .Lsweep_evened
    SWEEP(q0, q2, q0, q1)
    beqi a3, 3, .Lsweep_evened
    SWEEP(q1, q0, q1, q2)
    beqi a3, 4, .Lsweep_evened
    SWEEP(q2, q1, q2, q0)
.Lsweep_evened:
    addi a5, a5, -1
    addi a8, a8, -16
    beqz a5, .Lsweep_end
.Lsweep_odd:
    // Beside column 2k + 1 are places k and k + 1.
    wur.sar_byte a11
    ee.vld.128.ip q0, a8, 16
    ee.vld.128.ip q1, a8, 16
    SWEEP(q0, q0, q1, q2)
    SWEEP(q1, q1, q2, q0)
    beqi a3, 2, .Lsweep_odded
    SWEEP(q2, q2, q0, q1)
    beqi a3, 3, .Lsweep_odded
    SWEEP(q0, q0, q1, q2)
    beqi a3, 4, .Lsweep_odded
    SWEEP(q1, q1, q2, q0)
.Lsweep_odded:
    addi a5, a5, -1
    addi a8, a8, -48
    // What waits outside may come in: nothing is kept but constants.
    beqz a5, .Lsweep_end
    j .Lsweep_even
.Lsweep_end:
    UNMASK(a15)
    retw
    .size ocean_sweep, . - ocean_sweep

// The same for those that the glass cuts.
//   ocean_sweep_rims(from, end, here, other, across)
    .balign 4
    .type ocean_sweep_rims, @function
ocean_sweep_rims:
    entry a1, 48
    sub a7, a5, a6
    slli a6, a6, 1
    s32i a6, a1, 0
    j .Lrims_check
.Lrims:
    l16ui a8, a2, R_AT
    l16si a9, a2, R_SIDE
    l16si a10, a2, R_LEFT
    add a9, a9, a5
    add a6, a7, a8
    l16si a11, a9, 0
    l16si a12, a9, 2
    l16si a13, a2, R_RIGHT
    mull a10, a10, a11
    l16si a14, a2, R_ABOVE
    mull a12, a12, a13
    l32i a9, a1, 0
    l16si a11, a6, 0
    add a9, a9, a6
    l16si a13, a9, 0
    l16si a15, a2, R_BELOW
    add a10, a10, a12
    mull a11, a11, a14
    mull a13, a13, a15
    add a8, a4, a8
    l16si a9, a8, 0
    add a10, a10, a11
    l16si a12, a2, R_OPEN
    add a10, a10, a13
    l32i a14, a2, R_LACK
    mull a12, a12, a9
    l16ui a15, a2, R_EASE
    add a10, a10, a14
    sub a10, a10, a12
    srai a10, a10, 6
    mull a10, a10, a15
    addi a2, a2, R_BYTES
    srai a10, a10, 10
    add a10, a10, a9
    clamps a10, a10, 15
    s16i a10, a8, 0
.Lrims_check:
    bltu a2, a3, .Lrims
    retw
    .size ocean_sweep_rims, . - ocean_sweep_rims

    .section .rodata
    .balign 4
.Lrelease_table:
    .short 1
    .balign 4
    .section .text.ocean, "ax", @progbits

// What a particle at each face gains is kept in `chip` for all to look up: first
// what goes sideways, two bytes for each cell after as many, then what goes
// down. On the first watch the second is too long to lie behind the first, so
// from row `O_WRAP` on it goes on at the start, 32 KB before, where the
// pressures of rows that are done were. A grid of `GAINS_LONG` cells or more
// would reach pressures there that are not done, and has a longer `chip`
// instead.
#define GAINS_ROUND 32768
#define GAINS_LONG 6500
#define GAINS_NEVER 32767

// The pressures move the water through the faces that are open, and then it is
// known how fast the water in each cell moves, and what each face gained.
//   ocean_release(call)
#define L_ONE 0
#define L_PRESS 16
#define L_ABOVE 192
#define L_PS 368
#define L_DOWN 372
    .section .rodata
    .balign 4
.Lrelease_arrays:
    .short O_FACE_U, 2, 0, 0
    .short O_BASE_U, 2, 0, 0
    .short O_FACE_V, 2, 0, 0
    .short O_BASE_V, 2, 0, 0
    .short O_GRID, 2, 16640, 4
    .short O_GRID, 2, 16640, 6
    .short O_FACE_X, 1, 0, 0
    .short O_FACE_Y, 1, 0, 0

    .section .text.ocean, "ax", @progbits
    .balign 4
    .type ocean_release, @function
ocean_release:
    entry a1, 416
    // The first row to go on at the start: the second one that begins past
    // the 32 KB.
    l32i a8, a2, O_CELLS
    l32i a9, a2, O_ACROSS
    movi a10, GAINS_LONG
    movi a11, GAINS_NEVER
    bge a8, a10, .Lrelease_wrap
    movi a10, GAINS_ROUND
    slli a8, a8, 2
    slli a9, a9, 1
    sub a8, a10, a8
    quou a8, a8, a9
    addi a11, a8, 2
.Lrelease_wrap:
    s32i a11, a2, O_WRAP
    // Each of the two rows of pressures has an empty cell before it.
    MASK(a15)
    ee.zero.q q0
    mov a8, a1
    movi a9, 23
    loop a9, .Lrelease_blank
    ee.vst.128.ip q0, a8, 16
.Lrelease_blank:
    UNMASK(a15)
    movi a8, 1
    s16i a8, a1, L_ONE
    addi a3, a1, L_PRESS
    addmi a4, a1, L_ABOVE - 192 + 256
    addi a4, a4, -64
    l32i a7, a2, O_FIRST
    // Nothing moved in the row above the first one.
    l32i a12, a2, O_CHIP
    addi a9, a7, -1
    ROWS(a8, a9)
    add a8, a8, a12
    l32i a11, a2, O_CELLS
    addx2 a9, a11, a8
    addx4 a10, a11, a8
    l32i a11, a2, O_WRAP
    bge a11, a7, .Lrelease_above
    addmi a10, a10, -GAINS_ROUND
.Lrelease_above:
    MASK(a15)
    ee.zero.q q0
    GROUPS(a11)
    loop a11, .Lrelease_still
    ee.vst.128.ip q0, a9, 16
    ee.vst.128.ip q0, a10, 16
.Lrelease_still:
    UNMASK(a15)
.Lrelease_row:
    ROWS_AHEAD(.Lrelease_arrays, 8, a7, 8)
    MASK(a15)
    s32i a15, a1, L_PS
    ROWS(a8, a7)
    l32i a12, a2, O_CHIP
    l32i a11, a2, O_CELLS
    add a8, a8, a12
    addx4 a10, a11, a8
    l32i a11, a2, O_WRAP
    blt a7, a11, .Lrelease_place
    addmi a10, a10, -GAINS_ROUND
.Lrelease_place:
    s32i a10, a1, L_DOWN
    // The colours, side by side again.
    l32i a5, a2, O_ACROSS
    l32i a9, a2, O_CELLS
    mull a5, a5, a7
    l32i a8, a2, O_CHIP
    add a8, a8, a5
    add a9, a9, a8
    bbsi a7, 0, .Lrelease_odd
    mov a10, a8
    mov a8, a9
    mov a9, a10
.Lrelease_odd:
    addi a10, a3, 16
    l32i a11, a2, O_ACROSS
    srli a11, a11, 4
    loop a11, .Lrelease_join
    ee.vld.128.ip q0, a8, 16
    ee.vld.128.ip q1, a9, 16
    nop
    ee.vzip.16 q0, q1
    ee.vst.128.ip q0, a10, 16
    ee.vst.128.ip q1, a10, 16
.Lrelease_join:
    // Sideways.
    l32i a8, a2, O_FACE_X
    l32i a9, a2, O_FACE_U
    add a8, a8, a5
    addx2 a9, a5, a9
    l32i a13, a2, O_BASE_U
    addx2 a13, a5, a13
    l32i a14, a2, O_CHIP
    addx2 a14, a5, a14
    l32i a11, a2, O_CELLS
    addx2 a14, a11, a14
    mov a10, a3
    movi a12, 14
    wur.sar_byte a12
    movi a12, 4
    ee.vld.128.ip q0, a10, 16
    l32i a11, a2, O_ACROSS
    srli a11, a11, 4
    loop a11, .Lrelease_across
    ee.vld.128.ip q1, a10, 16
    ee.vld.128.ip q2, a10, 16
    ee.src.q q0, q0, q1
    ee.vld.128.ip q3, a8, 16
    ee.vsubs.s16 q0, q1, q0
    ee.src.q q1, q1, q2
    ee.zero.q q4
    ee.vsubs.s16 q1, q2, q1
    ee.vzip.8 q3, q4
    ee.zero.qacc
    ee.vmulas.s16.qacc q0, q3
    ee.vld.128.ip q5, a9, 16
    ee.srcmb.s16.qacc q0, a12, 0
    ee.zero.qacc
    ee.vmulas.s16.qacc q1, q4
    ee.vld.128.ip q6, a9, -16
    ee.vadds.s16 q0, q0, q5
    ee.srcmb.s16.qacc q1, a12, 0
    ee.vld.128.ip q3, a13, 16
    ee.vadds.s16.st.incp q0, a9, q1, q1, q6
    ee.vld.128.ip q4, a13, 16
    ee.vsubs.s16 q3, q0, q3
    ee.vsubs.s16.st.incp q1, a9, q4, q1, q4
    ee.orq q0, q2, q2
    ee.vst.128.ip q3, a14, 16
    ee.vst.128.ip q4, a14, 16
.Lrelease_across:
    // Down.
    l32i a8, a2, O_FACE_Y
    l32i a9, a2, O_FACE_V
    add a8, a8, a5
    addx2 a9, a5, a9
    addi a10, a3, 16
    addi a13, a4, 16
    l32i a14, a2, O_BASE_V
    addx2 a14, a5, a14
    l32i a15, a1, L_DOWN
    l32i a11, a2, O_ACROSS
    srli a11, a11, 4
    loop a11, .Lrelease_down
    ee.vld.128.ip q0, a10, 16
    ee.vld.128.ip q1, a10, 16
    ee.vld.128.ip q2, a13, 16
    ee.vld.128.ip q5, a13, 16
    ee.vld.128.ip q3, a8, 16
    ee.vsubs.s16 q0, q0, q2
    ee.zero.q q4
    ee.vsubs.s16 q1, q1, q5
    ee.vzip.8 q3, q4
    ee.zero.qacc
    ee.vmulas.s16.qacc q0, q3
    ee.vld.128.ip q5, a9, 16
    ee.srcmb.s16.qacc q0, a12, 0
    ee.zero.qacc
    ee.vmulas.s16.qacc q1, q4
    ee.vld.128.ip q6, a9, -16
    ee.vadds.s16 q0, q0, q5
    ee.srcmb.s16.qacc q1, a12, 0
    ee.vld.128.ip q3, a14, 16
    ee.vadds.s16.st.incp q0, a9, q1, q1, q6
    ee.vld.128.ip q4, a14, 16
    ee.vsubs.s16 q3, q0, q3
    ee.vsubs.s16.st.incp q1, a9, q4, q1, q4
    ee.vst.128.ip q3, a15, 16
    ee.vst.128.ip q4, a15, 16
.Lrelease_down:
    // The faces of each cell. The lower ones of this row are not done yet, those
    // of the one above are.
    mov a8, a1
    ee.vldbc.16.ip q7, a8, 0
    movi a12, 2
    wur.sar_byte a12
    movi a12, 1
    l32i a10, a2, O_GRID
    addx2 a11, a5, a10
    // How fast the water in each cell moves is two planes past the depths.
    l32i a10, a2, O_CELLS
    addx4 a10, a10, a11
    addmi a10, a10, 16640
    l32i a14, a2, O_FACE_U
    addx2 a14, a5, a14
    ee.vld.128.ip q0, a14, 0
    GROUPS(a11)
    loop a11, .Lsettle_across
    ee.ldqa.s16.128.ip a14, 16
    ee.vld.128.ip q1, a14, 0
    ee.src.q q0, q0, q1
    ee.vmulas.s16.qacc q0, q7
    ee.orq q0, q1, q1
    ee.srcmb.s16.qacc q2, a12, 0
    nop
    ee.vst.128.ip q2, a10, 16
.Lsettle_across:
    l32i a8, a2, O_FIRST
    beq a7, a8, .Lrelease_first
.Lrelease_last:
    // The row above, a plane further on.
    l32i a11, a2, O_CELLS
    addx2 a10, a11, a10
    l32i a11, a2, O_ACROSS
    slli a11, a11, 1
    sub a10, a10, a11
    sub a10, a10, a11
    sub a9, a9, a11
    sub a8, a9, a11
    GROUPS(a11)
    loop a11, .Lsettle_down
    ee.ldqa.s16.128.ip a8, 16
    ee.vld.128.ip q0, a9, 16
    nop
    ee.vmulas.s16.qacc q0, q7
    ee.srcmb.s16.qacc q2, a12, 0
    nop
    ee.vst.128.ip q2, a10, 16
.Lsettle_down:
.Lrelease_first:
    l32i a15, a1, L_PS
    UNMASK(a15)
    mov a8, a3
    mov a3, a4
    mov a4, a8
    addi a7, a7, 1
    l32i a8, a2, O_DOWN
    blt a7, a8, .Lrelease_row
    bne a7, a8, .Lrelease_end
    // Below the last row nothing was released.
    MASK(a15)
    s32i a15, a1, L_PS
    l32i a9, a2, O_FACE_V
    l32i a11, a2, O_GRID
    l32i a10, a2, O_CELLS
    l32i a8, a2, O_ACROSS
    add a8, a8, a10
    addx2 a9, a8, a9
    addx4 a10, a10, a11
    addmi a10, a10, 16640
    addx2 a10, a8, a10
    j .Lrelease_last
.Lrelease_end:
    // Where the gains go on at the start, for those who look a row further:
    // what lies past the 32 KB.
    l32i a8, a2, O_CHIP
    l32i a10, a2, O_CELLS
    l32i a11, a2, O_WRAP
    l32i a12, a2, O_ACROSS
    movi a9, GAINS_NEVER
    beq a11, a9, .Lrelease_whole
    slli a10, a10, 2
    mull a11, a11, a12
    addx2 a10, a11, a10
    addmi a10, a10, -GAINS_ROUND
    addi a10, a10, 15
    srai a11, a10, 4
    blti a11, 1, .Lrelease_whole
    FAR(a9, a8, GAINS_ROUND)
    MASK(a15)
    loop a11, .Lrelease_round
    ee.vld.128.ip q0, a9, 16
    nop
    ee.vst.128.ip q0, a8, 16
.Lrelease_round:
    UNMASK(a15)
.Lrelease_whole:
    retw
    .size ocean_release, . - ocean_release

// Evens out what flows into the cells and out of them.
//   ocean_solve(call)
    .balign 4
    .global ocean_solve
    .type ocean_solve, @function
#define AHEAD_ROWS 16
ocean_solve:
    entry a1, 32
    l32i a8, a2, O_TOP
    movi a9, 2
    max a8, a8, a9
    addi a3, a8, -1
    movi a8, O_FIRST
    add a8, a8, a2
    s32i a3, a8, 0
    // Rows that the water has left.
    l32i a8, a2, O_EMPTY
    l32i a9, a2, O_ACROSS
    mull a9, a9, a3
    l32i a10, a2, O_GRID
    addx2 a10, a8, a10
    sub a11, a9, a8
    srai a11, a11, 5
    blti a11, 1, .Lsolve_wiped
    call8 ocean_clear
.Lsolve_wiped:
    // Above the first row there is no pressure.
    addi a4, a3, -1
    l32i a8, a2, O_ACROSS
    l32i a5, a2, O_CELLS
    mull a4, a4, a8
    l32i a10, a2, O_CHIP
    add a10, a10, a4
    add a5, a5, a10
    movi a11, 2
    call8 ocean_clear
    mov a10, a5
    movi a11, 2
    call8 ocean_clear
    mov a10, a2
    call8 ocean_balance

    l32i a6, a2, O_CHIP
    l32i a8, a2, O_ACROSS
    add a4, a4, a8
    add a4, a4, a6
    l32i a7, a2, O_SWEEPS
.Lsolve_sweep:
    // The sweeps only need what is on the chip. Meanwhile the first rows of what
    // comes after them are fetched, two arrays to a sweep.
    addi a5, a3, -2
    slli a8, a7, 1
    TURN_AHEAD(.Lrelease_arrays, 8, a8, a5, AHEAD_ROWS)
    // Red cells are in the odd columns of even rows.
    mov a10, a4
    l32i a15, a2, O_CELLS
    l32i a13, a2, O_DOWN
    add a11, a4, a15
    addx2 a12, a15, a4
    addi a13, a13, -1
    sub a13, a13, a3
    addi a14, a3, 1
    extui a14, a14, 0, 1
    l32i a15, a2, O_ACROSS
    call8 ocean_sweep
    slli a8, a7, 1
    addi a8, a8, 1
    TURN_AHEAD(.Lrelease_arrays, 8, a8, a5, AHEAD_ROWS)
    l32i a13, a2, O_CELLS
    addx4 a10, a13, a6
    movi a8, O_RED_END
    add a8, a8, a2
    l32i a11, a8, 0
    mov a12, a6
    add a13, a13, a6
    l32i a14, a2, O_ACROSS
    call8 ocean_sweep_rims
    l32i a15, a2, O_CELLS
    l32i a13, a2, O_DOWN
    add a10, a4, a15
    mov a11, a4
    addx2 a12, a15, a10
    addi a13, a13, -1
    sub a13, a13, a3
    extui a14, a3, 0, 1
    l32i a15, a2, O_ACROSS
    call8 ocean_sweep
    l32i a8, a2, O_RIM_ROWS
    l32i a9, a2, O_DOWN
    l32i a12, a2, O_CELLS
    addx2 a8, a9, a8
    l16ui a8, a8, 0
    addx4 a8, a8, a8
    addx4 a10, a12, a6
    addx4 a10, a8, a10
    movi a8, O_BLACK_END
    add a8, a8, a2
    l32i a11, a8, 0
    add a12, a12, a6
    mov a13, a6
    l32i a14, a2, O_ACROSS
    call8 ocean_sweep_rims
    addi a7, a7, -1
    bnez a7, .Lsolve_sweep
    mov a10, a2
    call8 ocean_release
    retw
    .size ocean_solve, . - ocean_solve

// Finds the surface: in each column, from where it was, since thin spots open
// and close in the depth.
//   ocean_skim(call)
    .balign 4
    .global ocean_skim
    .type ocean_skim, @function
ocean_skim:
    entry a1, 32
    l32i a3, a2, O_SURFACE
    l32i a4, a2, O_BOTTOM
    l32i a5, a2, O_GRID
    l32i a7, a2, O_CALM
    addi a3, a3, 4
    addi a4, a4, 4
    l32i a14, a2, O_ACROSS
    movi a12, 70
    addi a6, a14, -2
    slli a14, a14, 1
.Lskim:
    l32i a8, a4, 0
    l32i a9, a3, 0
    addi a5, a5, 2
    srai a10, a9, 9
    addi a10, a10, 3
    min a10, a10, a8
    mull a11, a10, a14
    add a11, a11, a5
.Lskim_down:
    l16si a13, a11, 0
    blt a12, a13, .Lskim_up
    addi a10, a10, 1
    add a11, a11, a14
    bge a8, a10, .Lskim_down
    slli a9, a8, 9
    j .Lskim_next
.Lskim_up:
    blti a10, 4, .Lskim_found
    sub a11, a11, a14
    addi a10, a10, -1
    l16si a13, a11, 0
    blt a12, a13, .Lskim_up
.Lskim_found:
    addi a10, a10, 1
    slli a10, a10, 9
    sub a10, a10, a9
    mull a10, a10, a7
    srai a10, a10, 8
    add a9, a9, a10
.Lskim_next:
    s32i a9, a3, 0
    addi a3, a3, 4
    addi a4, a4, 4
    addi a6, a6, -1
    bnez a6, .Lskim
    retw
    .size ocean_skim, . - ocean_skim

// The next of the marked particles of a group, the first one being bit 7 of
// `bits`: which one it is, and where in the arrays, from a3 on.
#define NEXT(bits, which, offset) \
    nsau which, bits; \
    movi offset, 128; \
    addi which, which, -24; \
    ssr which; \
    SHIFT_DOWN(offset, offset); \
    xor bits, bits, offset; \
    addx2 offset, which, a3

// The numerals, which stand in the water close to the surface, throw it upwards,
// and what is in the air turns to foam.
//   ocean_splash(call, offset, bits, depths)
    .balign 4
    .type ocean_splash, @function
ocean_splash:
    entry a1, 32
.Lsplash:
    NEXT(a4, a6, a7)
    addx2 a8, a6, a5
    l16si a8, a8, 0
    l32i a9, a2, O_X
    l32i a10, a2, O_Y
    add a9, a9, a7
    add a10, a10, a7
    l16si a9, a9, 0
    l16si a10, a10, 0
    // Three samples for two cells, from the edge of the glass on.
    l32i a12, a2, O_CENTER_X
    l32i a13, a2, O_CENTER_Y
    add a9, a9, a12
    add a10, a10, a13
    movi a13, -683
    add a11, a10, a13
    addx2 a11, a11, a11
    srai a11, a11, 9
    l32i a12, a2, O_WALL_TOP
    l32i a14, a2, O_WALL_ROWS
    sub a11, a11, a12
    bgeu a11, a14, .Lsplash_free
    add a12, a9, a13
    addx2 a12, a12, a12
    srai a12, a12, 9
    slli a11, a11, 8
    l32i a13, a2, O_WALL
    add a11, a11, a12
    add a11, a11, a13
    l8ui a12, a11, 0
    movi a13, 129
    blt a12, a13, .Lsplash_free
    addi a11, a11, -2
    l8ui a12, a11, 4
    l8ui a13, a11, 0
    l32i a6, a2, O_U
    sub a12, a12, a13
    add a6, a6, a7
    l16si a13, a6, 0
    mull a12, a12, a13
    blti a12, 1, .Lsplash_free
    // It runs into the numeral.
    l32i a11, a2, O_V
    mull a15, a13, a13
    add a11, a11, a7
    l16si a14, a11, 0
    abs a12, a13
    addx2 a13, a13, a13
    slli a13, a13, 2
    neg a13, a13
    srai a13, a13, 6
    s16i a13, a6, 0
    movi a13, 37
    mull a12, a12, a13
    mull a13, a14, a14
    srai a12, a12, 6
    sub a14, a14, a12
    s16i a14, a11, 0
    add a15, a15, a13
    addx4 a15, a15, a15
    srai a15, a15, 9
    l32i a12, a2, O_FOAM
    add a12, a12, a7
    l16si a13, a12, 0
    movi a14, 1023
    add a13, a13, a15
    min a13, a13, a14
    s16i a13, a12, 0
.Lsplash_free:
    bgez a8, .Lsplash_next
    l32i a12, a2, O_ACROSS
    srai a10, a10, 9
    mull a10, a10, a12
    srai a9, a9, 9
    add a10, a10, a9
    l32i a9, a2, O_GRID
    addx2 a9, a10, a9
    l16si a9, a9, 0
    movi a10, 88
    bge a9, a10, .Lsplash_next
    l32i a12, a2, O_FOAM
    add a12, a12, a7
    movi a14, 1023
    s16i a14, a12, 0
.Lsplash_next:
    bnez a4, .Lsplash
    retw
    .size ocean_splash, . - ocean_splash

    .section .rodata
    .balign 4
.Lturn_table:
    // 1 / 2, 2, 1.5, 0.32, 307, 1.22 and 2.2.
    .word 0x3f000000, 0x40000000, 0x3fc00000
    .word 0x3ea3d70a, 0x43998000, 0x3f9c28f6, 0x400ccccd
    .balign 4
    .section .text.ocean, "ax", @progbits

// Takes away the outward momentum only, so water runs along the glass, and lists
// the particles that fly.
//   ocean_turn(call, offset, bits, depths)
    .balign 4
    .type ocean_turn, @function
ocean_turn:
    entry a1, 32
.Lturn:
    NEXT(a4, a6, a7)
    addx2 a8, a6, a5
    l16si a8, a8, 0
    l32i a11, a2, O_X
    l32i a12, a2, O_Y
    add a11, a11, a7
    add a12, a12, a7
    l16si a9, a11, 0
    l16si a10, a12, 0
    // From the nearest place in the box that the corners are drawn around: the
    // glass is one radius from there.
    l32i a13, a2, O_CORE_X
    neg a14, a13
    min a13, a13, a9
    max a13, a13, a14
    sub a9, a9, a13
    float.s f11, a13, 0
    l32i a13, a2, O_CORE_Y
    neg a14, a13
    min a13, a13, a10
    max a13, a13, a14
    sub a10, a10, a13
    float.s f12, a13, 0
    l32i a15, a2, O_RADIUS
    mull a13, a9, a9
    mull a14, a10, a10
    add a13, a13, a14
    mull a14, a15, a15
    bge a14, a13, .Lturn_within
    // It is never far past the glass, so two steps of Newton's method find one
    // over the length, starting from the radius.
    PLACE(a6, .Lturn_table)
    lsi f1, a2, O_PER_RADIUS
    float.s f0, a13, 0
    lsi f2, a6, 0
    float.s f3, a15, 0
    mul.s f3, f3, f2
    mul.s f4, f0, f1
    lsi f5, a6, 4
    mul.s f4, f4, f2
    float.s f7, a9, 0
    add.s f4, f4, f3
    float.s f8, a10, 0
    mul.s f4, f4, f1
    l32i a13, a2, O_U
    sub.s f4, f5, f4
    add a13, a13, a7
    mul.s f4, f1, f4
    lsi f6, a6, 8
    mul.s f5, f0, f4
    l16si a9, a13, 0
    mul.s f5, f5, f4
    l32i a14, a2, O_V
    mul.s f5, f5, f2
    add a14, a14, a7
    sub.s f5, f6, f5
    l16si a10, a14, 0
    mul.s f4, f4, f5
    float.s f9, a9, 0
    // How far out it is, and which way.
    mul.s f0, f0, f4
    float.s f10, a10, 0
    mul.s f7, f7, f4
    float.s f1, a15, 0
    mul.s f8, f8, f4
    lsi f2, a6, 12
    mul.s f3, f9, f7
    sub.s f0, f0, f1
    mul.s f4, f10, f8
    movi a15, 0
    mul.s f0, f2, f0
    add.s f3, f3, f4
    lsi f2, a6, 16
    wfr f5, a15
    olt.s b0, f2, f0
    olt.s b1, f3, f5
    movt.s f0, f2, b0
    movt.s f3, f5, b1
    sub.s f0, f1, f0
    lsi f6, a6, 20
    mul.s f1, f7, f0
    mul.s f2, f8, f0
    mul.s f6, f6, f3
    add.s f1, f1, f11
    add.s f2, f2, f12
    trunc.s a9, f1, 0
    mul.s f7, f6, f7
    trunc.s a10, f2, 0
    mul.s f8, f6, f8
    s16i a9, a11, 0
    sub.s f9, f9, f7
    s16i a10, a12, 0
    sub.s f10, f10, f8
    trunc.s a15, f9, 0
    s16i a15, a13, 0
    trunc.s a15, f10, 0
    s16i a15, a14, 0
    movi a11, 1657
    bge a8, a11, .Lturn_inside
    lsi f1, a6, 24
    l32i a11, a2, O_FOAM
    mul.s f1, f3, f1
    add a11, a11, a7
    trunc.s a12, f1, 0
    movi a13, 1023
    l16si a14, a11, 0
    min a12, a12, a13
    max a12, a12, a14
    s16i a12, a11, 0
.Lturn_inside:
    movi a11, 1100
    bge a8, a11, .Lturn_next
    // Above the surface, and nothing around it.
    l32i a12, a2, O_CENTER_X
    add a9, a9, a12
    l32i a12, a2, O_SKIN
    srai a9, a9, 9
    addx2 a12, a9, a12
    l16si a12, a12, 0
    bge a10, a12, .Lturn_next
    l32i a12, a2, O_CENTER_Y
    add a10, a10, a12
    l32i a12, a2, O_ACROSS
    srai a10, a10, 9
    mull a10, a10, a12
    add a10, a10, a9
    l32i a12, a2, O_GRID
    addx2 a10, a10, a12
    l16si a10, a10, 0
    movi a12, 93
    bge a10, a12, .Lturn_next
    l32i a12, a2, O_FLIGHTS
    movi a13, 256
    bge a12, a13, .Lturn_next
    l32i a13, a2, O_FLYING
    addx4 a13, a12, a13
    srli a7, a7, 1
    s32i a7, a13, 0
    addi a12, a12, 1
    s32i a12, a2, O_FLIGHTS
.Lturn_next:
    beqz a4, .Lturn_end
    j .Lturn
.Lturn_end:
    retw
.Lturn_within:
    l16si a9, a11, 0
    l16si a10, a12, 0
    j .Lturn_inside
    .size ocean_turn, . - ocean_turn

    .section .rodata
    .balign 4
// In the order the pass wants them. The zeros are filled in.
.Ladvect_table:
    .short 0, 0, 64, 240, 112, -128, 0, 1, 0, 128, 8191, 256, 0
    .short 0, 0, 64, 240, 112, -128, 0, 1, 0, 128, 8191, 256, 0
    .short 0, 1, 64, 331, 17, 77, 29, 0, 1023, 512, -17600, 630, 13, 994, 0, 0, 1325, 0
    .short 1023, -1023, 0, 0, 0, 1100, 0
// Bytes, and it is loaded as a whole.
    .balign 16
.Ladvect_powers:
    .short -128, -64, -32, -16, -8, -4, -2, -1
    .balign 4
    .section .text.ocean, "ax", @progbits
#define K_COUNT 51
// Where the middle of the sea is across and down, the cells of a row, and where
// the gains start, for each direction; then the middle across once more.
#define K_X 0
#define K_Y 1
#define K_ACROSS 6
#define K_GAINS 8
#define K_ROUND 10
#define K_SECOND 13
#define K_KEEP_U 12
#define K_KEEP_V 25
#define K_MIDDLE 26
#define K_FADING 33
#define K_LOW 40
#define K_HIGH 41
#define K_POWERS 43
#define K_TICKS 46
#define K_RADIUS 47
#define K_MORE_POWERS 50

// Free while the gains are in `chip`: the surface as words, some vectors, and
// the constants. On the first watch the gains that go on at the start end
// before `V_FIRST`. A small grid has no room there, and has all of it behind
// the gains, as a long one does.
#define V_FIRST 5888
#define V_SMALL 3744
#define V_WEIGHTS 512
#define V_DEPTHS 608
#define V_HIGHEST 624
#define V_CONSTANTS 768

// Moves on one direction of the velocities of eight particles, which keep their
// own and gain what the faces did. The gains are looked up as words of two, so
// the three cells from the first of a word on are weighed instead of two: the
// first of a word, the second, and the first of the next. One of them always
// weighs nothing.
#define GAIN(speed) \
    ee.vld.128.ip q0, a3, 0; \
    ee.vld.128.ip q1, a4, 0; \
    ee.vld.128.ip q2, a14, 16; \
    ee.vld.128.ip q3, a14, 16; \
    ee.vadds.s16.ld.incp q4, a14, q0, q0, q2; \
    ee.vadds.s16.ld.incp q5, a14, q1, q1, q3; \
    ee.vmul.s16.ld.incp q6, a14, q0, q0, q4; \
    ee.vmul.s16.ld.incp q7, a14, q1, q1, q4; \
    ee.andq q3, q0, q5; \
    ee.andq q4, q1, q6; \
    ee.andq q1, q1, q7; \
    ee.vld.128.ip q5, a14, 16; \
    ee.vld.128.ip q6, a14, 16; \
    ee.vmul.s16.ld.incp q7, a14, q1, q1, q5; \
    ee.vmul.s16.ld.incp q5, a14, q0, q0, q6; \
    ee.vadds.s16 q1, q1, q7; \
    ee.vadds.s16.ld.incp q6, a14, q1, q1, q0; \
    ee.zero.q q7; \
    ee.vsubs.s16 q0, q3, q5; \
    ee.vsubs.s16 q2, q5, q3; \
    ee.andq q1, q1, q6; \
    ee.vmax.s16 q0, q0, q7; \
    ee.vmax.s16 q2, q2, q7; \
    ee.vsubs.s16 q3, q5, q0; \
    ee.vsubs.s16 q5, q5, q4; \
    ee.vsubs.s16 q3, q3, q2; \
    mov a12, a15; \
    ee.vmul.s16 q6, q2, q5; \
    ee.vmul.s16 q7, q3, q5; \
    ee.vmul.s16.st.incp q6, a12, q5, q0, q5; \
    ee.vmul.s16.st.incp q7, a12, q2, q2, q4; \
    ee.vmul.s16.st.incp q5, a12, q3, q3, q4; \
    ee.vmul.s16.st.incp q2, a12, q0, q0, q4; \
    ee.vst.128.ip q3, a12, 16; \
    ee.vst.128.ip q0, a12, 16; \
    GATHER(q2, q3, q1, a8); \
    GATHER(q4, q5, q1, a10); \
    mov a12, a15; \
    ee.vunzip.16 q2, q3; \
    ee.vld.128.ip q6, a12, 16; \
    ee.vunzip.16 q4, q5; \
    ee.ldqa.s16.128.ip a14, 16; \
    ee.vmulas.s16.qacc.ld.ip q7, a12, 16, q2, q6; \
    ee.ldxq.32 q0, q1, a11, 0, 0; \
    ee.vmulas.s16.qacc.ld.ip q6, a12, 16, q3, q7; \
    ee.ldxq.32 q0, q1, a11, 1, 1; \
    ee.vmulas.s16.qacc.ld.ip q7, a12, 16, q4, q6; \
    ee.ldxq.32 q0, q1, a11, 2, 2; \
    ee.ldxq.32 q0, q1, a11, 3, 3; \
    ee.ldxq.32 q5, q1, a11, 0, 4; \
    ee.ldxq.32 q5, q1, a11, 1, 5; \
    ee.ldxq.32 q5, q1, a11, 2, 6; \
    ee.ldxq.32 q5, q1, a11, 3, 7; \
    GATHER(q2, q3, q1, a9); \
    ee.vunzip.16 q0, q5; \
    ee.vld.128.ip q4, speed, 0; \
    ee.vunzip.16 q2, q3; \
    ee.vld.128.ip q5, a14, 16; \
    ee.vmulas.s16.qacc.ld.ip q6, a12, 16, q2, q7; \
    ee.vmulas.s16.qacc.ld.ip q7, a12, 16, q3, q6; \
    movi a12, 9; \
    ee.vmulas.s16.qacc q4, q5; \
    ee.vmulas.s16.qacc q0, q7; \
    ee.srcmb.s16.qacc q4, a12, 0; \
    nop; \
    ee.vst.128.ip q4, speed, 0

// Which lanes of `mask` are set: the first one is bit 7 of `to`. `powers` is a
// register to use.
#define BITS(to, mask, powers) \
    ee.zero.accx; \
    ee.vld.128.ip powers, a14, 16; \
    movi to, 0; \
    ee.vmulas.s16.accx mask, powers; \
    ee.srs.accx to, to, 0

// Moves the particles on, eight at a time and all of it at once: they come from
// slow memory and go back there.
//   ocean_advect(call)
#define P_PS 0
#define P_CALL 4
#define P_CONSTANTS 8
#define P_WEIGHTS 12
#define P_OFFSET 16
#define P_END 20
#define P_CHIP 24
#define P_VALUE 28
// Which of the five arrays is fetched next, from which particle on, and where
// the block that it is for starts. All in bytes.
#define P_ARRAY 32
#define P_FROM 36
#define P_BLOCK 40
// The box that the corners of the glass are drawn around: as far as it goes
// to the right, to the left, down and up.
#define P_BOX 44
// The bytes of a row of gains, and where the surface is.
#define P_ROW 52
#define P_SKIN 56
    .balign 4
    .global ocean_advect
    .type ocean_advect, @function
ocean_advect:
    entry a1, 96
    movi a8, 0
    movi a9, 512
    s32i a8, a1, P_ARRAY
    s32i a8, a1, P_FROM
    s32i a9, a1, P_BLOCK
    s32i a2, a1, P_CALL
    l32i a3, a2, O_CHIP
    s32i a3, a1, P_CHIP
    // What is free in `chip`: past the gains that go on at the start, or past
    // all of them.
    l32i a8, a2, O_CELLS
    l32i a11, a2, O_ACROSS
    addx2 a9, a8, a8
    add a9, a9, a11
    slli a9, a9, 1
    slli a11, a11, 1
    s32i a11, a1, P_ROW
    movi a10, V_SMALL
    addi a9, a9, 127
    blt a8, a10, .Ladvect_free
    movi a10, GAINS_LONG
    bge a8, a10, .Ladvect_free
    addmi a9, a9, -GAINS_ROUND
    addi a9, a9, -64
.Ladvect_free:
    srai a9, a9, 6
    slli a9, a9, 6
    movi a10, V_FIRST
    max a9, a9, a10
    add a10, a3, a9
    s32i a10, a1, P_SKIN
    // The surface, counted from the middle.
    l32i a8, a2, O_SURFACE
    l32i a9, a2, O_SKIN
    l32i a11, a2, O_ACROSS
    l32i a13, a2, O_CENTER_Y
    AT(a4, a10, V_CONSTANTS)
    AT(a5, a10, V_WEIGHTS)
    loop a11, .Ladvect_skin
    l32i a12, a8, 0
    addi a8, a8, 4
    sub a12, a12, a13
    s16i a12, a9, 0
    s32i a12, a10, 0
    addi a9, a9, 2
    addi a10, a10, 4
.Ladvect_skin:
    s32i a4, a1, P_CONSTANTS
    s32i a5, a1, P_WEIGHTS
    PLACE(a8, .Ladvect_table)
    mov a9, a4
    MASK(a15)
    SPREAD(K_COUNT, .Ladvect_constants)
#define PUT(at, value) \
    AT(a9, a4, (at) * 16); \
    s16i value, a1, P_VALUE; \
    addi a10, a1, P_VALUE; \
    ee.vldbc.16.ip q0, a10, 0; \
    ee.vst.128.ip q0, a9, 0
    l32i a8, a2, O_KEEP
    PUT(K_KEEP_U, a8)
    PUT(K_KEEP_V, a8)
    // Positions count from the middle and the cells from 64 rows and columns
    // before the grid, as in `.Lscatter_table`. The faces across lie half a
    // cell before the middles of the cells.
    l32i a8, a2, O_CENTER_X
    addmi a8, a8, -32768
    PUT(K_MIDDLE, a8)
    addi a8, a8, 32
    PUT(K_X, a8)
    addmi a8, a8, -256
    PUT(K_SECOND + K_X, a8)
    l32i a8, a2, O_CENTER_Y
    addmi a8, a8, -32768
    addi a8, a8, 32
    PUT(K_SECOND + K_Y, a8)
    addmi a8, a8, -256
    PUT(K_Y, a8)
    l32i a8, a2, O_ACROSS
    PUT(K_ACROSS, a8)
    PUT(K_SECOND + K_ACROSS, a8)
    // Gains are looked up two cells at a time.
    l32i a11, a2, O_CELLS
    slli a8, a8, 5
    addi a8, a8, 32
    srli a11, a11, 1
    add a8, a8, a11
    PUT(K_GAINS, a8)
    add a8, a8, a11
    PUT(K_SECOND + K_GAINS, a8)
    // They go round after 32 KB, but not on a long grid.
    l32i a8, a2, O_CELLS
    movi a11, GAINS_LONG
    blt a8, a11, .Ladvect_round
    movi a8, 16383
    PUT(K_ROUND, a8)
    PUT(K_SECOND + K_ROUND, a8)
.Ladvect_round:
    l32i a8, a2, O_FADING
    PUT(K_FADING, a8)
    l32i a8, a2, O_TICKS
    PUT(K_TICKS, a8)
    l32i a8, a2, O_RADIUS
    PUT(K_RADIUS, a8)
    neg a8, a8
    PUT(K_RADIUS + 1, a8)
    l32i a8, a2, O_CORE_X
    s16i a8, a1, P_BOX
    neg a8, a8
    s16i a8, a1, P_BOX + 2
    l32i a8, a2, O_CORE_Y
    s16i a8, a1, P_BOX + 4
    neg a8, a8
    s16i a8, a1, P_BOX + 6
    // The rows of samples that the numerals are in, as heights.
    l32i a8, a2, O_WALL_TOP
    l32i a11, a2, O_WALL_ROWS
    add a11, a11, a8
    movi a12, 3
    l32i a13, a2, O_CENTER_Y
    addmi a13, a13, -768
    addi a13, a13, 85
    slli a8, a8, 9
    addi a8, a8, 2
    quou a8, a8, a12
    sub a8, a8, a13
    addi a8, a8, -1
    PUT(K_LOW, a8)
    slli a8, a11, 9
    addi a8, a8, 2
    quou a8, a8, a12
    sub a8, a8, a13
    PUT(K_HIGH, a8)
    PLACE(a8, .Ladvect_powers)
    ee.vld.128.ip q0, a8, 0
    AT(a9, a4, K_POWERS * 16)
    ee.vst.128.ip q0, a9, 0
    AT(a9, a4, K_MORE_POWERS * 16)
    ee.vst.128.ip q0, a9, 0
    movi a8, 32767
    s16i a8, a1, P_VALUE
    addi a10, a1, P_VALUE
    ee.vldbc.16.ip q0, a10, 0
    addi a9, a5, V_HIGHEST - V_WEIGHTS
    ee.vst.128.ip q0, a9, 0
    UNMASK(a15)

    // The last group may be no full one: what is missing stays deep down.
    l32i a8, a2, O_COUNT
    movi a9, 0
    s32i a9, a2, O_FLIGHTS
    // Three cells above the last row.
    l32i a11, a2, O_DOWN
    l32i a10, a2, O_CENTER_Y
    addi a11, a11, -3
    slli a11, a11, 9
    sub a11, a11, a10
    l32i a10, a2, O_Y
    addx2 a10, a8, a10
    neg a12, a8
    extui a12, a12, 0, 3
    loopnez a12, .Ladvect_fill
    s16i a11, a10, 0
    addi a10, a10, 2
.Ladvect_fill:
    addi a8, a8, 7
    srli a8, a8, 3
    slli a8, a8, 4
    s32i a8, a1, P_END
    l32i a3, a2, O_X
    l32i a4, a2, O_Y
    l32i a5, a2, O_U
    l32i a6, a2, O_V
    l32i a7, a2, O_FOAM
    movi a13, 0
    MASK(a15)
    s32i a15, a1, P_PS
.Ladvect_resume:
    l32i a8, a1, P_CHIP
    l32i a9, a1, P_ROW
    l32i a15, a1, P_WEIGHTS
    l32i a2, a1, P_SKIN
    add a9, a9, a8
    addi a10, a8, 4
    addi a11, a9, 4
.Ladvect:
    l32i a14, a1, P_CONSTANTS
    ssai 8
    GAIN(a5)
    GAIN(a6)
    // How deep each one is.
    ssai 9
    ee.vld.128.ip q0, a3, 0
    ee.vld.128.ip q2, a14, 16
    ee.vld.128.ip q6, a14, 16
    ee.vadds.s16.ld.incp q3, a14, q2, q0, q2
    ee.vmul.s16 q2, q2, q6
    ee.vld.128.ip q1, a4, 0
    ee.vadds.s16.ld.incp q6, a14, q2, q2, q3
    GATHER(q3, q4, q2, a2)
    ee.vunzip.16 q3, q4
    ee.vsubs.s16.ld.incp q5, a14, q3, q1, q3
    ee.vsubs.s16.ld.incp q4, a14, q6, q3, q6
    ee.vmul.s16.ld.incp q7, a14, q6, q6, q5
    ee.zero.q q5
    ssai 8
    ee.vmax.s16 q6, q6, q5
    ee.vmin.s16.ld.incp q5, a14, q6, q6, q4
    ee.vld.128.ip q4, a14, 16
    ee.vadds.s16 q6, q6, q7
    ee.vld.128.ip q7, a7, 0
    // How fast its foam goes down there.
    ee.vmul.s16 q6, q6, q5
    ee.andq q7, q7, q4
    ee.ldqa.s16.128.ip a14, 16
    movi a12, 10
    ee.vmulas.s16.qacc q7, q6
    ee.vld.128.ip q4, a5, 0
    ee.srcmb.s16.qacc q6, a12, 0
    ee.ldqa.s16.128.ip a14, 16
    ee.vld.128.ip q5, a6, 0
    ee.vsubs.s16 q7, q7, q6
    // Fast water at the surface entrains air.
    ee.vmulas.s16.qacc q4, q4
    ee.vmulas.s16.qacc q5, q5
    movi a12, 7
    ee.vld.128.ip q6, a14, 16
    ee.srcmb.s16.qacc q4, a12, 0
    ee.vld.128.ip q5, a14, 16
    ssai 3
    ee.vmin.s16 q4, q4, q6
    ee.vld.128.ip q6, a14, 16
    ee.vmul.s16 q4, q4, q5
    ee.vcmp.gt.s16 q6, q6, q3
    ee.vld.128.ip q5, a14, 16
    ee.andq q4, q4, q6
    ee.vld.128.ip q6, a14, 16
    ee.vmax.s16 q7, q7, q4
    // Which ones are among the numerals or in the air, close to the surface.
    ee.vcmp.gt.s16 q4, q1, q5
    ee.vcmp.gt.s16 q5, q6, q1
    ee.vld.128.ip q6, a14, 16
    ee.vst.128.ip q7, a7, 0
    ee.andq q4, q4, q5
    ee.zero.q q5
    ee.vcmp.gt.s16 q6, q6, q3
    ee.vcmp.gt.s16 q5, q5, q3
    ee.orq q4, q4, q5
    addi a12, a15, V_DEPTHS - V_WEIGHTS
    ee.andq q4, q4, q6
    ee.vst.128.ip q3, a12, 0
    BITS(a12, q4, q5)
    bnez a12, .Ladvect_splash
.Ladvect_slide:
    ssai 8
    ee.vld.128.ip q2, a14, 16
    ee.vld.128.ip q0, a5, 0
    ee.vld.128.ip q1, a6, 0
    ee.vld.128.ip q3, a14, 16
    ee.vmin.s16 q0, q0, q2
    ee.vmin.s16 q1, q1, q2
    ee.vmax.s16 q0, q0, q3
    ee.vmax.s16.ld.incp q2, a14, q1, q1, q3
    ee.vst.128.ip q0, a5, 16
    ee.vst.128.ip q1, a6, 16
    ee.vmul.s16 q0, q0, q2
    ee.vld.128.ip q4, a3, 0
    ee.vmul.s16 q1, q1, q2
    ee.vld.128.ip q5, a4, 0
    ee.vadds.s16 q4, q4, q0
    addi a12, a15, V_HIGHEST - V_WEIGHTS
    ee.vadds.s16 q5, q5, q1
    ee.vld.128.ip q6, a12, 0
    ee.vst.128.ip q4, a3, 16
    ee.vmin.s16 q6, q6, q5
    ee.vst.128.ip q5, a4, 16
    ee.vst.128.ip q6, a12, 0
    // How far each is from the box that the corners of the glass are drawn
    // around.
    addi a12, a1, P_BOX
    ee.vldbc.16.ip q0, a12, 0
    addi a12, a12, 2
    ee.vldbc.16.ip q1, a12, 0
    ee.vmin.s16 q0, q4, q0
    ee.vmax.s16 q0, q0, q1
    addi a12, a12, 2
    ee.vsubs.s16 q0, q4, q0
    ee.vldbc.16.ip q1, a12, 0
    addi a12, a12, 2
    ee.vldbc.16.ip q2, a12, 0
    ee.vmin.s16 q1, q5, q1
    ee.vmax.s16 q1, q1, q2
    addi a12, a15, V_DEPTHS - V_WEIGHTS
    ee.vsubs.s16 q1, q5, q1
    // Those past the glass, and those that may be flying.
    ee.zero.qacc
    ee.vmulas.s16.qacc.ld.ip q2, a14, 16, q0, q0
    ee.vmulas.s16.qacc.ld.ip q3, a14, 16, q1, q1
    ee.vld.128.ip q5, a12, 0
    ee.vmulas.s16.qacc.ld.ip q6, a14, 16, q2, q3
    movi a12, 0
    ee.zero.q q2
    ee.srcmb.s16.qacc q4, a12, 0
    ee.vcmp.gt.s16 q6, q6, q5
    ee.vcmp.gt.s16 q4, q4, q2
    addi a7, a7, 16
    ee.orq q4, q4, q6
    BITS(a12, q4, q5)
    addi a13, a13, 16
    bnez a12, .Ladvect_turn
.Ladvect_next:
    l32i a12, a1, P_END
    bgeu a13, a12, .Ladvect_done
    l32i a12, a1, P_FROM
    bgeu a13, a12, .Ladvect_ahead
    // What waits outside may come in now and then.
    bbsi a13, 4, .Ladvect_on
    l32i a12, a1, P_PS
    UNMASK(a12)
    MASK(a12)
.Ladvect_on:
    j .Ladvect
.Ladvect_splash:
    l32i a10, a1, P_PS
    UNMASK(a10)
    s32i a13, a1, P_OFFSET
    mov a11, a13
    addi a13, a15, V_DEPTHS - V_WEIGHTS
    l32i a10, a1, P_CALL
    call8 ocean_splash
    MASK(a15)
    l32i a8, a1, P_CHIP
    l32i a9, a1, P_ROW
    l32i a15, a1, P_WEIGHTS
    l32i a13, a1, P_OFFSET
    add a9, a9, a8
    addi a10, a8, 4
    addi a11, a9, 4
    l32i a14, a1, P_CONSTANTS
    AT(a14, a14, (K_POWERS + 1) * 16)
    j .Ladvect_slide
.Ladvect_turn:
    l32i a10, a1, P_PS
    UNMASK(a10)
    s32i a13, a1, P_OFFSET
    addi a11, a13, -16
    addi a13, a15, V_DEPTHS - V_WEIGHTS
    l32i a10, a1, P_CALL
    call8 ocean_turn
    MASK(a15)
    l32i a13, a1, P_OFFSET
    l32i a12, a1, P_END
    bgeu a13, a12, .Ladvect_done
    l32i a12, a1, P_FROM
    bgeu a13, a12, .Ladvect_ahead
    j .Ladvect_resume
    // Has the five arrays of the next block fetched, one after the other.
.Ladvect_ahead:
    l32i a8, a1, P_ARRAY
    l32i a9, a1, P_CALL
    l32i a10, a1, P_BLOCK
    l32i a12, a1, P_END
    bgeu a10, a12, .Ladvect_array
    addx4 a9, a8, a9
    l32i a9, a9, O_X
    add a9, a9, a10
    AHEAD(a9, 9, a11, a14, .Ladvect_busy)
    bnei a14, 1, .Ladvect_resumed
    addi a8, a8, 1
    addi a12, a13, 80
    blti a8, 5, .Ladvect_array
    movi a8, 0
    mov a12, a10
    addmi a10, a10, 512
    s32i a10, a1, P_BLOCK
.Ladvect_array:
    s32i a8, a1, P_ARRAY
    s32i a12, a1, P_FROM
.Ladvect_resumed:
    j .Ladvect_resume
.Ladvect_done:
    l32i a15, a1, P_PS
    UNMASK(a15)
    // Nothing is where those particles were that there are not.
    l32i a2, a1, P_CALL
    l32i a8, a2, O_COUNT
    movi a9, 0
    neg a12, a8
    extui a12, a12, 0, 3
    beqz a12, .Ladvect_full
    movi a11, 5
    mov a10, a2
.Ladvect_empty:
    l32i a13, a10, O_X
    addx2 a13, a8, a13
    loop a12, .Ladvect_one
    s16i a9, a13, 0
    addi a13, a13, 2
.Ladvect_one:
    addi a10, a10, 4
    addi a11, a11, -1
    bnez a11, .Ladvect_empty
.Ladvect_full:
    // The highest one says from which row on there is water.
    l32i a8, a1, P_WEIGHTS
    addi a8, a8, V_HIGHEST - V_WEIGHTS
    movi a9, 32767
    movi a10, 8
    loop a10, .Ladvect_highest
    l16si a11, a8, 0
    addi a8, a8, 2
    min a9, a9, a11
.Ladvect_highest:
    l32i a10, a2, O_CENTER_Y
    add a9, a9, a10
    srai a9, a9, 9
    addi a9, a9, -1
    movi a10, 2
    max a9, a9, a10
    s32i a9, a2, O_TOP
    retw
    .size ocean_advect, . - ocean_advect

#endif
