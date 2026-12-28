@ POD Go 2.50: the message workers' list of 60 jobs (0x28116220), shared by requests, notifications and events. Two faults in the stock code:
@  1. 0x28c5cd94, with every job taken, copies its 72-byte template to address 0 (and 0x28c8345c / 0x28c856ec go on to use job 0).
@  2. When there is no message memory (-9), 0x28c856ec, 0x28c83414, 0x28c64058 and 0x28c640c0 return without giving their job back.
@ Here: no job = no message (the callers' own error), and a job without memory is given back.
@ Goes after every other option's code: podgo/message_jobs.py moves it there (jobs_code.bin is linked at 0).
        .syntax unified
        .thumb
        .equ TAKE,  0x28c5cd94          @ a job from a template -> r0, 0 when none (message_jobs.py mends its end)
        .equ GIVE,  0x28c5cdfc          @ a job back to the list
        .equ MEM,   0x28c5cd04          @ message memory for job r0, r1 bytes, waits -> r0 < 0: none
        .equ MEM0,  0x28c5cd0c          @ the same, may not wait
        .global take_hook, mem_r4, mem0_r4, mem_r6, N_NOJOB, N_NOMEM
        .thumb_func
take_hook:                              @ at 0x28c83462 in 0x28c8345c (push {r4, lr})
        ldr ip, =TAKE + 1
        blx ip
        cbz r0, 1f
        ldr ip, =0x28c83466 + 1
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
        MEMORY mem_r4, MEM, r4
        MEMORY mem0_r4, MEM0, r4
        MEMORY mem_r6, MEM, r6
        .ltorg
        .align 2
N_NOJOB: .word 0
N_NOMEM: .word 0
