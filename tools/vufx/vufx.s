@ HX Effects 3.80.0: read the two output blocks' own level meters and hand them out over USB (editor command 0x13, read only).
@ The POD Go's podgo/vu/vu.s with this pedal's addresses, and room for this pedal's 18 block places.
@ Command 0x1d {0x62: a block's place (1-9 path A, 12-20 path B), or 0}: 0x13 then also gives that block's own gain-reduction meters
@ (up to three, in dB): the deepest since the last request, as the two sides of a stereo compressor may report under one number.
@ Goes at the end of our own 0x29000000 segment (tools/hxfx_vu.py). Hooks, both a bl to a new target:
@   0x280d896a  bl 0x280ddfe0 (register a USB command)  -> reg_hook: registers 0x13 as well
@   0x2810d138  bl 0x280fa098 (start the tuner)         -> tun_hook: then subscribes to meter.L and meter.R
        .syntax unified
        .cpu cortex-m4
        .fpu fpv4-sp-d16
        .thumb
        .text
        .equ REG_CMD,   0x280d84d0 + 1  @ (number, {decoder, handler, 0})
        .equ REG_FIRST, 0x280ddfe0 + 1
        .equ DEC_NONE,  0x280dbe44 + 1  @ "no parameters" decoder: returns 0
        .equ TUNER,     0x280fa098 + 1
        .equ FIND,      0x280ecbf4 + 1  @ (engine, parent, name index, &node)
        .equ SUBSCRIBE, 0x280eccb0 + 1  @ (engine, sub[16], {node, id, type, value}, callback, user on the stack)
        .equ REPLY,     0x280d7f78 + 1  @ (link, sequence, 0, bytes, length)
        .equ N_OUT0,    0xfaa           @ "output.0" (main path) and "output.1" (path B) in Entry 3's string list (hxfx_vu.py checks them)
        .equ N_OUT1,    0xfa0
        .equ CMD, 0x13
        .equ FLOOR, 0xc3960000          @ -300.0
        .equ NOTYET, -1000
        .equ LOST, -1001
        .equ UI,        0x282ad42c      @ -> the open preset's state: rows of 0x54 bytes, a block's id at +0x14, block tree at +0x349c (as 0x2810c4b4)
        .equ TREE,      0x349c
        .equ READY,     0x282a2680      @ +8 is 2 once the preset engine runs (as 0x28105830 checks)
        .equ LOCK,      0x281098d8 + 1  @ (0): the lock round the stock per-block meter (0x28105858)
        .equ UNLOCK,    0x281098f0 + 1
        .equ T_LOCK,    0x280f207c + 1  @ (tree, room[2]), as every reader of the block tree does (0x280f5164, which only takes loopers)
        .equ T_UNLOCK,  0x280f2154 + 1
        .equ T_BLOCK,   0x280f1e64 + 1  @ (tree, id, &block): block + 5 is 1 when loaded, block + 0x34 its node in the sound processor
        .equ N_LOCK,    0x10087838 + 1  @ (engine): round a change to a node's listeners (as the stock subscribe, 0x1000bac8)
        .equ N_UNLOCK,  0x100878ec + 1
        .equ DEC_NUM,   0x280da9ec + 1  @ command 0x4e's decoder: key 0x62 -> request + 0x10
        .equ CMD_GR, 0x1d
        .global reg_hook, tun_hook, on_level, on_gr, handler, follow, M, BUF, BUF2

        .thumb_func
reg_hook:
        push {r4, lr}
        sub sp, #16
        ldr r0, =DEC_NONE
        ldr r1, =handler + 1
        movs r2, #0
        add r3, sp, #4
        stm r3, {r0, r1, r2}
        movs r0, #CMD
        mov r1, r3
        ldr r4, =REG_CMD
        blx r4
        ldr r0, =DEC_NUM
        ldr r1, =follow + 1
        movs r2, #0
        add r3, sp, #4
        stm r3, {r0, r1, r2}
        movs r0, #CMD_GR
        mov r1, r3
        blx r4
        ldr r4, =REG_FIRST
        blx r4
        add sp, #16
        pop {r4, pc}

        .thumb_func
tun_hook:                               @ as 0x280fa098(ctx, tuner, callback, user), and its answer kept
        push {r4, r5, r6, r7, lr}
        sub sp, #12
        mov r4, r1                      @ tuner: +8 the engine, +0x10 the root block
        ldr r5, =TUNER
        blx r5
        mov r7, r0                      @ the tuner's own result, returned whatever happens below
        cmp r0, #0
        blt 9f
        movw r0, #N_OUT0
        movs r1, #0
        bl listen
        ldr r6, =M
        str r0, [r6, #M_STATE]
        cmp r0, #0
        blt 9f
        movw r0, #N_OUT1                @ path B's: its own answer, so that it can't stop the main one
        movs r1, #1
        bl listen
        str r0, [r6, #M_STATE1]
9:      mov r0, r7
        add sp, #12
        pop {r4, r5, r6, r7, pc}

        .thumb_func
listen:                                 @ (name, which: 0 or 1), r4 the tuner: subscribes to that output's meter.L and meter.R
        push {r5, r6, r7, r8, lr}
        sub sp, #12
        mov r7, r1
        mov r2, r0
        ldr r6, =M
        ldr r0, [r4, #8]
        ldr r1, [r4, #0x10]
        add r3, r6, #M_NODE
        add r3, r3, r7, lsl #2
        ldr r5, =FIND
        blx r5
        cmp r0, #0
        blt 3f
        lsls r7, r7, #1                 @ meter 0, 1 (main left, right) or 2, 3 (path B)
        movs r8, #1                     @ meter.L is id 1, meter.R id 2
1:      add r3, r6, #M_NODE
        lsrs r0, r7, #1
        ldr r0, [r3, r0, lsl #2]
        add r2, r6, #M_D
        add r2, r2, r7, lsl #4
        str r0, [r2]                    @ {node, id, float, value}
        str r8, [r2, #4]
        movs r0, #3
        str r0, [r2, #8]
        add r1, r6, #M_S
        add r1, r1, r7, lsl #4
        ldr r0, [r4, #8]                @ the engine, as the stock callers pass it
        add r3, r6, r7, lsl #2
        str r3, [sp]                    @ user: M + 4 x meter
        ldr r3, =on_level + 1
        ldr r5, =SUBSCRIBE
        blx r5
        cmp r0, #0
        blt 3f
        adds r7, #1
        add r8, r8, #1
        cmp r8, #3
        bne 1b
        movs r0, #0
3:      add sp, #12
        pop {r5, r6, r7, r8, pc}

        .thumb_func
on_level:                               @ (event, user): event + 0xc is the value, in dB. Whole-number compare: no FPU registers touched
        push {r4, lr}
        ldr r2, [r0, #0xc]
        str r2, [r1, #M_L]
        ldr r3, [r1, #M_N]
        adds r3, #1
        str r3, [r1, #M_N]
        ldr r4, [r1, #M_ML]
        mov r0, r2                      @ a float's bits as an ordered whole number: negatives turned round
        cmp r0, #0
        itt lt
        mvnlt r0, r0
        eorlt r0, r0, #0x80000000
        mov r3, r4
        cmp r3, #0
        itt lt
        mvnlt r3, r3
        eorlt r3, r3, #0x80000000
        cmp r0, r3
        it gt
        strgt r2, [r1, #M_ML]
        pop {r4, pc}

        .thumb_func
on_gr:                                  @ (event, user): user -> the place for this meter's value, its "new" flag 12 further on. Keeps the deepest
        ldr r2, [r0, #0xc]              @ (0 or below: the lower, the bigger as a whole number)
        ldr r3, [r1, #12]
        cbz r3, 1f
        ldr r3, [r1]
        cmp r2, r3
        bls 2f
1:      str r2, [r1]
        movs r3, #1
        str r3, [r1, #12]
2:      ldr r3, =M
        ldr r2, [r3, #M_GN]
        adds r2, #1
        str r2, [r3, #M_GN]
        bx lr

        .thumb_func
node_of:                                @ (tree, block id, &node): 0, or below 0 when there is none
        push {r4, r5, r6, lr}
        sub sp, #16
        mov r4, r0
        mov r5, r1
        mov r6, r2
        mov r1, sp
        ldr r3, =T_LOCK
        blx r3
        cmp r0, #0
        blt 1f
        mov r0, r4
        mov r1, r5
        add r2, sp, #8
        ldr r3, =T_BLOCK
        blx r3
        cmp r0, #0
        blt 2f
        ldr r1, [sp, #8]
        ldrb r2, [r1, #5]
        ldr r1, [r1, #0x34]
        mov r0, #-1                     @ not loaded, or no node
        cmp r2, #1
        bne 2f
        cbz r1, 2f
        str r1, [r6]
        movs r0, #0
2:      mov r2, r0
        mov r5, r0
        mov r0, r4
        mov r1, sp
        ldr r3, =T_UNLOCK
        blx r3
        mov r0, r5
1:      add sp, #16
        pop {r4, r5, r6, pc}

        .thumb_func
unlink:                                 @ (node, sub): take sub off the node's listeners, if it is there
        push {r4, r5, r6, lr}
        mov r4, r0
        mov r5, r1
        ldr r0, [r4]
        ldr r3, =N_LOCK
        blx r3
        add r2, r4, #12                  @ so that [r2, #12] is the first listener
1:      ldr r3, [r2, #12]
        cbz r3, 2f
        cmp r3, r5
        itt ne
        movne r2, r3
        bne 1b
        ldr r3, [r5, #12]
        str r3, [r2, #12]
2:      ldr r0, [r4]
        ldr r3, =N_UNLOCK
        blx r3
        pop {r4, r5, r6, pc}

        .thumb_func
follow:                                 @ (link, request)
        push {r4, r5, r6, r7, r8, lr}
        sub sp, #16
        mov r7, r0
        ldrh r0, [r1, #0xc]
        str r0, [sp, #4]
        ldrb r8, [r1, #0x10]
        ldr r4, =M
        movs r6, #0                     @ the answer: how many meters are followed
        ldr r0, =READY
        ldrb r0, [r0, #8]
        cmp r0, #2
        bne 9f
        movs r0, #0
        ldr r3, =LOCK
        blx r3
        movs r0, #0
        str r0, [sp, #8]                @ the node, if there is one
        str r0, [sp, #12]               @ and its id
        ldr r5, =UI
        ldr r5, [r5]
        cbz r5, 3f
        sub r1, r8, #1                  @ 1-9 are rows 0-8, 12-20 rows 9-17 (as 0x28108814); the ends, split and merge have no such meters
        cmp r1, #9
        blo 13f
        sub r1, r8, #12
        cmp r1, #9
        bhs 3f
        adds r1, #9
13:     movs r0, #0x54
        mla r1, r1, r0, r5
        ldr r1, [r1, #0x14]
        str r1, [sp, #12]
        movw r0, #TREE
        add r0, r5
        add r2, sp, #8
        bl node_of
        cmp r0, #0
        bge 3f
        movs r0, #0
        str r0, [sp, #8]
3:      ldr r0, [sp, #8]
        ldr r1, [r4, #M_GNODE]
        cmp r0, r1
        bne 4f
        cmp r0, #0
        beq 8f
        ldr r2, [r0, #0x18]             @ the same block: still listening?
        add r3, r4, #M_GS
5:      cbz r2, 4f
        cmp r2, r3
        beq 7f
        ldr r2, [r2, #12]
        b 5b
4:      ldr r5, [r4, #M_GNODE]          @ off the old one
        cbz r5, 6f
        movs r0, #0                     @ is it still in the open preset? A new preset may have reused its memory
        str r0, [sp]
        ldr r0, =UI
        ldr r0, [r0]
        cbz r0, 6f
        movw r1, #TREE
        add r0, r1
        ldr r1, [r4, #M_GID]
        mov r2, sp
        bl node_of
        cmp r0, #0
        blt 6f
        ldr r0, [sp]
        cmp r0, r5
        bne 6f
        mov r0, r5
        add r1, r4, #M_GS
        bl unlink
        mov r0, r5
        add r1, r4, #M_GS + 16
        bl unlink
        mov r0, r5
        add r1, r4, #M_GS + 32
        bl unlink
6:      movs r0, #0
        str r0, [r4, #M_GCOUNT]
        str r0, [r4, #M_GR]
        str r0, [r4, #M_GR + 4]
        str r0, [r4, #M_GR + 8]
        str r0, [r4, #M_GF]
        str r0, [r4, #M_GF + 4]
        str r0, [r4, #M_GF + 8]
        ldr r0, [sp, #8]
        str r0, [r4, #M_GNODE]
        ldr r1, [sp, #12]
        str r1, [r4, #M_GID]
        cbz r0, 8f
        movs r5, #0
10:     add r2, r4, #M_GD
        add r2, r2, r5, lsl #4
        ldr r0, [sp, #8]
        adds r1, r5, #1
        movs r3, #3
        stm r2, {r0, r1, r3}
        add r1, r4, #M_GS
        add r1, r1, r5, lsl #4
        add r0, r4, #M_GR
        add r0, r0, r5, lsl #2
        str r0, [sp]
        movs r0, #0
        ldr r3, =on_gr + 1
        ldr r6, =SUBSCRIBE
        blx r6
        cmp r0, #0
        blt 11f                         @ the block has no more meters
        adds r5, #1
        cmp r5, #3
        blo 10b
11:     str r5, [r4, #M_GCOUNT]
7:      ldr r6, [r4, #M_GCOUNT]
        b 12f
8:      movs r6, #0
12:     str r8, [r4, #M_GRID]
        movs r0, #0
        ldr r3, =UNLOCK
        blx r3
9:      ldr r3, =BUF2
        strb r6, [r3]
        movs r0, #1
        str r0, [sp]
        mov r0, r7
        ldr r1, [sp, #4]
        movs r2, #0
        ldr r4, =REPLY
        blx r4
        add sp, #16
        pop {r4, r5, r6, r7, r8, pc}


        .thumb_func
handler:                                @ (link, request): request + 0xc is the sequence number
        push {r4, r5, r6, r7, lr}
        sub sp, #12
        mov r6, r0
        ldrh r7, [r1, #0xc]
        ldr r4, =M
        ldr r5, =BUF
        ldr r0, =0x1000dc               @ 16 values: [state, count L, count R, left, right, highest left, highest right, path B: left, right, highest left,
        str r0, [r5]                    @ highest right, GR count, GR 1, GR 2, GR 3, the block followed]
        ldr r0, [r4, #M_STATE]
        cmp r0, #0
        blt 1f
        ldr r1, [r4, #M_NODE]           @ working: is somebody still listening on the block?
        ldr r1, [r1, #0x18]
        cbnz r1, 1f
        ldr r0, =LOST
1:      movs r1, #0xd2                  @ signed 32-bit
        adds r3, r5, #3
        bl put
        ldr r0, [r4, #M_N]
        movs r1, #0xce                  @ unsigned 32-bit
        bl put
        ldr r0, [r4, #M_N + 4]
        bl put
        movs r1, #0xca                  @ 32-bit float
        ldr r0, [r4, #M_L]
        bl put
        ldr r0, [r4, #M_L + 4]
        bl put
        movs r2, #0
        bl high
        movs r2, #4
        bl high
        ldr r0, [r4, #M_L + 8]
        bl put
        ldr r0, [r4, #M_L + 12]
        bl put
        movs r2, #8
        bl high
        movs r2, #12
        bl high
        movs r1, #0xce
        ldr r0, [r4, #M_GN]
        bl put
        movs r1, #0xca
        movs r2, #0
        str r2, [r4, #M_GF]             @ the deepest starts again with every request; until then the last one stays
        str r2, [r4, #M_GF + 4]
        str r2, [r4, #M_GF + 8]
        ldr r0, [r4, #M_GR]
        bl put
        ldr r0, [r4, #M_GR + 4]
        bl put
        ldr r0, [r4, #M_GR + 8]
        bl put
        movs r1, #0xd2                  @ the block followed (0: none) + 256 x its number of meters
        ldr r0, [r4, #M_GRID]
        ldr r2, [r4, #M_GCOUNT]
        add r0, r0, r2, lsl #8
        bl put
        subs r0, r3, r5
        str r0, [sp]
        mov r0, r6
        mov r1, r7
        movs r2, #0
        mov r3, r5
        ldr r4, =REPLY
        blx r4
        add sp, #12
        pop {r4, r5, r6, r7, pc}

        .thumb_func
put:                                    @ r1 the type byte, r0 the word, r3 the place (moves on)
        strb r1, [r3], #1
        rev r0, r0
        str r0, [r3], #4                @ unaligned: allowed for str on this processor
        bx lr

        .thumb_func
high:                                   @ r2: 4 x meter. Its highest value, which starts again with every request
        add r2, r2, r4
        ldr r0, [r2, #M_ML]
        push {r1}
        ldr r1, =FLOOR
        str r1, [r2, #M_ML]
        pop {r1}
        b put

        .pool
        .balign 4
M:
        .equ M_STATE, . - M
        .word NOTYET
        .equ M_STATE1, . - M
        .word NOTYET
        .equ M_NODE, . - M
        .word 0, 0
        .equ M_L, . - M
        .word FLOOR, FLOOR, FLOOR, FLOOR
        .equ M_ML, . - M
        .word FLOOR, FLOOR, FLOOR, FLOOR
        .equ M_N, . - M
        .word 0, 0, 0, 0
        .equ M_D, . - M
        .space 64
        .equ M_S, . - M
        .space 64
        .equ M_GN, . - M
        .word 0
        .equ M_GR, . - M
        .word 0, 0, 0
        .equ M_GF, . - M                @ 12 after M_GR (on_gr)
        .word 0, 0, 0
        .equ M_GNODE, . - M
        .word 0
        .equ M_GID, . - M
        .word 0
        .equ M_GCOUNT, . - M
        .word 0
        .equ M_GRID, . - M
        .word 0
        .equ M_GD, . - M
        .space 48
        .equ M_GS, . - M
        .space 48
BUF:    .space 84
BUF2:   .space 4
        .balign 16
