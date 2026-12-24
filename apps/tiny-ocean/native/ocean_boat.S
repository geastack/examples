// The boat of the Ocean, by hand: what boat.ts does, with whole numbers where it
// has fractions. An edge may so end up 1/65536 of a pixel beside the one there.
#include "ocean_chip.h"
#ifdef OCEAN_ASSEMBLY

#include "ocean_boat.h"
#include "ocean_vectors.h"

    .section .text.ocean, "ax", @progbits

#define WIDTH 84
#define HEIGHT 84
// A row of cells has two more, for the edges of the last pixel.
#define CELL_ROW 344
#define PIXEL_ROW 168

// Clears the cells, and what the last picture in this memory covered.
//   ocean_boat_wipe(call)
    .balign 4
    .global ocean_boat_wipe
    .type ocean_boat_wipe, @function
ocean_boat_wipe:
    entry a1, 32
    l32i a3, a2, B_CELLS
    l32i a4, a2, B_COVER
    l32i a5, a2, B_LEFTS
    l32i a6, a2, B_RIGHTS
    // 84 rows of cells, two vectors at a time.
    movi a7, 903
    MASK(a15)
    ee.zero.q q0
    loop a7, .Lwipe_cells
    ee.vst.128.ip q0, a3, 16
    ee.vst.128.ip q0, a3, 16
.Lwipe_cells:
    movi a7, HEIGHT
    movi a13, WIDTH
    movi a14, 0
.Lwipe_row:
    l32i a8, a5, 0
    l32i a9, a6, 0
    s32i a13, a5, 0
    s32i a14, a6, 0
    addi a5, a5, 4
    addi a6, a6, 4
    // Whole vectors: the rows beside it get wiped as well.
    addx2 a10, a8, a4
    addx2 a11, a9, a4
    srli a10, a10, 4
    addi a11, a11, 15
    srli a11, a11, 4
    sub a11, a11, a10
    slli a10, a10, 4
    addmi a4, a4, 256
    addi a4, a4, PIXEL_ROW - 256
    blti a11, 1, .Lwipe_none
    loop a11, .Lwipe_cover
    ee.vst.128.ip q0, a10, 16
.Lwipe_cover:
.Lwipe_none:
    addi a7, a7, -1
    bnez a7, .Lwipe_row
    UNMASK(a15)
    retw
    .size ocean_boat_wipe, . - ocean_boat_wipe

// Adds an outline. Columns are in 1/2^24 here, rows in 1/256. Where an edge
// crosses a row, each cell takes how much more of it the shape covers than of
// the one before it, in 1/65536.
//   ocean_boat_outline(call)
#define E_END 16
#define E_LAST 20
#define E_CONTOURS 24
#define E_ENDS 28
#define E_POINT 32
#define E_FROM_X 36
#define E_FROM_Y 40
#define E_STEEP 44
#define E_MOST_X 48
#define E_MOST_Y 52
    .balign 4
    .global ocean_boat_outline
    .type ocean_boat_outline, @function
ocean_boat_outline:
    entry a1, 96
    // The matrix, columns by 2^9 and the 2^15 that are left when rounding.
    lsi f0, a2, B_A
    lsi f1, a2, B_B
    lsi f2, a2, B_E
    lsi f3, a2, B_F
    movi a3, 512
    float.s f7, a3, 0
    mul.s f4, f0, f7
    mul.s f5, f1, f7
    mul.s f2, f2, f7
    // No further than the picture goes.
    movi a3, WIDTH
    slli a3, a3, 24
    s32i a3, a1, E_MOST_X
    movi a3, HEIGHT * 256
    s32i a3, a1, E_MOST_Y
    l32i a3, a2, B_POINTS
    l32i a4, a2, B_ENDS
    l32i a5, a2, B_CONTOURS
    s32i a3, a1, E_POINT
    movi a6, 0
    blti a5, 1, .Loutline_done
.Loutline_contour:
    // The last point comes before the first one.
    l32i a7, a4, 0
    addi a4, a4, 4
    s32i a4, a1, E_ENDS
    s32i a5, a1, E_CONTOURS
    s32i a7, a1, E_LAST
    sub a8, a7, a6
    s32i a8, a1, E_END
    blti a8, 1, .Loutline_next
    l32i a3, a1, E_POINT
    addx8 a3, a8, a3
    addi a3, a3, -8
#define POINT(x, y, from) \
    lsi f8, from, 0; \
    lsi f9, from, 4; \
    mul.s f10, f4, f8; \
    mul.s f11, f5, f9; \
    mul.s f12, f1, f8; \
    mul.s f13, f0, f9; \
    sub.s f10, f10, f11; \
    add.s f12, f12, f13; \
    add.s f10, f10, f2; \
    add.s f12, f12, f3; \
    movi a15, 0; \
    trunc.s x, f10, 15; \
    trunc.s y, f12, 8; \
    l32i a14, a1, E_MOST_X; \
    max x, x, a15; \
    max y, y, a15; \
    l32i a15, a1, E_MOST_Y; \
    min x, x, a14; \
    min y, y, a15
    POINT(a4, a5, a3)
    s32i a4, a1, E_FROM_X
    s32i a5, a1, E_FROM_Y
.Loutline_point:
    l32i a3, a1, E_POINT
    POINT(a11, a12, a3)
    addi a3, a3, 8
    s32i a3, a1, E_POINT
    l32i a6, a1, E_FROM_X
    l32i a7, a1, E_FROM_Y
    s32i a11, a1, E_FROM_X
    s32i a12, a1, E_FROM_Y
    beq a7, a12, .Loutline_flat
    // Always downwards: a6 is where it is, a7 its row and a8 the last one.
    sub a9, a11, a6
    movi a10, 1
    mov a8, a12
    blt a7, a12, .Loutline_down
    mov a8, a7
    mov a6, a11
    mov a7, a12
    neg a9, a9
    movi a10, -1
.Loutline_down:
    // How much of a row it goes down in a column, and how far sideways in 1/256
    // of a row.
    sub a11, a8, a7
    abs a12, a9
    extui a12, a12, 16, 16
    movi a13, 1
    maxu a12, a12, a13
    slli a13, a11, 16
    quos a13, a13, a12
    movi a14, 1
    slli a14, a14, 30
    minu a13, a13, a14
    s32i a13, a1, E_STEEP
    quos a9, a9, a11
    srli a11, a7, 8
    l32i a12, a2, B_Y0
    min a12, a12, a11
    s32i a12, a2, B_Y0
    l32i a4, a2, B_NEAR
    l32i a5, a2, B_FAR
    l32i a3, a2, B_CELLS
    addx4 a4, a11, a4
    addx4 a5, a11, a5
    movi a12, CELL_ROW
    mull a12, a12, a11
    add a3, a3, a12
.Loutline_row:
    // a11 is how much of this row it takes, then a12 and a13 its ends.
    extui a11, a7, 0, 8
    movi a12, 256
    sub a11, a12, a11
    sub a12, a8, a7
    min a11, a11, a12
    add a7, a7, a11
    mull a13, a9, a11
    slli a11, a11, 8
    add a13, a13, a6
    min a12, a6, a13
    maxu a14, a6, a13
    mov a6, a13
    extui a13, a12, 24, 8
    extui a15, a14, 24, 8
    // a13 is its first cell, a15 its last one.
    s32i a14, a1, 0
    l32i a14, a4, 0
    min a14, a14, a13
    s32i a14, a4, 0
    addi a4, a4, 4
    addi a14, a15, 2
    s32i a14, a1, 4
    l32i a14, a5, 0
    sub a15, a15, a13
    addx4 a13, a13, a3
    addmi a3, a3, 256
    addi a3, a3, CELL_ROW - 256
    bnez a15, .Loutline_cross
    l32i a15, a1, 4
    max a14, a14, a15
    s32i a14, a5, 0
    addi a5, a5, 4
    // Within one cell.
    l32i a14, a1, 0
    extui a12, a12, 8, 16
    extui a14, a14, 8, 16
    add a12, a12, a14
    srli a14, a11, 8
    mull a12, a12, a14
    l32i a14, a13, 0
    srli a12, a12, 9
    sub a11, a11, a12
    mull a11, a11, a10
    mull a12, a12, a10
    l32i a15, a13, 4
    add a14, a14, a11
    add a15, a15, a12
    s32i a14, a13, 0
    s32i a15, a13, 4
    blt a7, a8, .Loutline_row
    j .Loutline_edge

    // It covers of each cell the average of how far down it is on either side.
.Loutline_cross:
    s32i a10, a1, 8
    l32i a10, a1, 4
    max a14, a14, a10
    s32i a14, a5, 0
    addi a5, a5, 4
    s32i a9, a1, 12
    slli a12, a12, 8
    srli a12, a12, 8
    movi a9, 1
    slli a9, a9, 24
    sub a12, a9, a12
    // How far down it is at the end of the first one.
    l32i a14, a1, E_STEEP
    slli a9, a12, 7
    muluh a9, a14, a9
    slli a9, a9, 1
    minu a9, a9, a11
    srli a12, a12, 9
    srli a10, a9, 1
    mull a12, a12, a10
    l32i a10, a1, 8
    srli a12, a12, 15
    // What it covers up to here is a12, a9 how far it is down.
    s32i a12, a1, 4
    mull a12, a12, a10
    l32i a14, a13, 0
    add a14, a14, a12
    s32i a14, a13, 0
    addi a13, a13, 4
    addi a15, a15, -1
    beqz a15, .Loutline_final
    // Then as much more in each.
    l32i a14, a1, E_STEEP
    srli a12, a14, 1
    add a12, a12, a9
    l32i a10, a1, 4
    s32i a12, a1, 4
    sub a12, a12, a10
    l32i a10, a1, 8
    mull a12, a12, a10
    l32i a10, a13, 0
    add a10, a10, a12
    s32i a10, a13, 0
    addi a13, a13, 4
    add a9, a9, a14
    addi a15, a15, -1
    beqz a15, .Loutline_final
    l32i a12, a1, 4
    mull a10, a14, a15
    add a9, a9, a10
    add a12, a12, a10
    s32i a12, a1, 4
    l32i a10, a1, 8
    mull a14, a14, a10
    loop a15, .Loutline_along
    l32i a10, a13, 0
    add a10, a10, a14
    s32i a10, a13, 0
    addi a13, a13, 4
.Loutline_along:
.Loutline_final:
    // The last cell and the one past it share what is left of the row.
    l32i a14, a1, 0
    extui a14, a14, 9, 15
    sub a9, a11, a9
    movi a10, 0
    max a9, a9, a10
    srli a9, a9, 1
    mull a14, a14, a9
    l32i a12, a1, 4
    l32i a10, a1, 8
    srli a14, a14, 15
    // a14 is what is not covered.
    sub a11, a11, a14
    sub a11, a11, a12
    mull a11, a11, a10
    mull a14, a14, a10
    l32i a12, a13, 0
    l32i a15, a13, 4
    add a12, a12, a11
    add a15, a15, a14
    s32i a12, a13, 0
    s32i a15, a13, 4
    l32i a9, a1, 12
    blt a7, a8, .Loutline_row
.Loutline_edge:
    // One past the last row.
    addi a7, a7, 255
    srli a7, a7, 8
    l32i a12, a2, B_Y1
    max a12, a12, a7
    s32i a12, a2, B_Y1
.Loutline_flat:
    l32i a3, a1, E_END
    addi a3, a3, -1
    s32i a3, a1, E_END
    bnez a3, .Loutline_point
.Loutline_next:
    l32i a6, a1, E_LAST
    l32i a4, a1, E_ENDS
    l32i a5, a1, E_CONTOURS
    addi a5, a5, -1
    bnez a5, .Loutline_contour
.Loutline_done:
    retw
    .size ocean_boat_outline, . - ocean_boat_outline

// Paints what has been added over what is there. The running sum along a row is
// what the shape covers of each pixel.
//   ocean_boat_fill(call)
#define I_LAST 16
#define I_ROW 20
#define I_NEAR 24
#define I_FAR 28
#define I_LEFTS 32
#define I_RIGHTS 36
#define I_SHIFTED 40
#define I_COLORS 44
#define I_COVERS 48
#define I_CELLS 52
#define I_FROM 56
#define I_TO 60
    .balign 4
    .global ocean_boat_fill
    .type ocean_boat_fill, @function
ocean_boat_fill:
    entry a1, 112
    l32i a3, a2, B_Y0
    l32i a4, a2, B_Y1
    movi a5, HEIGHT
    movi a6, 0
    s32i a5, a2, B_Y0
    s32i a6, a2, B_Y1
    bge a3, a4, .Lfill_done
    sub a4, a4, a3
    s32i a4, a1, I_ROW
    l32i a5, a2, B_NEAR
    l32i a6, a2, B_FAR
    addx4 a5, a3, a5
    addx4 a6, a3, a6
    s32i a5, a1, I_NEAR
    s32i a6, a1, I_FAR
    l32i a5, a2, B_LEFTS
    l32i a6, a2, B_RIGHTS
    addx4 a5, a3, a5
    addx4 a6, a3, a6
    s32i a5, a1, I_LEFTS
    s32i a6, a1, I_RIGHTS
    movi a7, CELL_ROW
    mull a7, a7, a3
    movi a8, PIXEL_ROW
    mull a8, a8, a3
    l32i a4, a2, B_CELLS
    l32i a5, a2, B_COLOR
    l32i a6, a2, B_COVER
    add a4, a4, a7
    add a5, a5, a8
    add a6, a6, a8
    s32i a4, a1, I_CELLS
    s32i a5, a1, I_COLORS
    s32i a6, a1, I_COVERS
    l32i a10, a2, B_INK
    extui a11, a10, 16, 16
    or a10, a10, a11
    extui a10, a10, 0, 16
.Lfill_row:
    l32i a11, a1, I_NEAR
    l32i a12, a1, I_FAR
    l32i a13, a11, 0
    l32i a14, a12, 0
    movi a15, WIDTH + 2
    movi a8, 0
    s32i a15, a11, 0
    s32i a8, a12, 0
    addi a11, a11, 4
    addi a12, a12, 4
    s32i a11, a1, I_NEAR
    s32i a12, a1, I_FAR
    movi a15, WIDTH
    min a14, a14, a15
    l32i a11, a1, I_LEFTS
    l32i a12, a1, I_RIGHTS
    l32i a15, a11, 0
    l32i a9, a12, 0
    min a15, a15, a13
    max a9, a9, a14
    s32i a15, a11, 0
    s32i a9, a12, 0
    addi a11, a11, 4
    addi a12, a12, 4
    s32i a11, a1, I_LEFTS
    s32i a12, a1, I_RIGHTS
    l32i a4, a1, I_CELLS
    l32i a5, a1, I_COLORS
    l32i a6, a1, I_COVERS
    addx2 a5, a13, a5
    addx2 a6, a13, a6
    addx4 a7, a14, a4
    addx4 a4, a13, a4
    // What the row begins with: nothing.
    movi a9, 0
    bge a4, a7, .Lfill_end
    // Skips what the shape does not cover.
.Lfill_clear:
    l32i a11, a4, 0
    bnez a11, .Lfill_change
.Lfill_clear_next:
    addi a4, a4, 4
    addi a5, a5, 2
    addi a6, a6, 2
    bltu a4, a7, .Lfill_clear
    j .Lfill_end

    // a8 is how much it covers from here on, a9 that of 32.
.Lfill_change:
    movi a12, 0
    s32i a12, a4, 0
    add a8, a8, a11
    abs a9, a8
    addmi a9, a9, 1024
    srai a9, a9, 11
    movi a12, 32
    min a9, a9, a12
    beqz a9, .Lfill_clear_next
    beq a9, a12, .Lfill_solid
    // Some of it, over what is there.
    sub a13, a12, a9
.Lfill_some:
    l16ui a11, a6, 0
    l32i a14, a2, B_SHARES
    mull a11, a11, a13
    srli a11, a11, 5
    add a11, a11, a9
    addx4 a14, a11, a14
    l32i a14, a14, 0
    s16i a11, a6, 0
    mull a14, a14, a9
    // a14 is how much of what both cover is this ink's.
    l16ui a11, a5, 0
    srli a14, a14, 5
    slli a15, a11, 16
    or a11, a11, a15
    movi a15, 0x07e0f81f
    and a11, a11, a15
    sub a3, a12, a14
    mull a11, a11, a3
    l32i a3, a2, B_INK
    mull a14, a14, a3
    add a11, a11, a14
    srli a11, a11, 5
    and a11, a11, a15
    srli a14, a11, 16
    or a11, a11, a14
    s16i a11, a5, 0
    addi a4, a4, 4
    addi a5, a5, 2
    addi a6, a6, 2
    bgeu a4, a7, .Lfill_end
    l32i a11, a4, 0
    beqz a11, .Lfill_some
    j .Lfill_change

    // All of it, up to the next change.
.Lfill_solid:
    s16i a10, a5, 0
    s16i a12, a6, 0
    addi a4, a4, 4
    addi a5, a5, 2
    addi a6, a6, 2
    sub a13, a7, a4
    srli a13, a13, 2
    beqz a13, .Lfill_end
    loop a13, .Lfill_along
    l32i a11, a4, 0
    bnez a11, .Lfill_change
    s16i a10, a5, 0
    s16i a12, a6, 0
    addi a4, a4, 4
    addi a5, a5, 2
    addi a6, a6, 2
.Lfill_along:
    // A change may have left the loop early, so nothing else may get to its end.
    nop

.Lfill_end:
    // The cells past the last pixel, and on to the next row.
    movi a12, 0
    l32i a4, a1, I_CELLS
    l32i a5, a1, I_COLORS
    l32i a6, a1, I_COVERS
    s32i a12, a4, WIDTH * 4
    s32i a12, a4, WIDTH * 4 + 4
    addmi a4, a4, 256
    addi a4, a4, CELL_ROW - 256
    addmi a5, a5, 256
    addi a5, a5, PIXEL_ROW - 256
    addmi a6, a6, 256
    addi a6, a6, PIXEL_ROW - 256
    s32i a4, a1, I_CELLS
    s32i a5, a1, I_COLORS
    s32i a6, a1, I_COVERS
    l32i a3, a1, I_ROW
    addi a3, a3, -1
    s32i a3, a1, I_ROW
    bnez a3, .Lfill_row
.Lfill_done:
    retw
    .size ocean_boat_fill, . - ocean_boat_fill

#endif
