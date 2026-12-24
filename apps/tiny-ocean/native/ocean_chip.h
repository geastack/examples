#pragma once

// Which processors the assembly beside this file is for. It is written in the
// words of the ESP32-S3. The ESP32-S31 has nearly the same vector unit in a
// RISC-V processor: there, the macros below say how it does each of those things.
#if __has_include("sdkconfig.h")
#include "sdkconfig.h"
#endif

#if defined(__XTENSA__) || defined(CONFIG_IDF_TARGET_ESP32S31)
#define OCEAN_ASSEMBLY 1
#endif

#if defined(__ASSEMBLER__) && defined(__XTENSA__)

#define PLACE(to, label) movi to, label
#define SHIFT_UP(to, from) sll to, from
#define SHIFT_DOWN(to, from) srl to, from
#define WHOLE(at)

#elif defined(__ASSEMBLER__) && defined(OCEAN_ASSEMBLY)

    // Loops name their last instruction, which has to be a long one.
    .option norvc

// The registers of a function, all of which the vector unit takes as well: what
// it gets is in those that it gives back as they were, what it hands on is where
// a C function looks for it.
#define a0 x1
#define a1 x2
#define a2 x8
#define a3 x9
#define a4 x24
#define a5 x25
#define a6 x26
#define a7 x27
#define a8 x28
#define a9 x29
#define a10 x10
#define a11 x11
#define a12 x12
#define a13 x13
#define a14 x14
#define a15 x15
// These two belong to the caller here. f30 and f31, x30 and x31 are for the macros.
#define f8 f28
#define f9 f29
#define b0 x6
#define b1 x7
#define SHIFT_BY x5

#define PLACE(to, label) lla to, label
#define SHIFT_UP(to, from) sll to, from, SHIFT_BY
#define SHIFT_DOWN(to, from) srl to, from, SHIFT_BY
// Vectors are loaded from the sixteen bytes that `at` is in, but stored right
// from there on.
#define WHOLE(at) andi at, at, -16

    // For scripts/knob-chip.mjs: notes in the memory that the word at
    // OCEAN_TRACE names when each function starts and ends.
    .macro trace_call place:req
#ifdef OCEAN_TRACE
    li x30, OCEAN_TRACE
    lw x31, 0(x30)
    sw \place, 0(x31)
    addi x31, x31, 8
    sw x31, 0(x30)
    csrr x30, 0xb00
    sw x30, -4(x31)
#endif
    .endm

    // From here on the time counts as that of `name`.
#ifdef OCEAN_TRACE
#define STAGE(name) name: auipc x5, 0; ori x5, x5, 1; trace_call x5
#endif

    .macro entry stack:req, size:req
    .set ocean_frame, ((\size) + 15) & -16
#ifdef OCEAN_TRACE
    auipc x5, 0
    trace_call x5
#endif
    addi x2, x2, -(ocean_frame + 32)
    sw x1, ocean_frame + 28(x2)
    sw x8, ocean_frame + 24(x2)
    sw x9, ocean_frame + 20(x2)
    sw x24, ocean_frame + 16(x2)
    sw x25, ocean_frame + 12(x2)
    sw x26, ocean_frame + 8(x2)
    sw x27, ocean_frame + 4(x2)
    mv x8, x10
    mv x9, x11
    mv x24, x12
    mv x25, x13
    mv x26, x14
    mv x27, x15
    .endm

    .macro retw
    trace_call x0
    mv x10, x8
    lw x1, ocean_frame + 28(x2)
    lw x8, ocean_frame + 24(x2)
    lw x9, ocean_frame + 20(x2)
    lw x24, ocean_frame + 16(x2)
    lw x25, ocean_frame + 12(x2)
    lw x26, ocean_frame + 8(x2)
    lw x27, ocean_frame + 4(x2)
    addi x2, x2, ocean_frame + 32
    ret
    .endm

    .macro call8 name:req
    jal \name
    .endm

    .macro .literal_position
    .endm

    // The other processor needs a rest here and there, before a store or the end
    // of a loop.
    .macro nop
    .endm

    .macro loop count:req, end:req
    esp.lp.setup 0, \count, \end - 4
    .endm

    .macro loopnez count:req, end:req
    beqz \count, \end
    esp.lp.setup 0, \count, \end - 4
    .endm

    .macro movi to:req, value:vararg
    li \to, \value
    .endm

    .macro mov to:req, from:req
    mv \to, \from
    .endm

    .macro addmi to:req, from:req, value:vararg
    .if (\value) >= -2048 && (\value) < 2048
    addi \to, \from, \value
    .else
    li x31, \value
    add \to, \from, x31
    .endif
    .endm

    .macro addx2 to:req, a:req, b:req
    sh1add \to, \a, \b
    .endm

    .macro addx4 to:req, a:req, b:req
    sh2add \to, \a, \b
    .endm

    .macro addx8 to:req, a:req, b:req
    sh3add \to, \a, \b
    .endm

    .macro mull to:req, a:req, b:req
    mul \to, \a, \b
    .endm

    .macro muluh to:req, a:req, b:req
    mulhu \to, \a, \b
    .endm

    .macro quou to:req, a:req, b:req
    divu \to, \a, \b
    .endm

    .macro quos to:req, a:req, b:req
    div \to, \a, \b
    .endm

    .macro abs to:req, from:req
    neg x31, \from
    max \to, \from, x31
    .endm

    // To 16 bits, the only width there is.
    .macro clamps to:req, from:req, bits:req
    li x31, 32767
    min \to, \from, x31
    not x31, x31
    max \to, \to, x31
    .endm

    .macro nsau to:req, from:req
    clz \to, \from
    .endm

    .macro extui to:req, from:req, at:req, bits:req
    .if \at == 0 && \bits < 12
    andi \to, \from, (1 << \bits) - 1
    .elseif \at == 0 && \bits == 16
    zext.h \to, \from
    .elseif \at + \bits == 32
    srli \to, \from, \at
    .elseif \bits == 1
    bexti \to, \from, \at
    .else
    slli \to, \from, 32 - \at - \bits
    srli \to, \to, 32 - \bits
    .endif
    .endm

    .macro ssl by:req
    mv SHIFT_BY, \by
    .endm

    .macro ssr by:req
    mv SHIFT_BY, \by
    .endm

    .macro l32i to:req, from:req, at:vararg
    lw \to, (\at)(\from)
    .endm

    .macro l16ui to:req, from:req, at:vararg
    lhu \to, (\at)(\from)
    .endm

    .macro l16si to:req, from:req, at:vararg
    lh \to, (\at)(\from)
    .endm

    .macro l8ui to:req, from:req, at:vararg
    lbu \to, (\at)(\from)
    .endm

    .macro s32i from:req, to:req, at:vararg
    sw \from, (\at)(\to)
    .endm

    .macro s16i from:req, to:req, at:vararg
    sh \from, (\at)(\to)
    .endm

    .macro s8i from:req, to:req, at:vararg
    sb \from, (\at)(\to)
    .endm

    .macro movnez to:req, from:req, if:req
    beqz \if, .Lchip_\@
    mv \to, \from
.Lchip_\@:
    .endm

    .macro moveqz to:req, from:req, if:req
    bnez \if, .Lchip_\@
    mv \to, \from
.Lchip_\@:
    .endm

    .macro movgez to:req, from:req, if:req
    bltz \if, .Lchip_\@
    mv \to, \from
.Lchip_\@:
    .endm

    .macro beqi a:req, value:req, label:req
    li x31, \value
    beq \a, x31, \label
    .endm

    .macro bnei a:req, value:req, label:req
    li x31, \value
    bne \a, x31, \label
    .endm

    .macro blti a:req, value:req, label:req
    .if \value == 1
    blez \a, \label
    .else
    li x31, \value
    blt \a, x31, \label
    .endif
    .endm

    .macro bgei a:req, value:req, label:req
    .if \value == 1
    bgtz \a, \label
    .else
    li x31, \value
    bge \a, x31, \label
    .endif
    .endm

    .macro bbsi a:req, bit:req, label:req
    bexti x31, \a, \bit
    bnez x31, \label
    .endm

    .macro bbci a:req, bit:req, label:req
    bexti x31, \a, \bit
    beqz x31, \label
    .endm

    .macro bbc a:req, bit:req, label:req
    bext x31, \a, \bit
    beqz x31, \label
    .endm

    .macro bt if:req, label:req
    bnez \if, \label
    .endm

    .macro bf if:req, label:req
    beqz \if, \label
    .endm

    // Fractions.
    .macro wfr to:req, from:req
    fmv.w.x \to, \from
    .endm

    .macro rfr to:req, from:req
    fmv.x.w \to, \from
    .endm

    .macro lsi to:req, from:req, at:vararg
    flw \to, (\at)(\from)
    .endm

    .macro ssi from:req, to:req, at:vararg
    fsw \from, (\at)(\to)
    .endm

    .macro mov.s to:req, from:req
    fmv.s \to, \from
    .endm

    .macro abs.s to:req, from:req
    fabs.s \to, \from
    .endm

    .macro neg.s to:req, from:req
    fneg.s \to, \from
    .endm

    .macro add.s to:req, a:req, b:req
    fadd.s \to, \a, \b
    .endm

    .macro sub.s to:req, a:req, b:req
    fsub.s \to, \a, \b
    .endm

    .macro mul.s to:req, a:req, b:req
    fmul.s \to, \a, \b
    .endm

    .macro madd.s to:req, a:req, b:req
    fmadd.s \to, \a, \b, \to
    .endm

    .macro msub.s to:req, a:req, b:req
    fnmsub.s \to, \a, \b, \to
    .endm

    .macro olt.s to:req, a:req, b:req
    flt.s \to, \a, \b
    .endm

    .macro ole.s to:req, a:req, b:req
    fle.s \to, \a, \b
    .endm

    .macro movt.s to:req, from:req, if:req
    beqz \if, .Lchip_\@
    fmv.s \to, \from
.Lchip_\@:
    .endm

    // 0, 1, 2 and a half.
    .macro const.s to:req, which:req
    .if \which == 0
    fmv.w.x \to, x0
    .elseif \which == 1
    li x31, 0x3f800000
    fmv.w.x \to, x31
    .elseif \which == 2
    li x31, 0x40000000
    fmv.w.x \to, x31
    .else
    li x31, 0x3f000000
    fmv.w.x \to, x31
    .endif
    .endm

    .macro float.s to:req, from:req, bits:req
    fcvt.s.w \to, \from
    .if \bits > 0
    li x31, (127 - \bits) << 23
    fmv.w.x f31, x31
    fmul.s \to, \to, f31
    .endif
    .endm

    .macro trunc.s to:req, from:req, bits:req
    .if \bits > 0
    li x31, (127 + \bits) << 23
    fmv.w.x f31, x31
    fmul.s f31, f31, \from
    fcvt.w.s \to, f31, rtz
    .else
    fcvt.w.s \to, \from, rtz
    .endif
    .endm

    // The vector unit. By how many bits its products are shifted, and by how many
    // bytes two vectors are.
    .macro ssai bits:req
    li x30, \bits
    esp.movx.w.sar x30
    .endm

    .macro wur.sar_byte bytes:req
    esp.movx.w.sar.bytes \bytes
    .endm

    .macro ee.srcmb.s16.qacc to:req, bits:req, wrap:req
    esp.srcmb.s16.qacc \to, \bits, 1
    .endm

    .macro ee.srs.accx to:req, bits:req, wrap:req
    esp.srs.s.xacc \to, \bits
    .endm

    .macro ee.zero.accx
    esp.zero.xacc
    .endm

    .macro ee.zero.qacc
    esp.zero.qacc
    .endm

    .macro ee.vmulas.s16.accx a:req, b:req
    esp.vmulas.s16.xacc \a, \b
    .endm

    .macro ee.vldbc.16 to:req, from:req
    esp.vldbc.16.ip \to, \from, 0
    .endm

    // The stack pointer is none of the registers it takes.
#define PLACED(theirs, ours) \
    .macro theirs lanes:req, at:req, step:req; \
    .ifc \at, x2; \
    mv x31, x2; \
    ours \lanes, x31, \step; \
    .else; \
    ours \lanes, \at, \step; \
    .endif; \
    .endm

    PLACED(ee.vld.128.ip, esp.vld.128.ip)
    PLACED(ee.vst.128.ip, esp.vst.128.ip)
    PLACED(ee.vldbc.16.ip, esp.vldbc.16.ip)

    // It goes less far here.
    .macro ee.vmulas.s16.qacc.ld.ip to:req, from:req, step:req, a:req, b:req
    .if \step >= -128 && \step < 128
    esp.vmulas.s16.qacc.ld.ip \to, \from, \step, \a, \b
    .else
    esp.vmulas.s16.qacc \a, \b
    esp.vld.128.ip \to, \from, \step
    .endif
    .endm

// What both have, by its name there and here.
#define SAME(theirs, ours) \
    .macro theirs operands:vararg; \
    ours \operands; \
    .endm

    SAME(ee.vld.l.64.ip, esp.vld.l.64.ip)
    SAME(ee.vld.h.64.ip, esp.vld.h.64.ip)
    SAME(ee.vst.l.64.ip, esp.vst.l.64.ip)
    SAME(ee.vst.h.64.ip, esp.vst.h.64.ip)
    SAME(ee.ld.128.usar.ip, esp.ld.128.usar.ip)
    SAME(ee.ldqa.s16.128.ip, esp.ldqa.s16.128.ip)
    SAME(ee.vldbc.32.ip, esp.vldbc.32.ip)
    SAME(ee.ldxq.32, esp.ldxq.32)
    SAME(ee.stxq.32, esp.stxq.32)
    SAME(ee.movi.32.a, esp.movi.32.a)
    SAME(ee.zero.q, esp.zero.q)
    SAME(ee.andq, esp.andq)
    SAME(ee.orq, esp.orq)
    SAME(ee.xorq, esp.xorq)
    SAME(ee.src.q, esp.src.q)
    SAME(ee.src.q.qup, esp.src.q.qup)
    SAME(ee.src.q.ld.ip, esp.src.q.ld.ip)
    SAME(ee.vzip.8, esp.vzip.8)
    SAME(ee.vzip.16, esp.vzip.16)
    SAME(ee.vzip.32, esp.vzip.32)
    SAME(ee.vunzip.8, esp.vunzip.8)
    SAME(ee.vunzip.16, esp.vunzip.16)
    SAME(ee.vcmp.eq.s16, esp.vcmp.eq.s16)
    SAME(ee.vcmp.gt.s16, esp.vcmp.gt.s16)
    SAME(ee.vcmp.gt.s8, esp.vcmp.gt.s8)
    SAME(ee.vadds.s16, esp.vadd.s16)
    SAME(ee.vadds.s16.ld.incp, esp.vadd.s16.ld.incp)
    SAME(ee.vadds.s16.st.incp, esp.vadd.s16.st.incp)
    SAME(ee.vadds.s32, esp.vadd.s32)
    SAME(ee.vadds.s32.ld.incp, esp.vadd.s32.ld.incp)
    SAME(ee.vsubs.s16, esp.vsub.s16)
    SAME(ee.vsubs.s16.ld.incp, esp.vsub.s16.ld.incp)
    SAME(ee.vsubs.s16.st.incp, esp.vsub.s16.st.incp)
    SAME(ee.vmin.s16, esp.vmin.s16)
    SAME(ee.vmin.s16.ld.incp, esp.vmin.s16.ld.incp)
    SAME(ee.vmin.s16.st.incp, esp.vmin.s16.st.incp)
    SAME(ee.vmax.s16, esp.vmax.s16)
    SAME(ee.vmax.s16.ld.incp, esp.vmax.s16.ld.incp)
    SAME(ee.vmul.s16, esp.vmul.s16)
    SAME(ee.vmul.s16.ld.incp, esp.vmul.s16.ld.incp)
    SAME(ee.vmul.s16.st.incp, esp.vmul.s16.st.incp)
    SAME(ee.vmul.u16, esp.vmul.u16)
    SAME(ee.vmul.u16.ld.incp, esp.vmul.u16.ld.incp)
    SAME(ee.vmulas.s16.qacc, esp.vmulas.s16.qacc)
    SAME(ee.vmulas.s16.qacc.ld.xp, esp.vmulas.s16.qacc.ld.xp)
    SAME(ee.vsmulas.s16.qacc, esp.vsmulas.s16.qacc)
    SAME(ee.vsmulas.s16.qacc.ld.incp, esp.vsmulas.s16.qacc.ld.incp)
    SAME(ee.vrelu.s16, esp.vrelu.s16)

#endif

#ifndef STAGE
#define STAGE(name)
#endif
