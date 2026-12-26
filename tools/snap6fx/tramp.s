        .syntax unified
        .thumb
        .text
@ o_X: the stock routine X: its first instruction(s), then on into its body
        .macro ORIG name, body, insn:vararg
        .global \name
        .thumb_func
        .type \name, %function
\name:  \insn
        ldr.w   pc, =\body + 1
        .endm
        ORIG o_select,   0x280b94ac, stmdb sp!, {r4-r11, lr}
        ORIG o_knob_add, 0x280b87c8, stmdb sp!, {r4-r10, lr}
        ORIG o_knob_del, 0x280b8d38, stmdb sp!, {r3-r9, sl, fp, lr}
        ORIG o_cc_add,   0x280b8eec, stmdb sp!, {r4-r11, lr}
        ORIG o_cc_del,   0x280b90d8, stmdb sp!, {r4-r11, lr}
        ORIG o_cc_save,  0x280b91f8, stmdb sp!, {r3-r9, sl, fp, lr}
        ORIG o_cc_swap,  0x280b92e8, stmdb sp!, {r4-r11, lr}
        ORIG o_switch,   0x2807fde4, stmdb sp!, {r4-r10, lr}
        ORIG o_read,     0x280ba670, stmdb sp!, {r4-r11, lr}
        ORIG o_draw,     0x280a1a94, stmdb sp!, {r4-r11, lr}
        .global o_bypass, o_event, o_redraw, h_reset, h_serial, h_mode
        .thumb_func
o_bypass: push  {r4, r5, r6, lr}
        adds    r3, r0, r1
        ldr.w   pc, =0x280b93fc + 1
        .thumb_func
o_event: push   {r4, r5, r6, r7, lr}
        mov     r4, r1
        ldr.w   pc, =0x280b89ec + 1
        .thumb_func
o_redraw: push  {r4, r5, r6, lr}
        ldr     r5, =0x280a1d50
        ldr.w   pc, =0x2807f98c + 1
@ entered by b.w from the stock reset; r0 = manager
        .thumb_func
h_reset: push   {r0, r1, r2, lr}
        bl      c_reset
        pop.w   {r0, r1, r2, lr}
        push    {r4, r5, r6, r7, lr}
        mov.w   r3, #0x01010101
        ldr.w   pc, =0x280b875a + 1
@ in place of the bl to the serializer: r0 = manager, r1 = stream, r2 = flag
        .thumb_func
h_serial: push  {r1, r2, r3, lr}                @ r1 = stream
        bl      c_serial
        pop.w   {r1, r2, r3, lr}
        ldr.w   pc, =0x280ba0e4 + 1
@ in place of the first two instructions at 0x280a5e7a (r4, lr already pushed there)
        .thumb_func
h_mode: bl      c_mode_hold
        cbz     r0, 1f
        pop     {r4, pc}
1:      ldr     r3, =0x2812f184
        ldrb    r3, [r3]
        cmp     r3, #12
        ite     eq
        ldreq   r3, =0x280a5ce4 + 1
        ldrne   r3, =0x280a5e84 + 1
        bx      r3
        .ltorg
