// The Ocean's painter, by hand, for the vector units of ocean_chip.h: what
// shade.ts paints, to the pixel, a strip of the display at a time.
//
// One row of blocks is shaded when a row of pixels first asks for it, one tile
// of 72 samples after the other. A tile goes through a few short loops over its
// nine vectors, and everything they hand on stays on the chip: `lanes` holds
// the tile in hand and the constants, `tones` the last four rows of blocks,
// their colours first and then their opacity.

#include "ocean_chip.h"
#ifdef OCEAN_ASSEMBLY

#include "ocean_vectors.h"

// What the caller hands over, see ocean_native.h.
#define C_OUT 0
#define C_Y 4
#define C_ROWS 8
#define C_FRESH 12
#define C_WORK 16
#define C_TONES 20
#define C_CONSTANTS 24
#define C_FRAME 28
#define C_NOISE 32
#define C_VIGNETTE 36
#define C_SUN 40
#define C_GLYPH 44
#define C_TILES 48
#define C_GROUND 52
#define C_PICTURE 56
#define C_MARKS 60
#define C_MARKROW 64
#define C_SECOND 68
#define C_DEPTHS 72
#define C_SEEN 76
#define C_LEFTS 80
#define C_RIGHTS 84
#define C_CALM 88
#define C_FIRST 92
#define C_NEXT 96
#define C_GLASS 100
#define C_DOTX 104
#define C_DOTY 108
// Where the boat, the drops and the bubbles start in a frame.
#define C_BOAT 112
#define C_DROPS 116
#define C_PEARLS 120
// The rows of blocks that the other core has shaded: where they are, the first
// one and how many.
#define C_LAID 124
#define C_LAID_FROM 128
#define C_LAID_ROWS 132
// Twice as far as the glass reaches from the middle of a row, squared: beyond
// that a row is black. A glass that is not round has none of it.
#define C_REACH 136
// How many bytes a row of `out` has, and the pairs of pixels of the picture
// that it holds: `out` is where the first column of the picture would be.
#define C_STRIDE 140
#define C_LOW 144
#define C_HIGH 148
// The cells of the water: how many in a row, how many rows, and all of them.
#define C_ACROSS 152
#define C_DOWN 156
#define C_CELLS 160
// The pairs of pixels in a row of the picture, the row its numerals start in,
// where the seconds are, and twice where the middle of the glass is.
#define C_HALF 164
#define C_BAND 168
#define C_SECOND_TOP 172
#define C_SECOND_LEFT 176
#define C_TWICE_X 180
#define C_TWICE_Y 184
// The rows of the numerals' picture.
#define BAND_ROWS 164

// Such a row: what `W_STATE` has about it and whether it is calm, then its
// colours and its opacity, one byte for each sample.
#define D_SPANS 0
#define D_OPAQUE 4
#define D_CALM 8
#define D_COLORS 64

// The tile in hand: planes of nine vectors. The first eighteen are spread from
// the cells, in this order.
#define W_LIGHT 0
#define W_RIPPLE 144
#define W_X1 720
#define W_VIGNETTE 1296
#define W_GASES 1440
#define W_THICK 1584
#define W_DEPTH 1728
#define W_LEAN 2160
#define W_CHURN 2448
// Three vectors for each of the nine: ripples a, b and g.
#define W_WAVES 2592
#define W_BRIGHT 3024
#define W_FOAM 3168
#define W_VEIL 3312
#define W_INK 3456
#define W_COLOR 3600
// Where the samples lie within their rows, for both tracks in turn.
#define W_RAMPS 3744
#define W_K 4032
#define W_MIXED 6528
#define W_MARKS 7680
// Whole rows of samples, and what lies between them.
#define W_ROWS 7872
#define W_STATE 9920

#define S_BLOCK 0
#define S_SPANS 4
#define S_OPAQUE 20
#define S_MARKED 36
#define S_MIXED 44
// Broadcast words: which samples round up, for colours and for opacity.
#define S_UPS 80
// Where the round glass begins in the row before.
#define S_EDGE 144

// Tables of TypeScript's that both engines read.
#define W_ZERO 10080
#define W_RAMP 10800
#define W_GRAIN 11520

// The constants, a vector each, in the order they are used.
#define K_LIGHT (W_K + 16 * 0)
#define K_SPREAD (W_K + 16 * 2)
#define K_NOISE (W_K + 16 * 4)
#define K_GLOW (W_K + 16 * 14)
#define K_COLOR (W_K + 16 * 28)
#define K_COAT (W_K + 16 * 38)
#define K_TINT (W_K + 16 * 52)
#define K_FOAM (W_K + 16 * 56)
#define K_SEEK (W_K + 16 * 74)
#define K_INK (W_K + 16 * 85)
#define K_BLEND (W_K + 16 * 98)
#define K_LINE (W_K + 16 * 102)
#define K_LOOK (W_K + 16 * 108)
#define K_MIX (W_K + 16 * 117)
#define K_DISC (W_K + 16 * 137)
#define K_COUNT 140

    .section .rodata
    .balign 4
    .global ocean_paint_constants
ocean_paint_constants:
    // light, spread
    .short 4, 3
    .short 9, 6
    // noise, with room for the weights of the two tracks
    .short 1, 1024, 0xf800, 0, 0, 0x07e0, 0, 0, 31, -512
    // glow
    .short 67, 112, 23, 6, 468, 1024, 1196, -461, 46, 184, -3584, 256, 712, 1020
    // color
    .short 6144, 1782, 1024, 12032, 82, 230, 6368, 333, 4736, 281
    // coat
    .short 256, 30, 11, 32, 63, 25, 32, 0x07e0, 28, 17, 32, 0x8000, 4, 0xf800
    // tint
    .short 4096, 0x7800, 2048, 0x07e0
    // foam
    .short 85, 15, 114, 32, 440, 566, 256, -15008, 26100, -3728, 5724, 512, 115, 154, 60, 1454, 512, 256
    // seek
    .short 1768, 884, 1679, -884, 220, 9216, 7296, 4, 24, 256, 1
    // ink
    .short 159, 2279, 8172, 30208, 230, -333, -112, -4952, 256, 2844, 616, 246, 1020
    // blend
    .short 32, 0x8000, 0xf81f, 0x07e0
    // line: halves, sign, a half in 1/2048
    .short 0xf7de, 0x8000, 1024
    .short 0xfffe, 0x8000, 1024
    // look
    .short 0x8080, 0x8f8f, 0x0101, 0xc0c0, 0x0202, 0x9090, 0x0404, 0x8787, 0x0808
    // mix
    .short 256, 1, 1024, 7096, 319, 241, 128, 159, 8192, 6628, 227, 4096, 4260, 148, 4096, 8520, 1, 1024, 0, 0
    // disc: one, all of it, and room for where the lanes lie
    .short 1, 256, 0
    // Words: the samples that round up, even and odd ones, and two inks.
    .balign 4
    .global ocean_paint_words
ocean_paint_words:
    .word 0x00000821, 0x08210000, 0x00000001, 0x00010000, 0x0780e01b, 0x06c0e817
    .size ocean_paint_constants, . - ocean_paint_constants

    .section .text.ocean, "ax", @progbits

// Lays out the constants for the first strip of a run of rows.
//   ocean_open(call)
    .balign 4
    .type ocean_open, @function
ocean_open:
    entry a1, 48
    l32i a4, a2, C_WORK
    l32i a5, a2, C_CONSTANTS
    AT(a6, a4, W_K)
    MASK(a15)
    movi a7, K_COUNT
    loop a7, .Lopen_vectors
    ee.vldbc.16.ip q0, a5, 2
    nop
    ee.vst.128.ip q0, a6, 16
.Lopen_vectors:
    AT(a6, a4, (W_STATE + S_UPS))
    movi a7, 4
    loop a7, .Lopen_words
    ee.vldbc.32.ip q0, a5, 4
    nop
    ee.vst.128.ip q0, a6, 16
.Lopen_words:
    UNMASK(a15)
    // How much of either track there is. The two add up to 32.
    l32i a7, a2, C_FRAME
    AT(a6, a4, (K_NOISE + 48))
    l32i a8, a7, 4
    srai a8, a8, 2
    movi a9, 32
    sub a9, a9, a8
    slli a10, a8, 6
    slli a11, a9, 6
    movi a12, 8
    loop a12, .Lopen_weights
    s16i a8, a6, 0
    s16i a9, a6, 16
    s16i a10, a6, 48
    s16i a11, a6, 64
    addi a6, a6, 2
.Lopen_weights:
    // The track's texel at a tile's corner may be the second of a word.
    l32i a8, a7, 8
    l32i a9, a7, 12
    extui a8, a8, 8, 1
    extui a9, a9, 8, 1
    AT(a5, a4, W_RAMP)
    AT(a6, a4, W_RAMPS)
    movi a12, 9
.Lopen_ramps:
    movi a11, 8
    loop a11, .Lopen_ramp
    l16ui a10, a5, 0
    addi a5, a5, 2
    add a11, a10, a8
    add a10, a10, a9
    s16i a11, a6, 0
    s16i a10, a6, 16
    addi a6, a6, 2
.Lopen_ramp:
    addi a6, a6, 16
    addi a12, a12, -1
    bnez a12, .Lopen_ramps
    // Eight pixels, in sixteenths of one.
    AT(a6, a4, (K_DISC + 32))
    movi a7, 0
    movi a8, 8
    loop a8, .Lopen_lanes
    s16i a7, a6, 0
    addi a7, a7, 16
    addi a6, a6, 2
.Lopen_lanes:
    // Nothing is shaded, marked or mixed yet.
    AT(a6, a4, W_STATE)
    movi a7, 0
    s32i a7, a6, S_EDGE
    movi a7, -1
    movi a8, 13
    loop a8, .Lopen_state
    s32i a7, a6, 0
    addi a6, a6, 4
.Lopen_state:
    retw
    .size ocean_open, . - ocean_open

// What the cells of row j have, one bit for each: water that shows, too little
// to hide what lies behind, too little above, and foam.
//   ocean_look(call, j)
    .balign 4
    .type ocean_look, @function
ocean_look:
    entry a1, 32
    l32i a4, a2, C_WORK
    extui a5, a3, 0, 1
    AT(a6, a4, W_STATE)
    addx4 a6, a5, a6
    l32i a7, a6, S_MARKED
    beq a7, a3, .Llook_done
    s32i a3, a6, S_MARKED
    AT(a6, a4, W_MARKS)
    addx2 a5, a5, a5
    slli a5, a5, 5
    add a6, a6, a5
    // Rows of cells, and planes of all the cells.
    l32i a7, a2, C_ACROSS
    mull a7, a7, a3
    l32i a8, a2, C_FRAME
    addmi a8, a8, 256
    add a8, a8, a7
    l32i a9, a2, C_SEEN
    add a9, a9, a7
    l32i a10, a2, C_CELLS
    addx2 a11, a10, a10
    addx2 a11, a11, a8
    add a12, a11, a10
    addx2 a12, a10, a12
    AT(a5, a4, K_LOOK)
    MASK(a15)
    l32i a13, a2, C_ACROSS
    srli a13, a13, 4
    loop a13, .Llook_cells
    mov a13, a5
    ee.vld.128.ip q0, a11, 16
    ee.vld.128.ip q7, a13, 16
    ee.vld.128.ip q1, a12, 16
    ee.vld.128.ip q2, a8, 16
    ee.xorq q0, q0, q7
    ee.xorq q1, q1, q7
    ee.xorq q2, q2, q7
    ee.vld.128.ip q3, a13, 16
    ee.vld.128.ip q4, a13, 16
    ee.vcmp.gt.s8 q3, q0, q3
    ee.vld.128.ip q5, a13, 16
    ee.andq q3, q3, q4
    ee.vld.128.ip q4, a13, 16
    ee.vcmp.gt.s8 q5, q5, q0
    ee.vld.128.ip q6, a13, 16
    ee.andq q5, q5, q4
    ee.vld.128.ip q4, a13, 16
    ee.vcmp.gt.s8 q6, q6, q1
    ee.vld.128.ip q7, a9, 16
    ee.andq q6, q6, q4
    ee.orq q5, q5, q6
    ee.vld.128.ip q6, a13, 16
    ee.andq q5, q5, q7
    ee.vld.128.ip q4, a13, 16
    ee.vcmp.gt.s8 q6, q2, q6
    ee.orq q3, q3, q5
    ee.andq q6, q6, q4
    ee.orq q3, q3, q6
    ee.vst.128.ip q3, a6, 16
.Llook_cells:
    ee.zero.q q0
    ee.vst.128.ip q0, a6, 0
    UNMASK(a15)
.Llook_done:
    retw
    .size ocean_look, . - ocean_look

// How bright the water is in row j of cells: half of how much of each ripple
// and of the bright lines goes into it, what is there without them, and two
// more for shallow or foamy water.
//   ocean_mix(call, j)
    .balign 4
    .type ocean_mix, @function
ocean_mix:
    entry a1, 32
    l32i a4, a2, C_WORK
    extui a5, a3, 0, 1
    AT(a6, a4, W_STATE)
    addx4 a6, a5, a6
    l32i a7, a6, S_MIXED
    beq a7, a3, .Lmix_done
    s32i a3, a6, S_MIXED
    addx2 a5, a5, a5
    slli a5, a5, 5
    AT(a6, a4, W_MIXED)
    add a6, a6, a5
    l32i a13, a2, C_ACROSS
    mull a7, a3, a13
    // The middle one of the three samples of light from cell to cell.
    l32i a8, a2, C_SUN
    addx2 a9, a7, a7
    add a8, a8, a9
    add a8, a8, a13
    // Gases, what the lens leans to, churned water and depth.
    l32i a9, a2, C_FRAME
    addmi a9, a9, 256
    add a9, a9, a7
    l32i a13, a2, C_CELLS
    addx4 a10, a13, a9
    add a10, a10, a13
    addx2 a11, a13, a10
    add a11, a11, a13
    add a12, a11, a13
    AT(a5, a4, K_MIX)
    l32i a13, a2, C_ACROSS
    l32i a2, a2, C_DEPTHS
    srli a13, a13, 3
    addmi a3, a2, 1024
    addmi a4, a2, 2048
    ssai 11
    MASK(a15)
.Lmix_cells:
    mov a14, a5
    ee.vld.l.64.ip q0, a12, 8
    ee.vld.l.64.ip q1, a9, 8
    ee.zero.q q2
    ee.zero.q q3
    ee.vzip.8 q0, q2
    ee.vzip.8 q1, q3
    GATHER(q6, q7, q0, a4)
    ee.ldqa.s16.128.ip a14, 16
    ee.vld.128.ip q2, a14, 16
    ee.vunzip.16 q6, q7
    ee.vld.128.ip q3, a14, 16
    ee.vadds.s16 q7, q7, q2
    ee.vmulas.s16.qacc q6, q1
    movi a7, 10
    ee.vmul.s16 q7, q7, q3
    ee.srcmb.s16.qacc q6, a7, 0
    addmi a7, a6, 768
    GATHER(q4, q5, q0, a3)
    ee.vunzip.8 q6, q7
    GATHER(q2, q3, q0, a2)
    ee.vst.l.64.ip q6, a7, 192
    ee.vst.h.64.ip q6, a7, 0
    ee.vunzip.16 q4, q5
    ee.vunzip.16 q2, q3
    // What the lens leans to gathers more light.
    ee.vld.l.64.ip q6, a10, 8
    ee.zero.q q7
    ee.vld.128.ip q0, a14, 16
    ee.vzip.8 q6, q7
    ee.vld.128.ip q1, a14, 16
    ee.vmul.s16 q6, q6, q0
    ee.vld.128.ip q0, a14, 16
    ee.vsubs.s16 q6, q6, q1
    movi a7, 0
    ee.vrelu.s16 q6, a7, a7
    ee.vld.128.ip q1, a14, 16
    ee.vmin.s16 q6, q6, q0
    ee.zero.qacc
    ee.vmulas.s16.qacc q2, q1
    ee.vmulas.s16.qacc q4, q6
    movi a7, 7
    ee.srcmb.s16.qacc q2, a7, 0
    ee.vld.l.64.ip q6, a8, 8
    ee.zero.q q7
    ee.vld.128.ip q0, a14, 16
    ee.vzip.8 q6, q7
    ee.ldqa.s16.128.ip a14, 16
    ee.vadds.s16 q7, q6, q0
    ee.vld.128.ip q0, a14, 16
    ee.vmulas.s16.qacc q3, q6
    ee.vmulas.s16.qacc q2, q7
    ee.vmulas.s16.qacc q5, q0
    movi a7, 15
    ee.srcmb.s16.qacc q2, a7, 0
    ee.vld.128.ip q0, a14, 16
    ee.ldqa.s16.128.ip a14, 16
    ee.vld.128.ip q1, a14, 16
    ee.vmulas.s16.qacc q4, q7
    ee.vmin.s16 q2, q2, q0
    ee.vmulas.s16.qacc q5, q1
    movi a7, 14
    ee.srcmb.s16.qacc q3, a7, 0
    // And so does moving water.
    ee.vld.l.64.ip q6, a11, 8
    ee.zero.q q7
    ee.vld.128.ip q1, a14, 16
    ee.vzip.8 q6, q7
    ee.vmin.s16 q3, q3, q0
    ee.ldqa.s16.128.ip a14, 16
    ee.vadds.s16 q6, q6, q1
    ee.vld.128.ip q1, a14, 16
    ee.vmulas.s16.qacc q4, q6
    ee.vmulas.s16.qacc q5, q1
    ee.vld.128.ip q1, a14, 16
    ee.srcmb.s16.qacc q6, a7, 0
    ee.vadds.s16 q5, q5, q1
    ee.vld.128.ip q1, a14, 16
    ee.vmin.s16 q6, q6, q0
    ee.vmul.s16 q5, q5, q1
    mov a7, a6
    ee.vunzip.8 q6, q2
    ee.vunzip.8 q5, q3
    ee.vst.l.64.ip q5, a7, 192
    ee.vst.h.64.ip q5, a7, 192
    ee.vst.l.64.ip q6, a7, 192
    ee.vst.h.64.ip q6, a7, 0
    addi a6, a6, 8
    addi a13, a13, -1
    bnez a13, .Lmix_cells
    UNMASK(a15)
.Lmix_done:
    retw
    .size ocean_mix, . - ocean_mix

// The stack of `ocean_shade`.
#define L_J 0
#define L_TILE 4
#define L_END 8
#define L_FOAM0 12
#define L_FOAM1 16
#define L_INKS 20
#define L_NTH 24
#define L_GASES 28
#define L_OPAQUE 32
#define L_TONE 36
#define L_CORNER 40
#define L_STATE 44
#define L_KIND 48
#define L_LIGHT 52
#define L_GRAIN 56
#define L_FIRST 60
// The two rows of cells of each plane that is spread.
#define L_PLANES 64
// Only for the chip that fetches them ahead: the other one keeps registers here.
#define L_RIPPLES 200
#define L_FETCHED 208

// Rows j and j + 1 of a mixed plane, 80 bytes to a row and 96 to a slot. a5 and
// a6 are the slots of the two rows.
#define MIXED(n, plane) \
    addmi a8, a5, (((plane) * 192 + 128) & -256); \
    addi a8, a8, ((plane) * 192 - (((plane) * 192 + 128) & -256)); \
    s32i a8, a1, (L_PLANES + (n) * 8); \
    addmi a8, a6, (((plane) * 192 + 128) & -256); \
    addi a8, a8, ((plane) * 192 - (((plane) * 192 + 128) & -256)); \
    s32i a8, a1, (L_PLANES + (n) * 8 + 4)

// The plane at a9, with the cells of a row in a10.
#define PLANE(n) \
    s32i a9, a1, (L_PLANES + (n) * 8); \
    add a8, a9, a10; \
    s32i a8, a1, (L_PLANES + (n) * 8 + 4)

// Bright light: `hot` red comes on top. From q0 to red in q1, green in q2 and
// blue in q4, with q3 and q5 to q7 for the way. Needs the constants in a4, 0 in
// a8 and 8 in a9; reads what lies at `with` into q7.
#define COLOR(with) \
    ee.vld.128.ip q1, a4, 16; \
    ee.vld.128.ip q2, a4, 16; \
    ee.vmul.s16.ld.incp q3, a4, q1, q0, q1; \
    ee.ldqa.s16.128.ip a4, 16; \
    ee.vsubs.s16.ld.incp q4, a4, q1, q1, q2; \
    ee.vld.128.ip q7, with, 16; \
    ee.vrelu.s16 q1, a8, a8; \
    ee.vmulas.s16.qacc.ld.ip q5, a4, 16, q0, q4; \
    ee.vmin.s16.ld.incp q2, a4, q1, q1, q3; \
    ee.vld.128.ip q3, a4, 16; \
    ee.vmulas.s16.qacc.ld.ip q4, a4, 16, q1, q5; \
    ee.vmul.s16.ld.incp q5, a4, q2, q0, q2; \
    ee.vmul.s16 q4, q0, q4; \
    ee.srcmb.s16.qacc q1, a9, 0; \
    ee.vadds.s16 q2, q2, q3; \
    ee.zero.qacc; \
    ee.vadds.s16 q4, q4, q5

// Where the texture's rows are that the next row of blocks reads for a track,
// whose place the frame has at `track`. The waves bring up others as well, but
// not many.
#ifndef __XTENSA__
#define RIPPLES(track, at) \
    l32i a6, a5, track; \
    extui a7, a6, 24, 8; \
    slli a7, a7, 8; \
    extui a6, a6, 8, 8; \
    add a6, a6, a7; \
    add a6, a6, a8; \
    extui a6, a6, 0, 16; \
    addx2 a6, a6, a9; \
    FAR(a7, a6, (18 + 3) * 512 + 16); \
    andi a7, a7, -64; \
    s32i a7, a1, at
#endif

// Shades block row j and leaves its colours and opacity in `tones`.
//   ocean_shade(call, j)
    .balign 4
    .type ocean_shade, @function
ocean_shade:
    entry a1, 240
    s32i a3, a1, L_J
    mov a10, a2
    mov a11, a3
    call8 ocean_look
    mov a10, a2
    addi a11, a3, 1
    call8 ocean_look

    // The tiles with water in a9, those nothing shows through in a10 and those
    // with too little of it, or with foam, in a11.
    l32i a4, a2, C_WORK
    extui a7, a3, 0, 1
    AT(a5, a4, W_MARKS)
    addi a6, a5, 96
    mov a8, a5
    movnez a5, a6, a7
    movnez a6, a8, a7
    l32i a7, a2, C_LEFTS
    addx4 a7, a3, a7
    l32i a7, a7, 0
    l32i a8, a2, C_RIGHTS
    addx4 a8, a3, a8
    l32i a8, a8, 0
    s32i a7, a1, L_FIRST
    s32i a8, a1, L_END
    addx8 a5, a7, a5
    addx8 a6, a7, a6
    movi a9, 0
    movi a10, 0
    movi a11, 0
.Lsurvey:
    l32i a12, a5, 0
    l32i a13, a5, 4
    l32i a14, a6, 0
    or a12, a12, a13
    l32i a13, a6, 4
    or a12, a12, a14
    // The cell after the tile counts as well.
    l8ui a14, a5, 8
    or a12, a12, a13
    l8ui a13, a6, 8
    or a12, a12, a14
    or a12, a12, a13
    srli a13, a12, 16
    or a12, a12, a13
    srli a13, a12, 8
    or a12, a12, a13
    ssl a7
    movi a14, 1
    SHIFT_UP(a14, a14)
    bbci a12, 0, .Lsurvey_next
    or a9, a9, a14
    bbsi a12, 1, .Lsurvey_thin
    or a10, a10, a14
.Lsurvey_thin:
    extui a12, a12, 1, 3
    beqz a12, .Lsurvey_next
    or a11, a11, a14
.Lsurvey_next:
    addi a5, a5, 8
    addi a6, a6, 8
    addi a7, a7, 1
    blt a7, a8, .Lsurvey

    // Numerals count where there is water, and need foam to be worked out.
    l32i a5, a2, C_TILES
    addx4 a5, a3, a5
    l32i a5, a5, 0
    and a5, a5, a9
    s32i a5, a1, L_INKS
    or a11, a11, a5
    // Calm rows have nothing but opaque water, but for the outer two tiles,
    // which the rim of the glass cuts through.
    l32i a6, a1, L_FIRST
    addi a7, a8, -1
    movi a12, 1
    addi a13, a6, 1
    ssl a13
    SHIFT_UP(a13, a12)
    ssl a7
    SHIFT_UP(a14, a12)
    sub a13, a14, a13
    movi a14, 0
    max a13, a13, a14
    movi a14, -1
    xor a14, a14, a5
    and a14, a14, a10
    and a14, a14, a13
    sub a14, a14, a13
    movi a13, 0
    moveqz a13, a12, a14
    l32i a14, a2, C_CALM
    add a14, a14, a3
    s8i a13, a14, 0

    // The longest run of tiles nothing shows through, the first of them if
    // there are several: from a12 to a13.
    movi a12, 10
    movi a13, 0
    beqz a10, .Lsolid_done
    movi a14, 0
.Lsolid_longer:
    mov a7, a10
    srli a13, a10, 1
    addi a14, a14, 1
    and a10, a10, a13
    bnez a10, .Lsolid_longer
    neg a12, a7
    and a12, a12, a7
    nsau a12, a12
    movi a13, 31
    sub a12, a13, a12
    add a13, a12, a14
.Lsolid_done:
    // From the first to the last tile with foam.
    movi a6, 10
    movi a7, 0
    beqz a11, .Lfoam_done
    neg a6, a11
    and a6, a6, a11
    nsau a6, a6
    nsau a7, a11
    movi a14, 31
    sub a6, a14, a6
    addi a14, a14, 1
    sub a7, a14, a7
.Lfoam_done:
    s32i a6, a1, L_FOAM0
    s32i a7, a1, L_FOAM1
    movi a6, 10
    movi a7, 0
    beqz a9, .Lwet_done
    neg a6, a9
    and a6, a6, a9
    nsau a6, a6
    nsau a7, a9
    movi a14, 31
    sub a6, a14, a6
    addi a14, a14, 1
    sub a7, a14, a7
.Lwet_done:
    slli a10, a7, 4
    or a10, a10, a6
    slli a12, a12, 8
    or a10, a10, a12
    slli a12, a13, 12
    or a10, a10, a12
    AT(a5, a4, W_STATE)
    extui a11, a3, 0, 2
    addx4 a5, a11, a5
    s32i a10, a5, S_SPANS
    movi a10, 0
    s32i a10, a5, S_OPAQUE
    s32i a10, a1, L_OPAQUE

    // Where the row's samples go: 24 to a tile after the first eight, 256 to a
    // row and three rows to a block.
    l32i a5, a2, C_TONES
    addx2 a11, a11, a11
    slli a11, a11, 9
    add a5, a5, a11
    addi a5, a5, 16
    s32i a5, a1, L_TONE

    // Foam-coloured, fully clear samples beside the water, for a neighbour to
    // fade into.
    movi a8, 10
    beq a6, a8, .Lclear_all
    l32i a10, a1, L_FIRST
    mov a11, a6
    l32i a12, a1, L_END
    s32i a6, a1, L_TILE
    s32i a7, a1, L_END
    j .Lclear
.Lclear_all:
    l32i a10, a1, L_FIRST
    l32i a11, a1, L_END
    mov a12, a11
    mov a7, a11
    movi a8, 0
    s32i a8, a1, L_TILE
    s32i a8, a1, L_END
.Lclear:
    // Tiles a10 to a11, then a7 to a12.
    movi a8, -97
    slli a8, a8, 8
    addi a8, a8, 0x56
    s32i a8, a1, L_LIGHT
    MASK(a15)
    addi a8, a1, L_LIGHT
    ee.vldbc.16 q0, a8
    ee.zero.q q1
.Lclear_run:
    bge a10, a11, .Lclear_next
    addx2 a8, a10, a10
    slli a8, a8, 4
    add a8, a5, a8
    addmi a9, a8, 6144
    sub a13, a11, a10
    addx2 a13, a13, a13
    movi a14, 3
.Lclear_row:
    loop a13, .Lclear_cells
    ee.vst.128.ip q0, a8, 16
    ee.vst.128.ip q1, a9, 16
.Lclear_cells:
    slli a10, a13, 4
    sub a8, a8, a10
    sub a9, a9, a10
    addmi a8, a8, 512
    addmi a9, a9, 512
    addi a14, a14, -1
    bnez a14, .Lclear_row
.Lclear_next:
    mov a10, a7
    mov a11, a12
    mov a7, a12
    blt a10, a11, .Lclear_run
    UNMASK(a15)
    l32i a7, a1, L_TILE
    l32i a8, a1, L_END
    blt a7, a8, .Lshade_wet
    retw

.Lshade_wet:
    mov a10, a2
    mov a11, a3
    call8 ocean_mix
    mov a10, a2
    addi a11, a3, 1
    call8 ocean_mix

    // The rows of cells of all the planes.
    STAGE(ocean_shade_planes)
    AT(a5, a4, W_MIXED)
    addi a6, a5, 96
    extui a7, a3, 0, 1
    mov a8, a5
    movnez a5, a6, a7
    movnez a6, a8, a7
    MIXED(0, 0)
    MIXED(1, 1)
    MIXED(2, 2)
    MIXED(3, 3)
    MIXED(12, 4)
    MIXED(13, 5)
    l32i a10, a2, C_ACROSS
    l32i a7, a2, C_CELLS
    mull a5, a3, a10
    l32i a9, a2, C_VIGNETTE
    add a9, a9, a5
    PLANE(8)
    l32i a9, a2, C_FRAME
    addmi a9, a9, 256
    // Light has its three samples from cell to cell already, after the ten
    // planes of the water.
    addx4 a8, a7, a7
    addx2 a8, a8, a9
    addx2 a6, a5, a5
    add a8, a8, a6
    s32i a8, a1, L_LIGHT
    add a9, a9, a5
    PLANE(9)
    add a9, a9, a7
    PLANE(4)
    add a9, a9, a7
    PLANE(5)
    add a9, a9, a7
    PLANE(6)
    add a9, a9, a7
    PLANE(7)
    add a9, a9, a7
    PLANE(14)
    add a9, a9, a7
    PLANE(10)
    add a9, a9, a7
    PLANE(15)
    add a9, a9, a7
    PLANE(16)
    add a9, a9, a7
    PLANE(11)

    // Rows of samples start two above the glass and two left of it.
    addx2 a8, a3, a3
    addi a8, a8, -2
    slli a8, a8, 8
    addi a8, a8, -2
    s32i a8, a1, L_CORNER
#ifndef __XTENSA__
    l32i a5, a2, C_FRAME
    l32i a9, a2, C_NOISE
    RIPPLES(8, L_RIPPLES)
    RIPPLES(12, (L_RIPPLES + 4))
    movi a8, 0
    s32i a8, a1, L_FETCHED
#endif
    movi a8, 0
    s32i a8, a1, L_NTH

    // From here on a3 counts tiles.
.Ltile:
    l32i a3, a1, L_TILE
    l32i a4, a2, C_WORK
    // Tiles are taken in runs of five: with foam in any of them, all look at
    // the gases, and the thresholds for rounding start again.
    l32i a5, a1, L_NTH
    bnez a5, .Ltile_same
    l32i a6, a1, L_FOAM0
    l32i a7, a1, L_FOAM1
    l32i a8, a1, L_END
    max a6, a6, a3
    addi a9, a3, 5
    min a8, a8, a9
    min a7, a7, a8
    movi a8, 0
    movi a9, 1
    bge a6, a7, .Ltile_clean
    mov a8, a9
.Ltile_clean:
    s32i a8, a1, L_GASES
    AT(a5, a4, W_GRAIN)
    l32i a6, a1, L_J
    bbci a6, 0, .Ltile_even
    addi a5, a5, 120
    addmi a5, a5, 512
    addi a5, a5, 88
.Ltile_even:
    s32i a5, a1, L_GRAIN
.Ltile_same:
    // 0 calm, 1 calm but with gases, 2 foam, 3 numerals.
    l32i a8, a1, L_GASES
    l32i a6, a1, L_FOAM0
    l32i a7, a1, L_FOAM1
    blt a3, a6, .Ltile_kind
    bge a3, a7, .Ltile_kind
    movi a8, 2
    l32i a6, a1, L_INKS
    bbc a6, a3, .Ltile_kind
    movi a8, 3
.Ltile_kind:
    s32i a8, a1, L_KIND
    // How many planes that takes.
    movi a9, 9
    add a10, a9, a8
    movi a11, 14
    addi a12, a8, -2
    movgez a10, a11, a12
    addi a12, a8, -3
    movi a11, 17
    movgez a10, a11, a12

    STAGE(ocean_shade_light)
    ssai 0
    movi a6, 2
    AT(a7, a4, K_LIGHT)
    MASK(a15)
    s32i a15, a1, L_STATE
    wur.sar_byte a6
    mov a6, a4
    slli a13, a3, 3
    l32i a5, a1, L_LIGHT
    add a5, a5, a13
    // Light is only spread downwards, which makes it six times as large. The
    // row below is three samples for each cell further on, and the next sample
    // of this one two back from there.
    l32i a12, a2, C_ACROSS
    ee.vld.128.ip q7, a7, 16
    addx2 a11, a12, a12
    ee.vld.128.ip q6, a7, 16
    slli a12, a12, 1
    movi a8, 3
    loop a8, .Llight
    ee.vld.l.64.ip q0, a5, 0
    add a5, a5, a11
    ee.zero.q q1
    ee.vld.h.64.ip q0, a5, 0
    sub a5, a5, a12
    ee.vzip.8 q0, q1
    ee.vadds.s16 q4, q0, q1
    ee.vmul.s16 q2, q0, q7
    ee.vmul.s16 q3, q1, q7
    ee.vadds.s16 q2, q2, q4
    ee.vmul.s16.st.incp q2, a6, q5, q4, q6
    ee.vadds.s16 q3, q3, q4
    ee.vst.128.ip q5, a6, 16
    ee.vst.128.ip q3, a6, 16
.Llight:

    STAGE(ocean_shade_spread)
    // Nine samples between each cell, the ones to its right and below it, and
    // the one across: a sixth, a half and five sixths of the way, 36 times as
    // large.
    addi a9, a1, L_PLANES
    loop a10, .Lspread
    l32i a4, a9, 0
    l32i a5, a9, 4
    mov a8, a7
    add a4, a4, a13
    add a5, a5, a13
    ee.vld.l.64.ip q0, a4, 8
    addi a9, a9, 8
    ee.vld.h.64.ip q0, a4, 0
    ee.zero.q q1
    ee.vld.l.64.ip q2, a5, 8
    ee.vzip.8 q0, q1
    ee.vld.h.64.ip q2, a5, 0
    ee.zero.q q3
    ee.src.q q1, q0, q1
    ee.vzip.8 q2, q3
    ee.vadds.s16 q4, q0, q1
    ee.src.q q3, q2, q3
    ee.vsubs.s16 q5, q1, q0
    ee.vadds.s16 q0, q2, q3
    ee.vsubs.s16 q1, q3, q2
    ee.vadds.s16.ld.incp q6, a8, q2, q4, q0
    ee.vsubs.s16.ld.incp q7, a8, q3, q0, q4
    ee.vadds.s16 q0, q5, q1
    ee.vsubs.s16 q1, q1, q5
    ee.vmul.s16 q2, q2, q6
    ee.vmul.s16 q0, q0, q7
    ee.vmul.s16 q3, q3, q7
    ee.vadds.s16 q1, q1, q1
    ee.vsubs.s16 q4, q2, q0
    ee.vadds.s16 q1, q1, q1
    ee.vadds.s16 q0, q2, q0
    ee.vsubs.s16 q5, q3, q1
    ee.vadds.s16 q1, q3, q1
    ee.vsubs.s16 q6, q4, q5
    ee.vadds.s16.st.incp q6, a6, q5, q4, q5
    ee.vsubs.s16.st.incp q4, a6, q7, q2, q3
    ee.vadds.s16.st.incp q5, a6, q3, q2, q3
    ee.vsubs.s16.st.incp q7, a6, q6, q0, q1
    ee.vadds.s16.st.incp q2, a6, q1, q0, q1
    ee.vst.128.ip q3, a6, 16
    ee.vst.128.ip q6, a6, 16
    ee.vst.128.ip q0, a6, 16
    ee.vst.128.ip q1, a6, 16
.Lspread:

    STAGE(ocean_shade_noise)
    // The ripples that the two tracks carry along, each read from the texture
    // wherever its samples have got to. It holds ripple a in its upper five
    // bits, less 16, then six for ripple g and five for b.
    ssai 11
    l32i a4, a2, C_WORK
    AT(a5, a4, K_NOISE)
    AT(a6, a4, W_X1)
    AT(a7, a4, W_RAMPS)
    AT(a8, a4, W_WAVES)
    l32i a11, a2, C_FRAME
    l32i a12, a1, L_CORNER
    addx2 a13, a3, a3
    addx8 a12, a13, a12
    l32i a13, a11, 8
    l32i a14, a11, 12
    // Eight bits of both are fractions of a texel.
    extui a10, a13, 24, 8
    slli a10, a10, 8
    extui a13, a13, 8, 8
    add a13, a13, a10
    add a13, a13, a12
    extui a10, a14, 24, 8
    slli a10, a10, 8
    extui a14, a14, 8, 8
    add a14, a14, a10
    add a14, a14, a12
    // Two texels to a word.
    extui a13, a13, 1, 15
    extui a14, a14, 1, 15
    l32i a10, a2, C_NOISE
    addx4 a9, a13, a10
    addx4 a10, a14, a10
    movi a11, 0
    movi a12, 9
    loop a12, .Lnoise
    ee.vld.128.ip q0, a6, 288
    ee.vld.128.ip q1, a6, -144
    ee.vld.128.ip q2, a6, 288
    ee.vld.128.ip q3, a6, -416
    ee.vunzip.8 q0, q1
    mov a12, a5
    ee.vld.128.ip q4, a7, 16
    ee.vunzip.8 q2, q3
    ee.vld.128.ip q5, a7, 16
    ee.vzip.8 q1, q3
    ee.vadds.s16.ld.incp q0, a12, q1, q1, q4
    ee.vadds.s16.ld.incp q4, a12, q3, q3, q5
    ee.andq q6, q1, q0
    ee.vmul.s16 q1, q1, q4
    ee.andq q7, q3, q0
    ee.vmul.s16 q3, q3, q4
    ee.vcmp.eq.s16 q6, q6, q0
    ee.vcmp.eq.s16 q7, q7, q0
    GATHER(q0, q2, q1, a9)
    GATHER(q4, q5, q3, a10)
    ee.vunzip.16 q0, q2
    ee.vunzip.16 q4, q5
    ee.xorq q2, q2, q0
    ee.xorq q5, q5, q4
    ee.andq q2, q2, q6
    ee.andq q5, q5, q7
    ee.vld.128.ip q1, a12, 16
    ee.vld.128.ip q6, a12, 16
    ee.xorq q0, q0, q2
    ee.xorq q4, q4, q5
    ee.vld.128.ip q7, a12, 16
    ee.andq q2, q0, q1
    ee.andq q3, q4, q1
    ee.vmul.s16.ld.incp q1, a12, q2, q2, q6
    ee.vmul.s16.ld.incp q5, a12, q3, q3, q7
    nop
    ee.vadds.s16 q2, q2, q3
    ee.andq q3, q4, q1
    ee.vst.128.ip q2, a8, 16
    ee.andq q2, q0, q1
    ee.vld.128.ip q1, a12, 16
    ee.vmul.s16.ld.incp q5, a12, q2, q2, q5
    ee.vmul.s16 q3, q3, q1
    ee.ldqa.s16.128.ip a12, 16
    ee.andq q0, q0, q5
    ee.andq q4, q4, q5
    ee.vmulas.s16.qacc q0, q6
    ee.vmulas.s16.qacc q4, q7
    ee.vadds.s16 q2, q2, q3
    ee.srcmb.s16.qacc q0, a11, 0
    nop
    ee.vst.128.ip q0, a8, 16
    ee.vst.128.ip q2, a8, 16
.Lnoise:

    STAGE(ocean_shade_glow)
#ifndef __XTENSA__
    // For a while there is nothing to wait for, so the cache can fetch one more of
    // the texture's rows. While it does, it has no time for anything else.
    l32i a8, a1, L_FETCHED
    movi a9, 6
    bge a8, a9, .Lnoise_ahead
    extui a9, a8, 0, 1
    addx4 a9, a9, a1
    l32i a9, a9, L_RIPPLES
    srli a10, a8, 1
    slli a10, a10, 9
    add a9, a9, a10
    addi a8, a8, 1
    s32i a8, a1, L_FETCHED
    AHEAD(a9, 8, a10, a11, .Lnoise_ahead)
#endif
    movi a11, 0

    // How bright the water is: how clear it is for the light that comes down
    // through it, and bright lines where the ripple crosses its middle.
    l32i a3, a1, L_KIND
    AT(a5, a4, W_WAVES)
    AT(a6, a4, W_ZERO)
    AT(a7, a4, W_GASES)
    movnez a6, a7, a3
    AT(a3, a4, K_GLOW)
    AT(a7, a4, W_BRIGHT)
    movi a8, 7
    movi a9, 8
    movi a10, 12
    movi a12, -560
    movi a13, -1
    movi a14, 9
    loop a14, .Lglow
    mov a14, a3
    ee.vld.128.ip q0, a5, 16
    ee.vld.128.ip q3, a14, 16
    ee.vld.128.ip q1, a5, 16
    ee.zero.qacc
    ee.vmulas.s16.qacc.ld.ip q4, a14, 16, q0, q3
    ee.vld.128.ip q2, a5, 16
    ee.vmulas.s16.qacc.ld.ip q5, a14, 16, q1, q4
    ee.vld.128.ip q3, a6, 16
    ee.vmulas.s16.qacc.ld.ip q4, a14, 16, q2, q5
    ee.vld.128.ip q5, a14, 16
    ee.vmulas.s16.qacc.ld.ip q7, a14, 16, q3, q4
    ee.vld.128.ip q3, a14, 16
    ee.srcmb.s16.qacc q6, a8, 0
    ee.zero.qacc
    ee.vmulas.s16.qacc.ld.ip q4, a14, 16, q0, q7
    ee.vmin.s16.ld.incp q7, a14, q6, q6, q5
    ee.vmulas.s16.qacc.ld.ip q5, a14, 16, q1, q4
    ee.vadds.s16.ld.incp q4, a14, q6, q6, q3
    ee.vmulas.s16.qacc q2, q7
    ee.vld.128.ip q3, a4, 144
    ee.srcmb.s16.qacc q7, a9, 0
    ee.zero.qacc
    ee.vsubs.s16.ld.incp q5, a14, q7, q7, q5
    ee.vld.128.ip q2, a4, 144
    ee.vrelu.s16 q7, a13, a11
    ee.vmulas.s16.qacc.ld.ip q3, a4, 144, q3, q6
    ee.vmul.s16 q7, q7, q4
    ee.vmulas.s16.qacc.ld.ip q2, a4, 144, q0, q2
    ee.vadds.s16.ld.incp q4, a14, q7, q7, q5
    ee.vmulas.s16.qacc.ld.xp q3, a4, a12, q1, q3
    ee.vrelu.s16 q7, a11, a11
    ee.vld.128.ip q5, a14, 16
    ee.vmulas.s16.qacc q3, q4
    ee.vmulas.s16.qacc q2, q7
    nop
    ee.srcmb.s16.qacc q0, a10, 0
    nop
    ee.vrelu.s16 q0, a11, a11
    nop
    ee.vmin.s16 q0, q0, q5
    ee.vst.128.ip q0, a7, 16
.Lglow:
    l32i a15, a1, L_STATE
    UNMASK(a15)

    l32i a14, a1, L_KIND
    l32i a3, a2, C_WORK
    bgei a14, 2, .Lfoamy

    STAGE(ocean_shade_tint)
    // Colour of deep, calm water: dark blue to turquoise, all of it dimmed by
    // the glass. The panel has only 32 reds and blues and 64 greens; the
    // thresholds spread what is rounded off.
    AT(a5, a3, K_COLOR)
    AT(a6, a3, W_BRIGHT)
    AT(a7, a3, W_VIGNETTE)
    l32i a10, a1, L_GRAIN
    AT(a11, a3, W_COLOR)
    AT(a12, a3, K_TINT)
    movi a8, 0
    movi a13, 9
    movi a14, 9
    MASK(a15)
    loop a14, .Ltint
    mov a4, a5
    ee.vld.128.ip q0, a6, 16
    movi a9, 8
    COLOR(a7)
    mov a4, a12
    ee.vld.128.ip q0, a10, 16
    ee.vld.128.ip q6, a4, 16
    ee.vmulas.s16.qacc q1, q7
    ee.vld.128.ip q3, a4, 16
    ee.vmulas.s16.qacc q0, q6
    movi a9, 20
    ee.srcmb.s16.qacc q1, a13, 0
    ee.zero.qacc
    ee.vmulas.s16.qacc q4, q7
    ee.vmulas.s16.qacc.ld.ip q4, a4, 16, q0, q6
    ee.andq q1, q1, q3
    ee.srcmb.s16.qacc q5, a9, 0
    ee.zero.qacc
    ee.vmulas.s16.qacc.ld.ip q3, a4, 16, q2, q7
    ee.vmulas.s16.qacc q0, q4
    movi a9, 14
    ee.orq q1, q1, q5
    ee.srcmb.s16.qacc q2, a9, 0
    nop
    ee.andq q2, q2, q3
    ee.orq q1, q1, q2
    ee.vst.128.ip q1, a11, 16
.Ltint:
    UNMASK(a15)
    l32i a13, a1, L_TILE
    j .Lopaque

    // How much foam lies over each sample, and how opaque the water is there.
.Lfoamy:
    STAGE(ocean_shade_foam)
    AT(a5, a3, K_FOAM)
    AT(a6, a3, W_WAVES)
    AT(a7, a3, W_THICK)
    AT(a8, a3, W_VEIL)
    AT(a9, a3, W_FOAM)
    movi a10, 0
    movi a11, 10
    movi a12, 8
    movi a13, 14
    movi a14, 9
    MASK(a15)
    ee.zero.accx
    loop a14, .Lfoam
    mov a4, a5
    ee.vld.128.ip q2, a6, 32
    ee.vld.128.ip q0, a7, 144
    ee.vld.128.ip q3, a4, 16
    ee.vld.128.ip q1, a6, 16
    ee.zero.qacc
    ee.vmulas.s16.qacc.ld.ip q4, a4, 16, q0, q3
    ee.vld.128.ip q5, a4, 16
    ee.vmulas.s16.qacc.ld.ip q6, a4, 16, q1, q4
    ee.vld.128.ip q7, a4, 16
    ee.srcmb.s16.qacc q3, a11, 0
    ee.vld.128.ip q4, a7, 144
    ee.vsubs.s16.ld.incp q5, a4, q3, q3, q5
    ee.vmul.s16.ld.incp q7, a4, q0, q0, q7
    ee.vrelu.s16 q3, a10, a10
    ee.zero.qacc
    ee.vsubs.s16.ld.incp q5, a4, q0, q5, q0
    ee.vmin.s16 q3, q3, q6
    ee.vrelu.s16 q0, a10, a10
    ee.vmulas.s16.accx q3, q6
    ee.vmulas.s16.qacc.ld.ip q6, a4, 16, q4, q5
    ee.vst.128.ip q3, a8, 16
    ee.srcmb.s16.qacc q3, a12, 0
    ee.vmin.s16.ld.incp q5, a4, q0, q0, q7
    ee.zero.qacc
    ee.vadds.s16.ld.incp q7, a4, q3, q3, q6
    ee.vmulas.s16.qacc.ld.ip q6, a4, 16, q4, q5
    ee.vrelu.s16 q3, a10, a10
    ee.srcmb.s16.qacc q4, a12, 0
    ee.vsubs.s16.ld.incp q5, a4, q6, q1, q6
    ee.vadds.s16.ld.incp q7, a4, q4, q4, q7
    ee.zero.qacc
    ee.vrelu.s16 q4, a10, a10
    ee.vmulas.s16.qacc.ld.ip q3, a7, 144, q0, q3
    ee.vmulas.s16.qacc q6, q4
    nop
    ee.srcmb.s16.qacc q0, a11, 0
    ee.zero.qacc
    ee.vmulas.s16.qacc.ld.ip q5, a4, 16, q1, q5
    ee.vmulas.s16.qacc.ld.ip q6, a4, 16, q2, q7
    ee.vld.128.ip q7, a4, 16
    ee.srcmb.s16.qacc q4, a12, 0
    ee.zero.qacc
    ee.vsubs.s16 q4, q4, q5
    ee.vsubs.s16 q1, q1, q6
    ee.vmulas.s16.qacc.ld.ip q5, a7, -416, q4, q3
    ee.vrelu.s16 q1, a10, a10
    ee.vmulas.s16.qacc.ld.ip q6, a4, 16, q0, q7
    ee.vmulas.s16.qacc q1, q5
    nop
    ee.srcmb.s16.qacc q0, a13, 0
    nop
    ee.vrelu.s16 q0, a10, a10
    nop
    ee.vmin.s16 q0, q0, q6
    ee.vst.128.ip q0, a9, 16
.Lfoam:
    ee.srs.accx a13, a10, 0
    s32i a13, a1, L_STATE
    UNMASK(a15)

    AT(a12, a3, W_ZERO)
    l32i a14, a1, L_KIND
    bnei a14, 3, .Lcoat

    STAGE(ocean_shade_seek)
    // Finds the numerals through the moving water: first where each sample
    // looks for them.
    AT(a5, a3, K_SEEK)
    AT(a6, a3, W_WAVES)
    AT(a7, a3, W_CHURN)
    AT(a9, a3, W_RAMP)
    AT(a10, a3, W_INK)
    movi a8, 0
    movi a11, 9
    movi a12, 21
    movi a14, 9
    MASK(a15)
    loop a14, .Lseek
    mov a4, a5
    ee.vld.128.ip q0, a6, 16
    ee.vld.128.ip q3, a4, 16
    ee.vld.128.ip q1, a6, 16
    ee.zero.qacc
    ee.vmulas.s16.qacc.ld.ip q4, a4, 16, q0, q3
    ee.vld.128.ip q2, a6, 16
    ee.vmulas.s16.qacc.ld.ip q5, a4, 16, q1, q4
    ee.vld.128.ip q6, a4, 16
    ee.srcmb.s16.qacc q3, a11, 0
    ee.zero.qacc
    ee.vmulas.s16.qacc.ld.ip q7, a4, 16, q1, q5
    ee.vmulas.s16.qacc.ld.ip q4, a4, 16, q0, q6
    ee.vld.128.ip q5, a7, -288
    ee.vmulas.s16.qacc q2, q7
    ee.vadds.s16.ld.incp q6, a4, q5, q5, q4
    ee.srcmb.s16.qacc q4, a11, 0
    ee.zero.qacc
    ee.vld.128.ip q7, a7, 144
    ee.vmulas.s16.qacc.ld.ip q2, a4, 16, q3, q5
    ee.vmulas.s16.qacc.ld.ip q3, a7, 160, q7, q6
    ee.vld.128.ip q1, a4, 16
    ee.srcmb.s16.qacc q0, a12, 0
    ee.zero.qacc
    ee.vsubs.s16 q0, q0, q2
    ee.vmulas.s16.qacc q4, q5
    ee.vmulas.s16.qacc.ld.ip q5, a4, 16, q3, q6
    ee.vrelu.s16 q0, a8, a8
    ee.srcmb.s16.qacc q4, a12, 0
    ee.vmin.s16.ld.incp q6, a4, q0, q0, q1
    ee.vsubs.s16 q4, q4, q2
    ee.ldqa.s16.128.ip a9, 16
    ee.vrelu.s16 q4, a8, a8
    ee.vmulas.s16.qacc q0, q6
    ee.vmin.s16 q4, q4, q1
    ee.vmulas.s16.qacc q4, q5
    nop
    ee.srcmb.s16.qacc q0, a8, 0
    nop
    ee.vst.128.ip q0, a10, 16
.Lseek:
    UNMASK(a15)
    // Then the numerals there, two samples at a time.
    addi a10, a10, -128
    addi a10, a10, -16
    l32i a5, a1, L_CORNER
    l32i a6, a1, L_TILE
    l32i a7, a2, C_GLYPH
    addx2 a6, a6, a6
    addx8 a5, a6, a5
    add a7, a7, a5
    // The waves shift them by twelve at most, either way.
    addmi a7, a7, (-12 * 256)
    addi a7, a7, -12
    movi a14, 36
    loop a14, .Lletters
    l32i a4, a10, 0
    extui a5, a4, 0, 16
    extui a6, a4, 16, 16
    add a5, a5, a7
    add a6, a6, a7
    l8ui a5, a5, 0
    l8ui a6, a6, 0
    s16i a5, a10, 0
    s16i a6, a10, 2
    addi a10, a10, 4
.Lletters:

    // How much of them is left: foam and churned water scatter them, and depth
    // takes them away. Light on top of a letter must not wash it out.
    AT(a5, a3, K_INK)
    AT(a6, a3, W_CHURN)
    AT(a7, a3, W_DEPTH)
    AT(a9, a3, W_WAVES)
    addi a10, a10, -128
    addi a10, a10, -16
    AT(a11, a3, W_FOAM)
    AT(a12, a3, W_BRIGHT)
    movi a14, 9
    MASK(a15)
    loop a14, .Link
    mov a4, a5
    ee.vld.128.ip q0, a6, 16
    ee.vld.128.ip q3, a4, 16
    ee.vld.128.ip q1, a7, 16
    ee.zero.qacc
    ee.vmulas.s16.qacc.ld.ip q4, a4, 16, q0, q3
    ee.vld.128.ip q5, a9, 16
    ee.vmulas.s16.qacc.ld.ip q6, a4, 16, q1, q4
    movi a14, 8
    ee.vld.128.ip q2, a9, 16
    ee.srcmb.s16.qacc q0, a14, 0
    ee.ldqa.s16.128.ip a4, 16
    ee.vmin.s16.ld.incp q7, a4, q0, q0, q6
    ee.vld.128.ip q3, a9, 16
    ee.vmulas.s16.qacc.ld.ip q4, a4, 16, q2, q7
    ee.vld.128.ip q7, a4, 16
    ee.vmulas.s16.qacc q5, q4
    ee.vmulas.s16.qacc.ld.ip q5, a4, 16, q3, q7
    movi a14, 9
    ee.srcmb.s16.qacc q2, a14, 0
    ee.zero.qacc
    ee.vmul.s16.ld.incp q7, a4, q1, q1, q5
    ee.vmulas.s16.qacc q0, q2
    ee.vadds.s16.ld.incp q3, a4, q1, q1, q6
    movi a14, 13
    ee.srcmb.s16.qacc q0, a14, 0
    ee.vmax.s16.ld.incp q5, a4, q1, q1, q3
    ee.vadds.s16 q0, q0, q7
    ee.vld.128.ip q2, a10, 0
    ee.zero.qacc
    ee.vrelu.s16 q0, a8, a8
    ee.vmulas.s16.qacc q2, q1
    ee.vmin.s16 q0, q0, q7
    movi a14, 8
    ee.srcmb.s16.qacc q2, a14, 0
    ee.zero.qacc
    ee.vld.128.ip q3, a11, 16
    ee.vmulas.s16.qacc q2, q0
    ee.vmul.s16.ld.incp q4, a4, q3, q3, q5
    ee.srcmb.s16.qacc q2, a14, 0
    ee.zero.qacc
    ee.vsubs.s16.ld.incp q5, a4, q3, q4, q3
    ee.vld.128.ip q0, a12, 0
    ee.vmulas.s16.qacc q2, q3
    movi a14, 13
    ee.srcmb.s16.qacc q2, a14, 0
    nop
    ee.vsubs.s16 q5, q5, q2
    ee.vsubs.s16 q5, q5, q2
    ee.vmin.s16.st.incp q2, a10, q0, q0, q5
    ee.vst.128.ip q0, a12, 16
.Link:
    UNMASK(a15)
    addi a12, a10, -128
    addi a12, a12, -16

    // The same colour as calm water has, with foam and numerals laid over it.
.Lcoat:
    STAGE(ocean_shade_coat)
    AT(a5, a3, K_COLOR)
    AT(a6, a3, W_BRIGHT)
    AT(a7, a3, W_VIGNETTE)
    l32i a10, a1, L_GRAIN
    AT(a11, a3, W_COLOR)
    AT(a13, a3, W_FOAM)
    movi a8, 0
    movi a14, 9
    MASK(a15)
.Lcoats:
    mov a4, a5
    ee.vld.128.ip q0, a6, 16
    movi a9, 8
    COLOR(a7)
    ee.vmulas.s16.qacc q1, q7
    ee.vld.128.ip q5, a4, 16
    ee.vld.128.ip q0, a13, 16
    movi a9, 15
    ee.srcmb.s16.qacc q1, a9, 0
    ee.zero.qacc
    ee.vmulas.s16.qacc q4, q7
    ee.vsubs.s16 q6, q5, q0
    ee.srcmb.s16.qacc q4, a9, 0
    ee.zero.qacc
    ee.vmulas.s16.qacc q2, q7
    movi a9, 14
    ee.srcmb.s16.qacc q2, a9, 0
    ee.zero.qacc
    ee.vmulas.s16.qacc q7, q0
    movi a9, 8
    ee.srcmb.s16.qacc q5, a9, 0
    ee.zero.qacc
    ee.vmulas.s16.qacc.ld.ip q3, a12, 16, q7, q6
    nop
    ee.srcmb.s16.qacc q7, a9, 0
    ee.zero.qacc
    ee.vld.128.ip q0, a10, 16
    ee.vmulas.s16.qacc.ld.ip q3, a4, 16, q7, q3
    nop
    ee.srcmb.s16.qacc q7, a9, 0
    // Blue, then green, then red without its highest bit first, so that it
    // fits a signed lane.
    ee.zero.qacc
    ee.vmulas.s16.qacc.ld.ip q3, a4, 16, q5, q3
    ee.vmulas.s16.qacc q4, q6
    ee.vmulas.s16.qacc.ld.ip q4, a4, 16, q7, q3
    ee.vld.128.ip q3, a4, 16
    ee.vmulas.s16.qacc q0, q4
    movi a9, 13
    ee.srcmb.s16.qacc q4, a9, 0
    ee.zero.qacc
    ee.vmulas.s16.qacc.ld.ip q3, a4, 16, q5, q3
    ee.vmulas.s16.qacc q2, q6
    ee.vmulas.s16.qacc.ld.ip q2, a4, 16, q7, q3
    ee.vld.128.ip q3, a4, 16
    ee.vmulas.s16.qacc q0, q2
    movi a9, 8
    ee.srcmb.s16.qacc q2, a9, 0
    ee.zero.qacc
    ee.andq q2, q2, q3
    ee.vld.128.ip q3, a4, 16
    ee.orq q4, q4, q2
    ee.vmulas.s16.qacc.ld.ip q3, a4, 16, q5, q3
    ee.vmulas.s16.qacc q1, q6
    ee.vmulas.s16.qacc.ld.ip q1, a4, 16, q7, q3
    ee.vld.128.ip q2, a4, 16
    ee.vmulas.s16.qacc.ld.ip q3, a4, 16, q0, q1
    ee.vld.128.ip q1, a4, 16
    ee.vmulas.s16.qacc q2, q3
    movi a9, 2
    ee.srcmb.s16.qacc q3, a9, 0
    ee.xorq q4, q4, q2
    ee.andq q3, q3, q1
    ee.xorq q4, q4, q3
    ee.vst.128.ip q4, a11, 16
    addi a14, a14, -1
    bnez a14, .Lcoats
    UNMASK(a15)

    // Puts the samples back into rows: words of two, twelve for eight cells.
    l32i a13, a1, L_TILE
    l32i a14, a1, L_STATE
    movi a12, 72
    slli a12, a12, 10
    beq a14, a12, .Lopaque
    movi a12, 1
    j .Lweave
.Lopaque:
    movi a12, 1
    ssl a13
    SHIFT_UP(a12, a12)
    l32i a14, a1, L_OPAQUE
    or a14, a14, a12
    s32i a14, a1, L_OPAQUE
    movi a12, 0
.Lweave:
    STAGE(ocean_shade_rows)
    AT(a5, a3, W_COLOR)
    l32i a7, a1, L_TONE
    addx2 a6, a13, a13
    slli a6, a6, 4
    add a7, a7, a6
    MASK(a15)
    movi a6, 2
    wur.sar_byte a6
.Lweave_plane:
    mov a6, a7
    movi a14, 3
.Lweave_row:
    ee.vld.128.ip q0, a5, 48
    ee.vld.128.ip q1, a5, 48
    ee.vld.128.ip q2, a5, -80
    ee.orq q3, q0, q0
    ee.orq q4, q1, q1
    ee.orq q5, q2, q2
    ee.vzip.16 q0, q1
    ee.src.q q3, q3, q3
    ee.vzip.16 q4, q5
    ee.vzip.16 q2, q3
    ee.movi.32.a q0, a8, 0
    ee.movi.32.a q2, a9, 0
    ee.movi.32.a q4, a10, 1
    ee.movi.32.a q0, a11, 2
    s32i a8, a6, 0
    s32i a9, a6, 4
    s32i a10, a6, 8
    s32i a11, a6, 12
    ee.movi.32.a q2, a8, 2
    ee.movi.32.a q4, a9, 3
    ee.movi.32.a q1, a10, 0
    ee.movi.32.a q3, a11, 0
    s32i a8, a6, 16
    s32i a9, a6, 20
    s32i a10, a6, 24
    s32i a11, a6, 28
    ee.movi.32.a q5, a8, 1
    ee.movi.32.a q1, a9, 2
    ee.movi.32.a q3, a10, 2
    ee.movi.32.a q5, a11, 3
    s32i a8, a6, 32
    s32i a9, a6, 36
    s32i a10, a6, 40
    s32i a11, a6, 44
    addmi a6, a6, 512
    addi a14, a14, -1
    bnez a14, .Lweave_row
    // Their opacity the same way, unless nothing shows through.
    addmi a7, a7, 6144
    beqz a12, .Lweave_opaque
    AT(a5, a3, W_VEIL)
    movi a12, 0
    addi a13, a13, 16
    blti a13, 32, .Lweave_plane
    j .Lweave_done
.Lweave_opaque:
    bgei a13, 16, .Lweave_done
    AT(a5, a3, (K_FOAM + 48))
    ee.vld.128.ip q0, a5, 0
    movi a14, 3
    loop a14, .Lweave_done
    ee.vst.128.ip q0, a7, 16
    ee.vst.128.ip q0, a7, 16
    ee.vst.128.ip q0, a7, 0
    addi a7, a7, -32
    addmi a7, a7, 512
.Lweave_done:
    UNMASK(a15)

    l32i a5, a1, L_NTH
    l32i a6, a1, L_GRAIN
    addi a5, a5, 1
    addi a6, a6, 127
    addi a6, a6, 17
    s32i a6, a1, L_GRAIN
    addi a7, a5, -5
    movi a8, 0
    moveqz a5, a8, a7
    s32i a5, a1, L_NTH
    l32i a3, a1, L_TILE
    l32i a4, a1, L_END
    addi a3, a3, 1
    s32i a3, a1, L_TILE
    blt a3, a4, .Ltile

    // Which tiles let nothing through after all.
    l32i a3, a1, L_J
    l32i a4, a2, C_WORK
    AT(a5, a4, W_STATE)
    extui a3, a3, 0, 2
    addx4 a5, a3, a5
    l32i a6, a1, L_OPAQUE
    s32i a6, a5, S_OPAQUE
    retw
    .size ocean_shade, . - ocean_shade

// Shades rows of blocks on the core that works out the water, while it has time
// to spare, and lays them by for the painter. All of the memory it works in is
// on the chip, and lent: the tables come from the painter's.
//
// Rows with little water are not worth the way there and back, so it starts
// where at least three quarters of the cells have some, or earlier if the last
// ones would be from `end` on, where only half of the rows are painted.
// Returns the first row, and how many there are in the upper half.
//   ocean_lay_by(call, first, rows, store, tables, end)
    .balign 4
    .global ocean_lay_by
    .type ocean_lay_by, @function
ocean_lay_by:
    entry a1, 48
    s32i a7, a1, 0
    l32i a7, a2, C_WORK
    AT(a8, a7, W_ZERO)
    movi a9, 90
    MASK(a15)
    loop a9, .Llay_tables
    ee.vld.128.ip q0, a6, 16
    ee.vld.128.ip q1, a6, 16
    ee.vst.128.ip q0, a8, 16
    ee.vst.128.ip q1, a8, 16
.Llay_tables:
    UNMASK(a15)
    // How thick the water is comes seventh.
    l32i a8, a2, C_FRAME
    l32i a9, a2, C_CELLS
    addmi a8, a8, 256
    addx2 a9, a9, a9
    addx2 a8, a9, a8
    l32i a9, a2, C_ACROSS
    mull a9, a9, a3
    add a8, a8, a9
    mov a14, a3
    l32i a13, a2, C_DOWN
.Llay_narrow:
    movi a10, 0
    l32i a9, a2, C_ACROSS
    srli a9, a9, 2
    loop a9, .Llay_cells
    l32i a11, a8, 0
    addi a8, a8, 4
    addi a12, a10, 1
    movnez a10, a12, a11
.Llay_cells:
    // Four words of five.
    l32i a11, a2, C_ACROSS
    movi a12, 5
    quou a11, a11, a12
    bge a10, a11, .Llay_wide
    addi a3, a3, 1
    blt a3, a13, .Llay_narrow
.Llay_wide:
    l32i a9, a1, 0
    sub a9, a9, a4
    min a3, a3, a9
    max a3, a3, a14
    sub a13, a13, a3
    min a4, a4, a13
    s32i a4, a1, 0
    s32i a3, a1, 4
    s32i a4, a1, 8
    beqz a4, .Llay_done
    mov a10, a2
    call8 ocean_open
    AT(a6, a7, W_STATE)
.Llay_row:
    // The place for it is fetched meanwhile.
    AHEAD(a5, 37, a8, a9, .Llay_busy)
    mov a10, a2
    mov a11, a3
    call8 ocean_shade
    extui a8, a3, 0, 2
    addx4 a9, a8, a6
    l32i a10, a9, S_SPANS
    l32i a11, a9, S_OPAQUE
    l32i a12, a2, C_CALM
    add a12, a12, a3
    l8ui a12, a12, 0
    s32i a10, a5, D_SPANS
    s32i a11, a5, D_OPAQUE
    s32i a12, a5, D_CALM
    addi a5, a5, D_COLORS
    addx2 a8, a8, a8
    slli a8, a8, 9
    l32i a9, a2, C_TONES
    add a8, a8, a9
    addmi a9, a8, 6144
    movi a10, 24
    movi a11, 48
    MASK(a15)
    loop a10, .Llay_colors
    ee.vld.128.ip q0, a8, 16
    ee.vld.128.ip q1, a8, 16
    ee.vld.128.ip q2, a8, 16
    ee.vld.128.ip q3, a8, 16
    ee.vst.128.ip q0, a5, 16
    ee.vst.128.ip q1, a5, 16
    ee.vst.128.ip q2, a5, 16
    ee.vst.128.ip q3, a5, 16
.Llay_colors:
    loop a11, .Llay_opacity
    ee.vld.128.ip q0, a9, 16
    ee.vld.128.ip q1, a9, 16
    ee.vunzip.8 q0, q1
    ee.vst.128.ip q0, a5, 16
.Llay_opacity:
    UNMASK(a15)
    l32i a4, a1, 0
    addi a3, a3, 1
    addi a4, a4, -1
    s32i a4, a1, 0
    bnez a4, .Llay_row
.Llay_done:
    l32i a2, a1, 4
    l32i a3, a1, 8
    slli a3, a3, 16
    or a2, a2, a3
    retw
    .size ocean_lay_by, . - ocean_lay_by

// Puts row j of blocks, which the other core has shaded, where `ocean_shade`
// would leave it.
//   ocean_pick_up(call, j, row)
    .balign 4
    .type ocean_pick_up, @function
ocean_pick_up:
    entry a1, 32
    l32i a5, a2, C_WORK
    AT(a6, a5, W_STATE)
    extui a8, a3, 0, 2
    addx4 a6, a8, a6
    l32i a9, a4, D_SPANS
    l32i a10, a4, D_OPAQUE
    l32i a11, a4, D_CALM
    s32i a9, a6, S_SPANS
    s32i a10, a6, S_OPAQUE
    l32i a12, a2, C_CALM
    add a12, a12, a3
    s8i a11, a12, 0
    addi a4, a4, D_COLORS
    addx2 a8, a8, a8
    slli a8, a8, 9
    l32i a9, a2, C_TONES
    add a8, a8, a9
    addmi a9, a8, 6144
    movi a10, 24
    movi a11, 48
    MASK(a15)
    loop a10, .Lpick_colors
    ee.vld.128.ip q0, a4, 16
    ee.vld.128.ip q1, a4, 16
    ee.vld.128.ip q2, a4, 16
    ee.vld.128.ip q3, a4, 16
    ee.vst.128.ip q0, a8, 16
    ee.vst.128.ip q1, a8, 16
    ee.vst.128.ip q2, a8, 16
    ee.vst.128.ip q3, a8, 16
.Lpick_colors:
    loop a11, .Lpick_opacity
    ee.vld.128.ip q0, a4, 16
    ee.zero.q q1
    ee.vzip.8 q0, q1
    ee.vst.128.ip q0, a9, 16
    ee.vst.128.ip q1, a9, 16
.Lpick_opacity:
    UNMASK(a15)
    retw
    .size ocean_pick_up, . - ocean_pick_up

// Between two rows of samples, eight at a time: green, red and blue at once,
// each rounded up or down by `ups`.
//   ocean_between(a, b, out, vectors, constants, ups)
    .balign 4
    .type ocean_between, @function
ocean_between:
    entry a1, 32
    ssai 11
    MASK(a15)
    ee.vld.128.ip q4, a6, 16
    ee.vld.128.ip q6, a6, 16
    ee.vld.128.ip q7, a6, 16
    ee.vld.128.ip q5, a7, 0
    ee.vld.128.ip q0, a2, 16
    ee.vld.128.ip q1, a3, 16
    loop a5, .Lbetween
    ee.xorq q2, q0, q1
    ee.andq q3, q0, q1
    ee.andq q0, q2, q4
    ee.xorq q3, q3, q6
    ee.vmul.u16.ld.incp q1, a3, q0, q0, q7
    ee.andq q2, q2, q5
    ee.vadds.s16.ld.incp q0, a2, q3, q3, q0
    ee.vadds.s16 q3, q3, q2
    ee.xorq q3, q3, q6
    ee.vst.128.ip q3, a4, 16
.Lbetween:
    UNMASK(a15)
    retw
    .size ocean_between, . - ocean_between

// Between each sample of a row and the next one, the same way.
//   ocean_beside(row, out, vectors, constants, ups)
    .balign 4
    .type ocean_beside, @function
ocean_beside:
    entry a1, 32
    ssai 11
    movi a7, 2
    MASK(a15)
    wur.sar_byte a7
    ee.vld.128.ip q4, a5, 16
    ee.vld.128.ip q6, a5, 16
    ee.vld.128.ip q7, a5, 16
    ee.vld.128.ip q5, a6, 0
    ee.vld.128.ip q0, a2, 16
    ee.vld.128.ip q1, a2, 16
    loop a4, .Lbeside
    ee.src.q q2, q0, q1
    ee.xorq q3, q0, q2
    ee.andq q2, q0, q2
    ee.orq q0, q1, q1
    ee.andq q1, q3, q4
    ee.xorq q2, q2, q6
    ee.vmul.u16 q1, q1, q7
    ee.andq q3, q3, q5
    ee.vadds.s16.ld.incp q1, a2, q2, q2, q1
    ee.vadds.s16 q2, q2, q3
    ee.xorq q2, q2, q6
    ee.vst.128.ip q2, a3, 16
.Lbeside:
    UNMASK(a15)
    retw
    .size ocean_beside, . - ocean_beside

// Lays eight pixels, q1, over those at `to`, by their opacity of 32 in q0. Red
// and blue go together: red stays a signed lane without its highest bit. Needs
// the constants at `from` and 5 in `five`.
#define BLEND(to, from, five) \
    ee.vld.128.ip q3, from, 16; \
    ee.vld.128.ip q5, from, 16; \
    ee.vsubs.s16 q3, q3, q0; \
    ee.vld.128.ip q2, to, 0; \
    ee.xorq q6, q1, q5; \
    ee.vld.128.ip q4, from, 16; \
    ee.xorq q7, q2, q5; \
    ee.andq q6, q6, q4; \
    ee.andq q7, q7, q4; \
    ee.zero.qacc; \
    ee.vmulas.s16.qacc q6, q0; \
    ee.vmulas.s16.qacc.ld.ip q7, from, -48, q7, q3; \
    nop; \
    ee.srcmb.s16.qacc q6, five, 0; \
    ee.zero.qacc; \
    ee.andq q6, q6, q4; \
    ee.andq q1, q1, q7; \
    ee.xorq q6, q6, q5; \
    ee.andq q2, q2, q7; \
    ee.vmulas.s16.qacc q1, q0; \
    ee.vmulas.s16.qacc q2, q3; \
    nop; \
    ee.srcmb.s16.qacc q1, five, 0; \
    nop; \
    ee.andq q1, q1, q7; \
    ee.orq q1, q1, q6; \
    ee.vst.128.ip q1, to, 16

// Blackens `count` pairs of pixels.
//   ocean_dark(at, count)
    .balign 4
    .type ocean_dark, @function
ocean_dark:
    entry a1, 32
    movi a7, 0
    neg a4, a2
    extui a4, a4, 2, 2
    min a4, a4, a3
    sub a3, a3, a4
    loopnez a4, .Ldark_head
    s32i a7, a2, 0
    addi a2, a2, 4
.Ldark_head:
    srli a4, a3, 2
    extui a3, a3, 0, 2
    beqz a4, .Ldark_rest
    MASK(a15)
    ee.zero.q q0
    loop a4, .Ldark_middle
    ee.vst.128.ip q0, a2, 16
.Ldark_middle:
    UNMASK(a15)
.Ldark_rest:
    loopnez a3, .Ldark_tail
    s32i a7, a2, 0
    addi a2, a2, 4
.Ldark_tail:
    retw
    .size ocean_dark, . - ocean_dark

// The dial and the boat in row `line`, in pairs of pixels from a5 to a6. `out`
// is where the row starts.
//   ocean_dial(call, line, out, from, to)
    .balign 4
    .type ocean_dial, @function
ocean_dial:
    entry a1, 48
    bge a5, a6, .Ldial_done
    // The first pair of this row that a round glass shows, a few off that of
    // the row before: within 234 pixels of the middle, here in halves of one.
    l32i a7, a2, C_WORK
    AT(a7, a7, W_STATE)
    l32i a12, a7, S_EDGE
    movi a8, 465
    slli a9, a3, 1
    sub a9, a9, a8
    mull a9, a9, a9
    l32i a10, a2, C_REACH
    sub a10, a10, a9
    movi a11, 467
.Ldial_outwards:
    beqz a12, .Ldial_inwards
    slli a9, a12, 2
    sub a9, a11, a9
    mull a9, a9, a9
    blt a10, a9, .Ldial_inwards
    addi a12, a12, -1
    j .Ldial_outwards
.Ldial_inwards:
    slli a9, a12, 2
    sub a9, a11, a9
    addi a9, a9, -4
    mull a9, a9, a9
    bge a10, a9, .Ldial_edge
    addi a12, a12, 1
    j .Ldial_inwards
.Ldial_edge:
    s32i a12, a7, S_EDGE
    l32i a7, a2, C_HALF
    sub a7, a7, a12
    // What lies outside is black, and stays in the memory it is in.
    max a12, a12, a5
    min a7, a7, a6
    min a12, a12, a6
    max a7, a7, a12
    addx4 a10, a5, a4
    sub a11, a12, a5
    mov a5, a12
    beqz a11, .Ldial_left
    call8 ocean_dark
.Ldial_left:
    addx4 a10, a7, a4
    sub a11, a6, a7
    mov a6, a7
    beqz a11, .Ldial_right
    call8 ocean_dark
.Ldial_right:
    bge a5, a6, .Ldial_done
    // Rows of pairs of pixels; the numerals have a picture of their own.
    l32i a8, a2, C_HALF
    l32i a9, a2, C_BAND
    slli a8, a8, 2
    l32i a7, a2, C_PICTURE
    sub a9, a3, a9
    movi a10, BAND_ROWS
    bltu a9, a10, .Ldial_band
    l32i a7, a2, C_GROUND
    mov a9, a3
.Ldial_band:
    mull a9, a9, a8
    addx4 a8, a5, a4
    add a7, a7, a9
    addx4 a7, a5, a7
    sub a10, a6, a5
    // Up to three words, until the vectors can start.
    neg a9, a8
    extui a9, a9, 2, 2
    min a9, a9, a10
    sub a10, a10, a9
    loopnez a9, .Ldial_head
    l32i a11, a7, 0
    addi a7, a7, 4
    s32i a11, a8, 0
    addi a8, a8, 4
.Ldial_head:
    srli a9, a10, 2
    extui a10, a10, 0, 2
    beqz a9, .Ldial_rest
    MASK(a15)
    ee.ld.128.usar.ip q0, a7, 16
    loop a9, .Ldial_middle
    ee.vld.128.ip q1, a7, 16
    ee.src.q.qup q2, q0, q1
    ee.vst.128.ip q2, a8, 16
.Ldial_middle:
    UNMASK(a15)
    addi a7, a7, -16
.Ldial_rest:
    loopnez a10, .Ldial_tail
    l32i a11, a7, 0
    addi a7, a7, 4
    s32i a11, a8, 0
    addi a8, a8, 4
.Ldial_tail:
#ifndef __XTENSA__
    // Meanwhile the cache can fetch the same of the next row.
    sub a9, a6, a5
    movi a10, 24
    blt a9, a10, .Ldial_ahead
    movi a8, FETCHER
    l32i a10, a8, 0
    bbci a10, 1, .Ldial_ahead
    slli a9, a9, 2
    sub a7, a7, a9
    l32i a10, a2, C_HALF
    addx4 a7, a10, a7
    andi a7, a7, -64
    s32i a7, a8, 4
    addi a9, a9, 64
    andi a9, a9, -64
    s32i a9, a8, 8
    movi a10, 1
    s32i a10, a8, 0
.Ldial_ahead:
#endif

    // The boat's picture has 84 pixels to each of its 84 rows, and says where
    // each of them starts and ends.
    l32i a7, a2, C_FRAME
    l32i a8, a2, C_BOAT
    add a7, a7, a8
    movi a8, 1024
    slli a8, a8, 5
    add a8, a7, a8
    addmi a9, a8, 1024
    l32i a10, a9, 0
    l32i a11, a9, 4
    sub a3, a3, a11
    movi a11, 84
    bgeu a3, a11, .Ldial_done
    addx4 a8, a3, a8
    l32i a12, a8, 0
    addmi a8, a8, 512
    l32i a13, a8, 0
    // In pixels of the dial.
    add a12, a12, a10
    add a13, a13, a10
    slli a5, a5, 1
    slli a6, a6, 1
    max a12, a12, a5
    min a13, a13, a6
    bge a12, a13, .Ldial_done
    mull a3, a3, a11
    sub a3, a3, a10
    // Whole vectors of the row of pixels, with nothing laid over what is not
    // the boat's.
    addx2 a8, a12, a4
    extui a9, a8, 1, 3
    sub a12, a12, a9
    addx2 a8, a12, a4
    add a3, a3, a12
    addx2 a7, a3, a7
    addmi a10, a7, 16384
    sub a13, a13, a12
    addi a14, a13, 7
    srli a14, a14, 3
    // Its opacity goes to the chip first, less what is on either side of it.
    l32i a6, a2, C_WORK
    AT(a5, a6, W_ROWS)
    AT(a6, a6, K_BLEND)
    mov a11, a5
    MASK(a15)
    ee.ld.128.usar.ip q0, a10, 16
    loop a14, .Ldial_veil
    ee.vld.128.ip q1, a10, 16
    ee.src.q.qup q2, q0, q1
    ee.vst.128.ip q2, a11, 16
.Ldial_veil:
    movi a3, 0
    mov a11, a5
    loopnez a9, .Ldial_before
    s16i a3, a11, 0
    addi a11, a11, 2
.Ldial_before:
    addx2 a11, a13, a5
    slli a9, a14, 3
    sub a9, a9, a13
    loopnez a9, .Ldial_after
    s16i a3, a11, 0
    addi a11, a11, 2
.Ldial_after:
    movi a11, 5
    loop a14, .Ldial_boat
    ee.vld.128.ip q1, a7, 16
    ee.vld.128.ip q2, a7, 0
    ee.vld.128.ip q0, a5, 16
    ee.src.q q1, q1, q2
    BLEND(a8, a6, a11)
.Ldial_boat:
    UNMASK(a15)
.Ldial_done:
    retw
    .size ocean_dial, . - ocean_dial

// The stack of `ocean_flood`, which `ocean_shore` looks at as well.
#define F_OUT 0
#define F_ROW_A 4
#define F_ROW_B 8
#define F_BLOCK_A 12
#define F_BLOCK_B 16
#define F_COLORS 20
#define F_ODD 24
#define F_LEFT 28
#define F_RIGHT 32
#define F_FROM 36
#define F_TO 40
#define F_LAST 44

// Rows of samples that lie between those of `tones`: colours, what lies between
// each of them and the next, and the same for opacity.
#define R_COLORS W_ROWS
#define R_BESIDE (W_ROWS + 512)
#define R_COVERS (W_ROWS + 1024)
#define R_VEILS (W_ROWS + 1536)

// Lays samples `from` to `to` over the dial, two pixels each. `frame` is the
// stack of `ocean_flood`.
//   ocean_shore(call, frame, from, to)
    .balign 4
    .type ocean_shore, @function
ocean_shore:
    entry a1, 80
    // Vectors of pixels start at every fourth sample.
    l32i a6, a3, F_OUT
    srli a7, a6, 2
    add a7, a7, a4
    extui a7, a7, 0, 2
    sub a7, a4, a7
    s32i a7, a1, 32
    // Their opacity, from the vector of samples that holds the first of them.
    addi a8, a7, 10
    srli a8, a8, 3
    addi a9, a5, 17
    srli a9, a9, 3
    sub a9, a9, a8
    s32i a9, a1, 36
    slli a8, a8, 4
    s32i a8, a1, 40
    l32i a6, a2, C_WORK
    l32i a10, a3, F_ROW_A
    l32i a11, a3, F_ROW_B
    add a10, a10, a8
    add a11, a11, a8
    addmi a10, a10, 6144
    addmi a11, a11, 6144
    AT(a12, a6, R_COVERS)
    add a12, a12, a8
    addi a13, a9, 1
    AT(a14, a6, (K_LINE + 48))
    AT(a15, a6, (W_STATE + S_UPS + 48))
    call8 ocean_between
    l32i a8, a1, 40
    AT(a10, a6, R_COVERS)
    AT(a11, a6, R_VEILS)
    add a10, a10, a8
    add a11, a11, a8
    l32i a12, a1, 36
    AT(a13, a6, (K_LINE + 48))
    AT(a14, a6, (W_STATE + S_UPS + 32))
    l32i a8, a3, F_ODD
    slli a8, a8, 4
    add a14, a14, a8
    call8 ocean_beside

    AT(a8, a6, (R_COVERS + 20))
    AT(a9, a6, (R_VEILS + 20))
    // The last pixel of an opaque run does not fade into the next tile.
    l32i a10, a3, F_LAST
    blt a10, a4, .Lshore_fades
    bge a10, a5, .Lshore_fades
    addx2 a10, a10, a9
    movi a11, 32
    s16i a11, a10, 0
.Lshore_fades:
    // Nothing on either side.
    l32i a7, a1, 32
    addx2 a8, a7, a8
    addx2 a9, a7, a9
    movi a10, 0
    sub a11, a4, a7
    mov a12, a8
    mov a13, a9
    loopnez a11, .Lshore_before
    s16i a10, a12, 0
    s16i a10, a13, 0
    addi a12, a12, 2
    addi a13, a13, 2
.Lshore_before:
    sub a11, a5, a7
    addx2 a12, a11, a8
    addx2 a13, a11, a9
    addi a14, a11, 7
    srli a14, a14, 3
    slli a15, a14, 3
    sub a11, a15, a11
    loopnez a11, .Lshore_after
    s16i a10, a12, 0
    s16i a10, a13, 0
    addi a12, a12, 2
    addi a13, a13, 2
.Lshore_after:

    // Sixteen pixels at a time.
    l32i a10, a3, F_COLORS
    addx2 a10, a7, a10
    addi a10, a10, 20
    AT(a11, a6, (R_BESIDE + 20))
    addx2 a11, a7, a11
    l32i a12, a3, F_OUT
    addx4 a12, a7, a12
    AT(a5, a6, K_DISC)
    AT(a6, a6, K_BLEND)
    movi a4, 512
    movi a3, 5
    movi a7, 0
    MASK(a15)
    ee.ld.128.usar.ip q0, a8, 0
.Lshore:
    ee.vld.128.ip q0, a8, 16
    ee.vld.128.ip q1, a8, 0
    ee.vld.128.ip q2, a9, 16
    ee.vld.128.ip q3, a9, 0
    ee.src.q q0, q0, q1
    ee.vld.128.ip q7, a5, 0
    ee.src.q q2, q2, q3
    ee.zero.accx
    ee.vzip.16 q0, q2
    ee.vmulas.s16.accx q0, q7
    ee.vmulas.s16.accx q2, q7
    ee.vld.128.ip q1, a10, 16
    ee.srs.accx a13, a7, 0
    ee.vld.128.ip q4, a11, 16
    beqz a13, .Lshore_clear
    ee.vld.128.ip q3, a10, 0
    ee.vld.128.ip q5, a11, 0
    ee.src.q q1, q1, q3
    ee.src.q q4, q4, q5
    ee.vzip.16 q1, q4
    beq a13, a4, .Lshore_opaque
    mov a13, a1
    ee.vst.128.ip q2, a13, 16
    ee.vst.128.ip q4, a13, -16
    BLEND(a12, a6, a3)
    ee.vld.128.ip q0, a13, 16
    ee.vld.128.ip q1, a13, 0
    BLEND(a12, a6, a3)
    addi a14, a14, -1
    bnez a14, .Lshore
    j .Lshore_done
.Lshore_clear:
    addi a12, a12, 32
    addi a14, a14, -1
    bnez a14, .Lshore
    j .Lshore_done
.Lshore_opaque:
    ee.vst.128.ip q1, a12, 16
    ee.vst.128.ip q4, a12, 16
    addi a14, a14, -1
    bnez a14, .Lshore
.Lshore_done:
    UNMASK(a15)
    retw
    .size ocean_shore, . - ocean_shore

// One row of pixels where there may be water. `out` is where it starts.
//   ocean_flood(call, line, out)
    .balign 4
    .type ocean_flood, @function
ocean_flood:
    entry a1, 80
    s32i a4, a1, F_OUT
    // The rows of samples above and below it, and the rows of blocks they are
    // in. Samples start two rows above the glass, three rows to a block.
    extui a5, a3, 0, 1
    s32i a5, a1, F_ODD
    srli a6, a3, 1
    addi a6, a6, 2
    add a7, a6, a5
    movi a8, 171
    mull a9, a6, a8
    mull a10, a7, a8
    srli a9, a9, 9
    srli a10, a10, 9
    s32i a9, a1, F_BLOCK_A
    s32i a10, a1, F_BLOCK_B
    l32i a11, a2, C_TONES
    // Four rows of blocks go round.
    srli a12, a9, 2
    addx2 a12, a12, a12
    slli a12, a12, 2
    sub a12, a6, a12
    slli a12, a12, 9
    add a12, a12, a11
    s32i a12, a1, F_ROW_A
    srli a12, a10, 2
    addx2 a12, a12, a12
    slli a12, a12, 2
    sub a12, a7, a12
    slli a12, a12, 9
    add a12, a12, a11
    s32i a12, a1, F_ROW_B
    // Shades what is missing.
    l32i a4, a2, C_WORK
    AT(a5, a4, W_STATE)
    l32i a6, a5, S_BLOCK
    addi a7, a9, -1
    addi a6, a6, 1
    bge a6, a7, .Lflood_follows
    mov a6, a9
.Lflood_follows:
    l32i a7, a1, F_BLOCK_B
    blt a7, a6, .Lflood_shaded
    s32i a6, a5, S_BLOCK
    mov a10, a2
    mov a11, a6
    // Unless the other core has done it.
    l32i a12, a2, C_LAID_FROM
    l32i a13, a2, C_LAID_ROWS
    sub a12, a6, a12
    bgeu a12, a13, .Lflood_shade
    // 2368 bytes to a row.
    l32i a13, a2, C_LAID
    addx8 a14, a12, a12
    addx4 a12, a14, a12
    slli a12, a12, 6
    add a12, a13, a12
    call8 ocean_pick_up
    addi a6, a6, 1
    j .Lflood_follows
.Lflood_shade:
    call8 ocean_shade
    addi a6, a6, 1
    j .Lflood_follows
.Lflood_shaded:

    l32i a8, a1, F_BLOCK_A
    extui a8, a8, 0, 2
    extui a9, a7, 0, 2
    addx4 a8, a8, a5
    addx4 a9, a9, a5
    l32i a6, a8, S_SPANS
    l32i a7, a9, S_SPANS
    l32i a10, a8, S_OPAQUE
    l32i a11, a9, S_OPAQUE
    and a5, a10, a11
    // Tiles with water in either row, and those nothing shows through in both.
    extui a8, a6, 0, 4
    extui a9, a7, 0, 4
    min a8, a8, a9
    extui a9, a6, 4, 4
    extui a10, a7, 4, 4
    max a9, a9, a10
    blt a8, a9, .Lflood_wet
.Lflood_none:
    mov a10, a2
    mov a11, a3
    l32i a12, a1, F_OUT
    l32i a13, a2, C_LOW
    l32i a14, a2, C_HIGH
    call8 ocean_dial
    retw
.Lflood_wet:
    // From here on in samples, two left of the tiles, and no further than the
    // row goes.
    l32i a10, a2, C_LOW
    l32i a11, a2, C_HIGH
    addx2 a8, a8, a8
    slli a8, a8, 3
    addi a8, a8, -2
    max a8, a8, a10
    s32i a8, a1, F_LEFT
    addx2 a9, a9, a9
    slli a9, a9, 3
    addi a9, a9, -2
    min a9, a9, a11
    s32i a9, a1, F_RIGHT
    bge a8, a9, .Lflood_none
    movi a12, -1
    s32i a12, a1, F_LAST
    extui a10, a6, 8, 4
    extui a11, a7, 8, 4
    max a10, a10, a11
    srli a11, a6, 12
    srli a12, a7, 12
    min a11, a11, a12
    bge a10, a11, .Lflood_search
    // The run that is known, and whatever goes on beside it.
.Lflood_before:
    addi a12, a10, -1
    bltz a12, .Lflood_first
    bbc a5, a12, .Lflood_first
    mov a10, a12
    j .Lflood_before
.Lflood_first:
    mov a12, a11
.Lflood_behind:
    bbc a5, a11, .Lflood_last
    addi a11, a11, 1
    j .Lflood_behind
.Lflood_last:
    bne a11, a12, .Lflood_run
    addx2 a12, a12, a12
    slli a12, a12, 3
    addi a12, a12, -3
    s32i a12, a1, F_LAST
    j .Lflood_run
.Lflood_search:
    movi a10, 0
    movi a11, 0
    beqz a5, .Lflood_run
.Lflood_longer:
    mov a12, a5
    srli a13, a5, 1
    addi a11, a11, 1
    and a5, a5, a13
    bnez a5, .Lflood_longer
    neg a10, a12
    and a10, a10, a12
    nsau a10, a10
    movi a13, 31
    sub a10, a13, a10
    add a11, a11, a10
.Lflood_run:
    // Whole vectors of it go straight to the display. The last pixel of a tile
    // fades into the next one, unless that is past the glass.
    l32i a13, a2, C_LOW
    addx2 a10, a10, a10
    slli a10, a10, 3
    addi a10, a10, -2
    max a10, a10, a13
    l32i a12, a2, C_ACROSS
    srli a12, a12, 3
    sub a12, a11, a12
    addx2 a11, a11, a11
    slli a11, a11, 3
    addi a11, a11, -3
    l32i a13, a2, C_HALF
    moveqz a11, a13, a12
    l32i a13, a2, C_HIGH
    min a11, a11, a13
    l32i a12, a1, F_OUT
    srli a12, a12, 2
    add a12, a12, a10
    neg a12, a12
    extui a12, a12, 0, 2
    add a10, a10, a12
    sub a12, a11, a10
    srai a12, a12, 3
    bgei a12, 2, .Lflood_solid
    movi a12, 0
    mov a10, a9
.Lflood_solid:
    addx8 a11, a12, a10
    s32i a10, a1, F_FROM
    s32i a11, a1, F_TO

    // The dial is only needed where something shows it.
    mov a5, a10
    mov a7, a11
    l32i a13, a2, C_LOW
    mov a14, a5
    bnez a12, .Lflood_dial
    l32i a14, a2, C_HIGH
.Lflood_dial:
    mov a10, a2
    mov a11, a3
    l32i a12, a1, F_OUT
    call8 ocean_dial
    beq a5, a7, .Lflood_whole
    mov a10, a2
    mov a11, a3
    l32i a12, a1, F_OUT
    mov a13, a7
    l32i a14, a2, C_HIGH
    call8 ocean_dial
.Lflood_whole:

    // The colours of the samples and what lies between them, from the vector
    // that holds the first of them, or three earlier.
    l32i a5, a1, F_LEFT
    l32i a6, a1, F_RIGHT
    addi a5, a5, 7
    srli a5, a5, 3
    addi a6, a6, 17
    srli a6, a6, 3
    sub a6, a6, a5
    slli a5, a5, 4
    l32i a7, a1, F_ROW_A
    l32i a8, a1, F_ODD
    beqz a8, .Lflood_even
    mov a10, a7
    l32i a11, a1, F_ROW_B
    AT(a7, a4, R_COLORS)
    add a10, a10, a5
    add a11, a11, a5
    add a12, a7, a5
    addi a13, a6, 1
    AT(a14, a4, K_LINE)
    AT(a15, a4, (W_STATE + S_UPS + 16))
    call8 ocean_between
.Lflood_even:
    s32i a7, a1, F_COLORS
    add a10, a7, a5
    AT(a11, a4, R_BESIDE)
    add a11, a11, a5
    mov a12, a6
    AT(a13, a4, K_LINE)
    AT(a14, a4, (W_STATE + S_UPS))
    l32i a8, a1, F_ODD
    slli a8, a8, 4
    add a14, a14, a8
    call8 ocean_beside

    l32i a5, a1, F_FROM
    l32i a6, a1, F_TO
    sub a8, a6, a5
    srli a8, a8, 3
    beqz a8, .Lflood_shore
    l32i a9, a1, F_OUT
    addx4 a9, a5, a9
    addi a10, a5, 10
    addx2 a11, a10, a7
    AT(a12, a4, R_BESIDE)
    addx2 a12, a10, a12
    MASK(a15)
    ee.ld.128.usar.ip q0, a11, 16
    ee.vld.128.ip q3, a12, 16
    loop a8, .Lflood_pixels
    ee.vld.128.ip q1, a11, 16
    ee.vld.128.ip q4, a12, 16
    ee.src.q.qup q2, q0, q1
    ee.src.q.qup q5, q3, q4
    ee.vzip.16 q2, q5
    ee.vst.128.ip q2, a9, 16
    ee.vst.128.ip q5, a9, 16
.Lflood_pixels:
    UNMASK(a15)
.Lflood_shore:
    l32i a12, a1, F_LEFT
    bge a12, a5, .Lflood_right
    mov a10, a2
    mov a11, a1
    mov a13, a5
    call8 ocean_shore
.Lflood_right:
    l32i a13, a1, F_RIGHT
    bge a6, a13, .Lflood_done
    mov a10, a2
    mov a11, a1
    mov a12, a6
    call8 ocean_shore
.Lflood_done:
    retw
    .size ocean_flood, . - ocean_flood

// A soft disc in the strip: middle in 1/16 pixel, radius in 1/256, opacity of
// 32.
//   ocean_disc(call, cx, cy, radius, alpha, color)
#define D_ACROSS 0
#define D_DOWN 2
#define D_BEND 4
#define D_EDGE 6
#define D_ALPHA 8
#define D_COLOR 10
#define D_VEIL 16
    .balign 4
    .type ocean_disc, @function
ocean_disc:
    entry a1, 80
    srli a8, a5, 4
    addi a8, a8, 8
    // Rows a9 to a10, columns a11 to a12.
    l32i a13, a2, C_Y
    l32i a14, a2, C_ROWS
    sub a9, a4, a8
    srai a9, a9, 4
    max a9, a9, a13
    add a10, a4, a8
    srai a10, a10, 4
    add a14, a14, a13
    addi a14, a14, -1
    min a10, a10, a14
    blt a10, a9, .Ldisc_done
    sub a11, a3, a8
    srai a11, a11, 4
    l32i a15, a2, C_LOW
    slli a15, a15, 1
    max a11, a11, a15
    add a12, a3, a8
    srai a12, a12, 4
    l32i a15, a2, C_HIGH
    slli a15, a15, 1
    addi a15, a15, -1
    min a12, a12, a15
    blt a12, a11, .Ldisc_done
    s16i a6, a1, D_ALPHA
    s16i a7, a1, D_COLOR
    // Straightens distance around the radius, where the edge is.
    movi a15, 1
    slli a15, a15, 19
    quos a15, a15, a5
    s16i a15, a1, D_BEND
    srli a15, a5, 1
    addi a15, a15, 127
    addi a15, a15, 1
    s16i a15, a1, D_EDGE
    // Where row a9 starts.
    sub a13, a9, a13
    l32i a14, a2, C_STRIDE
    mull a13, a13, a14
    l32i a14, a2, C_OUT
    add a13, a13, a14
    l32i a5, a2, C_WORK
    AT(a6, a5, K_BLEND)
    AT(a5, a5, (K_DISC + 16))
    s32i a10, a1, 32
    s32i a12, a1, 36
    ssai 8
.Ldisc_row:
    slli a7, a9, 4
    addi a7, a7, 8
    sub a7, a7, a4
    mull a7, a7, a7
    s16i a7, a1, D_DOWN
    // The vector of pixels with the first column.
    addx2 a7, a11, a13
    extui a8, a7, 1, 3
    sub a8, a11, a8
    addx2 a7, a8, a13
    MASK(a15)
.Ldisc_pixels:
    slli a10, a8, 4
    addi a10, a10, 8
    sub a10, a10, a3
    s16i a10, a1, D_ACROSS
    mov a10, a1
    ee.vldbc.16.ip q0, a10, 2
    ee.vld.128.ip q7, a5, 16
    ee.vld.128.ip q1, a5, -16
    ee.vldbc.16.ip q2, a10, 2
    ee.vadds.s16 q0, q0, q1
    ee.vldbc.16.ip q3, a10, 2
    ee.zero.qacc
    ee.vmulas.s16.qacc q0, q0
    movi a14, 0
    ee.vldbc.16.ip q4, a10, 2
    ee.srcmb.s16.qacc q0, a14, 0
    ee.zero.qacc
    ee.vadds.s16 q0, q0, q2
    ee.vldbc.16.ip q5, a10, 2
    ee.vmulas.s16.qacc q0, q3
    movi a14, 12
    ee.srcmb.s16.qacc q0, a14, 0
    movi a14, 0
    ee.vsubs.s16 q0, q4, q0
    ee.vldbc.16.ip q1, a10, 2
    ee.vrelu.s16 q0, a14, a14
    nop
    ee.vmin.s16 q0, q0, q7
    ee.vmul.s16 q0, q0, q5
    // Not past either end of the row.
    l32i a14, a2, C_LOW
    slli a14, a14, 1
    blt a8, a14, .Ldisc_edge
    l32i a14, a2, C_HIGH
    slli a14, a14, 1
    addi a14, a14, -8
    blt a14, a8, .Ldisc_edge
.Ldisc_inside:
    movi a14, 5
    BLEND(a7, a6, a14)
    addi a8, a8, 8
    bge a12, a8, .Ldisc_pixels
    UNMASK(a15)
    addi a9, a9, 1
    l32i a14, a2, C_STRIDE
    add a13, a13, a14
    l32i a10, a1, 32
    bge a10, a9, .Ldisc_row
.Ldisc_done:
    retw
.Ldisc_edge:
    addi a10, a1, D_VEIL
    ee.vst.128.ip q0, a10, 0
    movi a14, 0
    mov a12, a8
.Ldisc_lane:
    l32i a14, a2, C_LOW
    slli a14, a14, 1
    blt a12, a14, .Ldisc_outside
    l32i a14, a2, C_HIGH
    slli a14, a14, 1
    blt a12, a14, .Ldisc_next
.Ldisc_outside:
    movi a14, 0
    s16i a14, a10, 0
.Ldisc_next:
    addi a10, a10, 2
    addi a12, a12, 1
    sub a14, a12, a8
    blti a14, 8, .Ldisc_lane
    addi a10, a1, D_VEIL
    ee.vld.128.ip q0, a10, 0
    l32i a12, a1, 36
    j .Ldisc_inside
    .size ocean_disc, . - ocean_disc

// The seconds, their two rules and the engine's name, from the row and the
// column of the glass that the call names: 44 rows of 110 pixels.
//   ocean_seconds(call)
    .balign 4
    .type ocean_seconds, @function
ocean_seconds:
    entry a1, 48
    l32i a3, a2, C_Y
    l32i a4, a2, C_ROWS
    add a4, a4, a3
    l32i a5, a2, C_SECOND_TOP
    addi a6, a5, 44
    max a5, a5, a3
    min a4, a4, a6
    bge a5, a4, .Lseconds_done
    sub a4, a4, a5
    l32i a8, a2, C_OUT
    sub a3, a5, a3
    l32i a7, a2, C_STRIDE
    s32i a7, a1, 16
    mull a3, a3, a7
    add a3, a3, a8
    l32i a9, a2, C_SECOND_LEFT
    addx2 a3, a9, a3
    l32i a9, a2, C_SECOND_TOP
    sub a5, a5, a9
    movi a6, 110
    mull a5, a5, a6
    l32i a6, a2, C_SECOND
    add a5, a5, a6
    l32i a6, a2, C_WORK
    // The colour of each column, with eight to spare on either side.
    AT(a7, a6, R_BESIDE)
    movi a8, -0x1a
    slli a8, a8, 8
    addi a8, a8, -0x52
    movi a9, -102
    movi a10, 128
    movi a11, 40
.Lseconds_colors:
    loop a11, .Lseconds_color
    s16i a8, a7, 0
    addi a7, a7, 2
.Lseconds_color:
    sub a10, a10, a11
    beqz a10, .Lseconds_row
    // Forty of one, 47 of the other, and the first again.
    mov a12, a8
    mov a8, a9
    mov a9, a12
    movi a11, 47
    movi a12, 88
    beq a10, a12, .Lseconds_colors
    movi a11, 41
    j .Lseconds_colors
.Lseconds_row:
    // Its opacity, in step with the vectors of pixels.
    extui a7, a3, 1, 3
    sub a8, a5, a7
    AT(a9, a6, R_COLORS)
    mov a10, a9
    MASK(a15)
    ee.ld.128.usar.ip q0, a8, 16
    movi a11, 8
    loop a11, .Lseconds_veil
    ee.vld.128.ip q1, a8, 16
    ee.src.q.qup q2, q0, q1
    ee.zero.q q3
    ee.vzip.8 q2, q3
    ee.vst.128.ip q2, a10, 16
    ee.vst.128.ip q3, a10, 16
.Lseconds_veil:
    movi a8, 0
    mov a10, a9
    loopnez a7, .Lseconds_before
    s16i a8, a10, 0
    addi a10, a10, 2
.Lseconds_before:
    movi a11, 110
    add a11, a11, a7
    addx2 a10, a11, a9
    movi a12, 120
    sub a11, a12, a11
    loopnez a11, .Lseconds_after
    s16i a8, a10, 0
    addi a10, a10, 2
.Lseconds_after:
    AT(a10, a6, (R_BESIDE + 16))
    slli a11, a7, 1
    sub a10, a10, a11
    sub a11, a3, a11
    ee.ld.128.usar.ip q1, a10, 0
    AT(a12, a6, K_BLEND)
    AT(a13, a6, K_DISC)
    movi a7, 5
    movi a14, 15
.Lseconds_pixels:
    ee.vld.128.ip q0, a9, 16
    ee.vld.128.ip q7, a13, 0
    ee.vld.128.ip q1, a10, 16
    ee.zero.accx
    ee.vmulas.s16.accx q0, q7
    ee.vld.128.ip q2, a10, 0
    ee.srs.accx a2, a8, 0
    ee.src.q q1, q1, q2
    beqz a2, .Lseconds_none
    BLEND(a11, a12, a7)
    addi a14, a14, -1
    bnez a14, .Lseconds_pixels
    j .Lseconds_next
.Lseconds_none:
    addi a11, a11, 16
    addi a14, a14, -1
    bnez a14, .Lseconds_pixels
.Lseconds_next:
    UNMASK(a15)
    addi a5, a5, 110
    l32i a7, a1, 16
    add a3, a3, a7
    addi a4, a4, -1
    bnez a4, .Lseconds_row
.Lseconds_done:
    retw
    .size ocean_seconds, . - ocean_seconds

// Paints the strip that `call` describes.
//   ocean_paint(call)
    .balign 4
    .global ocean_paint
    .type ocean_paint, @function
ocean_paint:
    entry a1, 48
    l32i a3, a2, C_FRESH
    beqz a3, .Lpaint_on
    mov a10, a2
    call8 ocean_open
.Lpaint_on:
    l32i a3, a2, C_Y
    l32i a4, a2, C_ROWS
    l32i a5, a2, C_OUT
    // Water never reaches above the block holding the highest particle.
    l32i a6, a2, C_FRAME
    l32i a6, a6, 0
    addi a6, a6, -2
    addx2 a6, a6, a6
    slli a6, a6, 1
#ifndef __XTENSA__
    // Here the strip is no more on the chip than the rest is.
    addi a7, a5, 63
    andi a7, a7, -64
#endif
.Lpaint_row:
#ifndef __XTENSA__
    // This row and the next one, but for a line that goes on behind the strip.
    l32i a8, a2, C_STRIDE
    addx2 a9, a8, a5
    mull a10, a4, a8
    add a10, a10, a5
    min a9, a9, a10
    andi a9, a9, -64
    bge a7, a9, .Lpaint_claimed
    CLAIM(a7, a9, a8, a10, .Lpaint_claim)
    mov a7, a9
.Lpaint_claimed:
#endif
    mov a10, a2
    mov a11, a3
    mov a12, a5
    blt a3, a6, .Lpaint_dry
    call8 ocean_flood
    j .Lpaint_next
.Lpaint_dry:
    l32i a13, a2, C_LOW
    l32i a14, a2, C_HIGH
    call8 ocean_dial
.Lpaint_next:
    addi a3, a3, 1
    l32i a8, a2, C_STRIDE
    add a5, a5, a8
    addi a4, a4, -1
    bnez a4, .Lpaint_row

    // The minute marks lie over the water.
    l32i a5, a2, C_MARKROW
    l32i a6, a2, C_Y
    addx4 a7, a6, a5
    addx4 a8, a3, a5
    l32i a7, a7, 0
    l32i a8, a8, 0
    l32i a9, a2, C_STRIDE
    srli a9, a9, 1
    mull a6, a6, a9
    sub a8, a8, a7
    l32i a9, a2, C_MARKS
    addx4 a7, a7, a9
    // Green, red and blue, five bits apart.
    movi a9, 0x7e1
    slli a10, a9, 16
    sub a9, a10, a9
    l32i a10, a2, C_CONSTANTS
    addmi a10, a10, 256
    l32i a11, a10, (K_COUNT * 2 - 256 + 16)
    l32i a10, a10, (K_COUNT * 2 - 256 + 20)
    loopnez a8, .Lmarks
    l32i a4, a7, 0
    l32i a5, a2, C_OUT
    srli a12, a4, 7
    sub a12, a12, a6
    addx2 a5, a12, a5
    l16ui a12, a5, 0
    extui a13, a4, 0, 6
    slli a14, a12, 16
    or a12, a12, a14
    and a12, a12, a9
    movi a14, 32
    sub a14, a14, a13
    mull a12, a12, a14
    extui a4, a4, 6, 1
    mov a14, a11
    movnez a14, a10, a4
    mull a14, a14, a13
    addi a7, a7, 4
    add a12, a12, a14
    srli a12, a12, 5
    and a12, a12, a9
    srli a14, a12, 16
    or a12, a12, a14
    s16i a12, a5, 0
.Lmarks:

    // Airborne drops and rising bubbles, by the eighth of 64 rows they start
    // in, in the order TypeScript has them.
    l32i a3, a2, C_Y
    l32i a4, a2, C_ROWS
    add a4, a4, a3
    addi a5, a3, -14
    movi a6, 0
    max a5, a5, a6
    srli a5, a5, 3
    addi a6, a4, 3
    srli a6, a6, 3
    movi a7, 63
    min a6, a6, a7
    s32i a6, a1, 0
    // Middles further out than this reach no row of the strip.
    slli a3, a3, 4
    addi a3, a3, -36
    slli a4, a4, 4
    addi a4, a4, 36
.Lsprinkle:
    l32i a6, a2, C_FIRST
    addx4 a6, a5, a6
    l32i a6, a6, 0
.Lsprinkle_one:
    bltz a6, .Lsprinkle_next
    l32i a7, a2, C_FRAME
    l32i a8, a7, 28
    l32i a9, a2, C_DROPS
    sub a8, a6, a8
    bgez a8, .Lsprinkle_pearl
    add a9, a9, a7
    addx4 a9, a6, a9
    l32i a7, a9, 0
    extui a12, a7, 18, 13
    blt a12, a3, .Lsprinkle_skip
    blt a4, a12, .Lsprinkle_skip
    extui a11, a7, 4, 14
    // As bright as the glass lets them be there.
    srli a8, a11, 3
    srli a9, a12, 3
    l32i a10, a2, C_TWICE_X
    sub a8, a8, a10
    l32i a10, a2, C_TWICE_Y
    sub a9, a9, a10
    mull a8, a8, a8
    mull a9, a9, a9
    add a8, a8, a9
    extui a8, a8, 7, 11
    l32i a9, a2, C_GLASS
    addx2 a8, a8, a9
    l16ui a8, a8, 0
    movi a9, 0x7e1
    srli a8, a8, 3
    slli a10, a9, 16
    sub a9, a10, a9
    addmi a10, a9, -4096
    mull a10, a10, a8
    srli a10, a10, 5
    and a10, a10, a9
    srli a15, a10, 16
    or a15, a15, a10
    // Radii from 0.43 to 1.48 pixels.
    extui a13, a7, 0, 4
    movi a14, 22
    mull a13, a13, a14
    addi a13, a13, 109
    movi a14, 28
    mov a10, a2
    call8 ocean_disc
    j .Lsprinkle_skip
.Lsprinkle_pearl:
    l32i a9, a2, C_PEARLS
    add a9, a9, a7
    addx4 a9, a8, a9
    l32i a7, a9, 0
    extui a12, a7, 18, 13
    blt a12, a3, .Lsprinkle_skip
    blt a4, a12, .Lsprinkle_skip
    extui a11, a7, 5, 13
    extui a14, a7, 0, 5
    movi a13, 190
    movi a15, -48
    slli a15, a15, 8
    addi a15, a15, -35
    mov a10, a2
    call8 ocean_disc
.Lsprinkle_skip:
    l32i a7, a2, C_NEXT
    addx4 a7, a6, a7
    l32i a6, a7, 0
    j .Lsprinkle_one
.Lsprinkle_next:
    l32i a6, a1, 0
    addi a5, a5, 1
    bge a6, a5, .Lsprinkle

    // The seconds, and the dot that circles the dial.
    mov a10, a2
    call8 ocean_seconds
    mov a10, a2
    l32i a11, a2, C_DOTX
    l32i a12, a2, C_DOTY
    movi a13, 994
    movi a14, 32
    movi a15, -3
    slli a15, a15, 8
    addi a15, a15, 106
    call8 ocean_disc
    retw
    .size ocean_paint, . - ocean_paint

#endif
