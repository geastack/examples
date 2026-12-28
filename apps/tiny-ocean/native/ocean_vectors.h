#pragma once

#include "ocean_chip.h"

// What the Ocean's hand-written passes share.
//
// Interrupts may not find a half-used vector unit: the registers it has are only
// kept by tasks that own it. So they stay out for a row or a block at a time, and
// nothing stays in those registers in between.
#ifdef __XTENSA__
#define MASK(level) rsil level, 3
#define UNMASK(level) wsr.ps level; rsync
#else
// The other chip keeps them for every task that ever used them.
#define MASK(level)
#define UNMASK(level)
#endif

// An address further on than one addition reaches (`to` may not be `base`), and
// one up to 32 KB further on.
#define FAR(to, base, offset) \
    movi to, (offset); \
    add to, to, base

#define AT(to, base, offset) \
    addmi to, base, (((offset) + 128) & -256); \
    addi to, to, ((offset) - (((offset) + 128) & -256))

// Spreads `count` numbers from the table at a8 over vectors at a9.
#define SPREAD(count, label) \
    movi a10, count; \
    loop a10, label; \
    ee.vldbc.16.ip q0, a8, 2; \
    ee.vst.128.ip q0, a9, 16; \
label:

// Has the data cache fetch `lines` of 64 bytes from `from` on while the work goes
// on. Starting that takes as long as a line does, so it has to be for several.
// The cache has one engine for this, and both cores share it: only the worker's
// passes use it. (The painter gained 1 to 4% from it, too little to pay for a
// lock.) While it is still busy the lines are left to be fetched as they are
// needed.
#ifdef __XTENSA__
#define FETCHER 0x600C4040
#define FETCHED(lines) (lines)
#define FETCH_COUNT(bytes) srli bytes, bytes, 6
// The cache is in front of 0x3c000000 to 0x3e000000.
#define CACHED_FROM_BIT 25
#define CACHED_TOP 30
#else
// The other chip counts bytes.
#define FETCHER 0x2C0000DC
#define FETCHED(lines) ((lines) * 64)
#define FETCH_COUNT(bytes) andi bytes, bytes, -64
// The cache is in front of 0x50000000 to 0x54000000.
#define CACHED_FROM_BIT 26
#define CACHED_TOP 20
#endif

// Only memory behind the cache can be fetched: told to fetch from the chip's
// own, where an array may be as well, the engine stops the chip.
#define BEHIND_CACHE(from, t, otherwise) \
    extui t, from, CACHED_FROM_BIT, 32 - CACHED_FROM_BIT; \
    addi t, t, -CACHED_TOP; \
    bnez t, otherwise

#define AHEAD(from, lines, a, b, busy) \
    BEHIND_CACHE(from, b, busy); \
    movi a, FETCHER; \
    l32i b, a, 0; \
    bbci b, 1, busy; \
    s32i from, a, 4; \
    movi b, FETCHED(lines); \
    s32i b, a, 8; \
    movi b, 1; \
    s32i b, a, 0; \
busy:

// The same, but waits for its turn.
#define AHEAD_NEXT(from, lines, a, b, again) \
    BEHIND_CACHE(from, b, 9f); \
    movi a, FETCHER; \
again:; \
    l32i b, a, 0; \
    bbci b, 1, again; \
    s32i from, a, 4; \
    movi b, FETCHED(lines); \
    s32i b, a, 8; \
    movi b, 1; \
    s32i b, a, 0; \
9:

// Reserves the lines from `from` up to `to`, both at the start of one, without
// reading what they hold: for memory that is about to be written, all of it.
// Only the other chip's cache can.
#ifndef __XTENSA__
#define CLAIM(from, to, a, b, again) \
    movi a, FETCHER; \
again:; \
    l32i b, a, 0; \
    bbci b, 1, again; \
    s32i from, a, 4; \
    sub b, to, from; \
    s32i b, a, 8; \
    movi b, 0x81; \
    s32i b, a, 0
#endif

// Calls `ocean_ahead` of ocean_water.S for the arrays in `list`, at a point
// where nothing is kept in a8 to a15.
#define ROWS_AHEAD(list, count, row, rows) TURN_AHEAD(list, count, row, row, rows)
#define TURN_AHEAD(list, count, turn, row, rows) \
    mov a10, a2; \
    PLACE(a11, list); \
    movi a12, count; \
    mov a13, turn; \
    mov a14, row; \
    movi a15, rows; \
    call8 ocean_ahead

// Looks up a word for each lane of `at` in the table.
#define GATHER(low, high, at, table) \
    ee.ldxq.32 low, at, table, 0, 0; \
    ee.ldxq.32 low, at, table, 1, 1; \
    ee.ldxq.32 low, at, table, 2, 2; \
    ee.ldxq.32 low, at, table, 3, 3; \
    ee.ldxq.32 high, at, table, 0, 4; \
    ee.ldxq.32 high, at, table, 1, 5; \
    ee.ldxq.32 high, at, table, 2, 6; \
    ee.ldxq.32 high, at, table, 3, 7
