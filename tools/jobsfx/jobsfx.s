@ HX Effects 3.80.0: the message workers' lists of 60 jobs. The same two faults as in the POD Go 2.50:
@  1. 0x280d63d4, with every job taken, copies its 72-byte template to address 0, and 0x280c6810 goes on to use job 0.
@  2. When there is no message memory, 0x280d8134 (notifications), 0x280c67c8 (late replies), 0x280bbe8c (the pedal's own events) and
@     0x280d8704 (sent messages) return without giving their job back.
@ Here: no job = no message (the callers' own error), and a job without memory is given back.
        .syntax unified
        .thumb
        .equ TAKE,  0x280d6080          @ a job off list r0 -> r0, 0 when none
        .equ COPY,  0x28114e78          @ memcpy
        .equ GIVE,  0x280d63f0          @ a job back to its list
        .equ MEM,   0x280d62fc          @ message memory for job r0, r1 bytes, waits -> r0 < 0: none
        .equ MEM0,  0x280d633c          @ the same, may not wait
        .global take_hook, mem_r5, mem0_r4, N_NOJOB, N_NOMEM
        .thumb_func
take_hook:                              @ b.w at 0x280c6816 in 0x280c6810 (push {r4, lr}); r0 list, r1 template
        push {r1, r4}
        ldr ip, =TAKE + 1
        blx ip
        pop {r1, r4}
        cbz r0, 1f
        mov r4, r0
        movs r2, #72
        ldr ip, =COPY + 1
        blx ip
        mov r0, r4
        ldr ip, =0x280c681a + 1
        bx ip
1:      ldr r1, =N_NOJOB
        ldr r2, [r1]
        adds r2, #1
        str r2, [r1]
        pop {r4, pc}
        .macro MEMORY name, from, job
        .thumb_func
\name:  push {r3, lr}
        cbz r0, 2f
        ldr ip, =\from + 1
        blx ip
        cmp r0, #0
        bge 3f
        ldr r1, =N_NOMEM
        ldr r2, [r1]
        adds r2, #1
        str r2, [r1]
        mov r0, \job
        ldr ip, =GIVE + 1
        blx ip
2:      mvn r0, #8
3:      pop {r3, pc}
        .endm
        MEMORY mem_r5, MEM, r5
        MEMORY mem0_r4, MEM0, r4
        .ltorg
        .align 2
N_NOJOB: .word 0
N_NOMEM: .word 0
