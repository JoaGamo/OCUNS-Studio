export interface Preset {
  id: string;
  title: string;
  description: string;
  source: string;
  ioPort: 0xFF | 0xFE | null;
}

export const PRESETS: Preset[] = [
  {
    id: 'adder',
    title: 'Adder (Paper Fig. 2)',
    description:
      'Reads integers from I/O port 0xFF until 0, accumulates the sum in R0, outputs the total, and halts.',
    ioPort: 0xFF,
    source: `; Adder (OCUNS Paper Fig. 2)
; Reads integers from port 0xFF until 0, sums into R0, outputs result.
.org 0x00
START:
    lda R0, 0x00        ; R0 = 0 (accumulator)
    lda RE, 0xFF        ; RE = 0xFF (memory-mapped I/O port)
LOOP:
    load R1, 0(RE)      ; read next integer from port 0xFF
    jz R1, DONE         ; stop when 0 is read
    add R0, R0, R1      ; R0 = R0 + R1
    jz RF, LOOP         ; unconditional jump (RF is hardwired 0)
DONE:
    store R0, 0(RE)     ; output final sum to port 0xFF
    hlt
`,
  },
  {
    id: 'multiply',
    title: 'Shift-and-Add Multiply',
    description:
      'Reads two positive integers from port 0xFF and multiplies them using shift-and-add without a multiply opcode.',
    ioPort: 0xFF,
    source: `; Shift-and-Add Multiplier
; Reads two positive integers from port 0xFF, computes product in R0, outputs result.
.org 0x00
START:
    lda RE, 0xFF        ; RE = 0xFF (I/O port)
    lda R1, 0x01        ; R1 = 0x01 (shift and bit-test constant)
    lda R0, 0x00        ; R0 = 0 (product accumulator)
    load R2, 0(RE)      ; R2 = multiplicand
    load R3, 0(RE)      ; R3 = multiplier
LOOP:
    jz R3, DONE         ; done when multiplier reaches 0
    and R4, R3, R1      ; test bit 0 of multiplier
    jz R4, SKIP_ADD     ; skip add if bit 0 is 0
    add R0, R0, R2      ; product += multiplicand
SKIP_ADD:
    lsh R2, R2, R1      ; multiplicand <<= 1
    rsh R3, R3, R1      ; multiplier >>= 1
    jz RF, LOOP         ; next bit
DONE:
    store R0, 0(RE)     ; output product to port 0xFF
    hlt
`,
  },
  {
    id: 'stack-subroutine',
    title: 'Stack Subroutine',
    description:
      'Maintains a descending software stack in RE starting at 0xFE (port 0xFF free for I/O) and calls a doubling subroutine twice.',
    ioPort: 0xFF,
    source: `; Stack-Based Subroutine Demo
; Uses RE as a descending stack pointer at 0xFE; port 0xFF handles I/O.
; Calls DOUBLE twice on R0 = 5 -> 10 -> 20, then outputs 20.
.org 0x00
MAIN:
    lda RE, 0xFE        ; RE = stack pointer (0xFE is free RAM)
    lda RD, 0xFF        ; RD = I/O port address
    lda R0, 0x05        ; R0 = initial value (5)
    call R1, DOUBLE     ; 1st call -> R0 = 10
    call R1, DOUBLE     ; 2nd call -> R0 = 20
    store R0, 0(RD)     ; output final result (20) to port 0xFF
    hlt

DOUBLE:
    store R1, 0(RE)     ; push return address at SP
    dec RE              ; SP--
    add R0, R0, R0      ; R0 = R0 * 2
    inc RE              ; SP++
    load R1, 0(RE)      ; pop return address from SP
    jmp R1              ; return to caller
`,
  },
  {
    id: 'recursive-countdown',
    title: 'Recursive Countdown',
    description:
      'Counts down recursively using return addresses pushed onto the RE stack, loads a marker value at the base case, and unwinds.',
    ioPort: 0xFF,
    source: `; Recursive Countdown
; Recurses from R2 = 4 to 0, saving return addresses on the RE stack.
; Outputs 4, 3, 2, 1 on descent, loads marker 0x42 at base case, unwinds, outputs 0x42.
.org 0x00
MAIN:
    lda RE, 0xFE        ; RE = stack pointer
    lda RD, 0xFF        ; RD = I/O port address
    lda R2, 0x04        ; R2 = initial countdown depth
    call R1, COUNTDOWN  ; start recursion
    store R0, 0(RD)     ; output base-case marker (0x42)
    hlt

COUNTDOWN:
    store R1, 0(RE)     ; push return address
    dec RE              ; SP--
    jz R2, BASE         ; base case when R2 == 0
    store R2, 0(RD)     ; emit current depth
    dec R2              ; depth - 1
    call R1, COUNTDOWN  ; recursive call
    jz RF, RETURN       ; unwind frame

BASE:
    lda R0, 0x42        ; base-case marker value

RETURN:
    inc RE              ; SP++
    load R1, 0(RE)      ; pop return address
    jmp R1              ; return to caller
`,
  },
  {
    id: 'relocation-demo',
    title: 'Relocation Demo',
    description:
      'Uses an absolute call at 0x00 and an absolute lda label reference so relocating to base 0x40 produces identical output.',
    ioPort: 0xFF,
    source: `; Relocation Demo
; Places an absolute call at 0x00 and loads a data label with lda.
; Relocating to base 0x40 and running from PC = 0x40 yields identical output (42).
.org 0x00
START:
    call R1, COMPUTE    ; 0x00: absolute call (relocatable)
    lda RE, 0xFF        ; 0x02: I/O port constant (not relocated)
    store R0, 0(RE)     ; 0x04: output computed sum (42)
    hlt                 ; 0x06: halt

COMPUTE:
    lda R2, DATA        ; 0x08: absolute data pointer (relocatable)
    load R3, 0(R2)      ; 0x0A: load first byte (19)
    load R4, 1(R2)      ; 0x0C: load second byte (23)
    add R0, R3, R4      ; 0x0E: R0 = 19 + 23 = 42
    jmp R1              ; 0x10: return to caller

DATA:
    .byte 19, 23        ; 0x12..0x13: operands
`,
  },
];
