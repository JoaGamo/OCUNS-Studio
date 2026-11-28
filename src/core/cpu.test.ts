import { describe, expect, it } from 'vitest';
import { Cpu } from './cpu';
import {
  HLT_ENCODING,
  OPCODES,
  RAM_SIZE,
  REG_COUNT,
  ZERO_REG,
  encodeI,
  encodeII,
  encodeIII,
  wrap8,
} from './isa';

/** Packs 16-bit instruction words into a little-endian byte image. */
function packProgram(words: readonly number[]): Uint8Array {
  const bytes = new Uint8Array(words.length * 2);
  for (let i = 0; i < words.length; i++) {
    const word = words[i] ?? 0;
    bytes[i * 2] = word & 0xFF;
    bytes[i * 2 + 1] = (word >>> 8) & 0xFF;
  }
  return bytes;
}

/** Places a 16-bit instruction word at a specific byte address (little-endian). */
function writeWordAt(image: Uint8Array, address: number, word: number): void {
  image[wrap8(address)] = word & 0xFF;
  image[wrap8(address + 1)] = (word >>> 8) & 0xFF;
}

/** Computes a signed 8-bit PC-relative offset from instrAddr + 2 to targetAddr. */
function relOffset(instrAddr: number, targetAddr: number): number {
  return wrap8(targetAddr - wrap8(instrAddr + 2));
}

describe('Cpu core semantics', () => {
  describe('1. RF (R15) hardwired to zero', () => {
    it('keeps R[15] === 0 across inc RF, lda RF, add RF, load RF, and call RF', () => {
      const image = new Uint8Array(RAM_SIZE);
      image[0x40] = 0x5A;

      const prog = [
        encodeIII(OPCODES.inc, ZERO_REG), // inc RF -> must remain 0
        encodeII(OPCODES.lda, ZERO_REG, 0xAB), // lda RF, 0xAB -> must remain 0
        encodeII(OPCODES.lda, 1, 0x22), // R1 = 0x22
        encodeII(OPCODES.lda, 2, 0x33), // R2 = 0x33
        encodeI(OPCODES.add, ZERO_REG, 1, 2), // add RF, R1, R2 -> must remain 0
        encodeII(OPCODES.lda, 3, 0x40), // R3 = 0x40
        encodeI(OPCODES.load, ZERO_REG, 3, 0), // load RF, 0(R3) -> must remain 0
        encodeII(OPCODES.call, ZERO_REG, 0x12), // call RF, 0x12 -> jumps, RF remains 0
        encodeIII(OPCODES.hlt),
      ];
      prog.forEach((word, idx) => writeWordAt(image, idx * 2, word));
      // Target at 0x12: add R4, RF, R1 -> verifies reading RF returns 0
      writeWordAt(image, 0x12, encodeI(OPCODES.add, 4, ZERO_REG, 1));
      writeWordAt(image, 0x14, encodeIII(OPCODES.hlt));

      const cpu = new Cpu();
      cpu.loadImage(image, 0);

      // Step each write-to-RF instruction individually and verify R[15] === 0 immediately after each
      cpu.stepInstruction(); // inc RF
      expect(cpu.getState().regs[ZERO_REG], 'inc RF must leave R[15] === 0').toBe(0);

      cpu.stepInstruction(); // lda RF, 0xAB
      expect(cpu.getState().regs[ZERO_REG], 'lda RF must leave R[15] === 0').toBe(0);

      cpu.stepInstruction(); // lda R1, 0x22
      cpu.stepInstruction(); // lda R2, 0x33
      cpu.stepInstruction(); // add RF, R1, R2
      expect(cpu.getState().regs[ZERO_REG], 'add RF must leave R[15] === 0').toBe(0);

      cpu.stepInstruction(); // lda R3, 0x40
      cpu.stepInstruction(); // load RF, 0(R3)
      expect(cpu.getState().regs[ZERO_REG], 'load RF must leave R[15] === 0').toBe(0);

      cpu.stepInstruction(); // call RF, 0x12
      expect(cpu.getState().regs[ZERO_REG], 'call RF must leave R[15] === 0').toBe(0);
      expect(cpu.getState().pc, 'call RF must still jump to 0x12').toBe(0x12);

      cpu.stepInstruction(); // add R4, RF, R1
      expect(cpu.getState().regs[4], 'reading RF as source operand must yield 0').toBe(0x22);
      expect(cpu.getState().regs[ZERO_REG], 'R[15] remains 0').toBe(0);
      expect(cpu.getWarnings().length, 'writes to RF should record warnings').toBe(5);
    });
  });

  describe('2. Two’s complement branches and shifts', () => {
    it('jg does NOT jump for 0xFF (-1), 0x80 (-128), or 0x00, and DOES jump for 0x7F (+127)', () => {
      const testCases: Array<{ label: string; value: number; shouldJump: boolean }> = [
        { label: '0xFF (-1)', value: 0xFF, shouldJump: false },
        { label: '0x80 (-128)', value: 0x80, shouldJump: false },
        { label: '0x00 (0)', value: 0x00, shouldJump: false },
        { label: '0x7F (+127)', value: 0x7F, shouldJump: true },
      ];

      for (const tc of testCases) {
        const cpu = new Cpu();
        // 0x00: lda R1, value
        // 0x02: jg R1, +4 (from PC+2=0x04 -> target 0x08)
        // 0x04: hlt
        // 0x08: hlt
        const image = new Uint8Array(RAM_SIZE);
        writeWordAt(image, 0x00, encodeII(OPCODES.lda, 1, tc.value));
        writeWordAt(image, 0x02, encodeII(OPCODES.jg, 1, relOffset(0x02, 0x08)));
        writeWordAt(image, 0x04, encodeIII(OPCODES.hlt));
        writeWordAt(image, 0x08, encodeIII(OPCODES.hlt));

        cpu.loadImage(image, 0x00);
        cpu.stepInstruction(); // lda
        cpu.stepInstruction(); // jg

        const expectedPc = tc.shouldJump ? 0x08 : 0x04;
        expect(
          cpu.getState().pc,
          `jg with R1=${tc.label} should ${tc.shouldJump ? 'jump to 0x08' : 'fall through to 0x04'}`,
        ).toBe(expectedPc);
      }
    });

    it('rsh performs arithmetic sign-extending shift and lsh zeroes out for shift >= 8', () => {
      const cpu = new Cpu();
      const prog = [
        encodeII(OPCODES.lda, 1, 0x80), // R1 = 0x80 (-128)
        encodeII(OPCODES.lda, 2, 0x01), // R2 = 1
        encodeI(OPCODES.rsh, 3, 1, 2), // R3 = rsh(0x80, 1) => 0xC0

        encodeII(OPCODES.lda, 4, 0x08), // R4 = 8
        encodeI(OPCODES.rsh, 5, 1, 4), // R5 = rsh(0x80, 8) => 0xFF (negative sign propagation)

        encodeII(OPCODES.lda, 6, 0x7F), // R6 = 0x7F (+127)
        encodeII(OPCODES.lda, 7, 0x0C), // R7 = 12 (>= 8)
        encodeI(OPCODES.rsh, 8, 6, 7), // R8 = rsh(0x7F, 12) => 0x00 (positive sign propagation)

        encodeII(OPCODES.lda, 9, 0xFF), // R9 = 0xFF
        encodeI(OPCODES.lsh, 10, 9, 4), // R10 = lsh(0xFF, 8) => 0x00
        encodeI(OPCODES.lsh, 11, 9, 7), // R11 = lsh(0xFF, 12) => 0x00
        encodeIII(OPCODES.hlt),
      ];

      cpu.loadImage(packProgram(prog), 0x00);
      cpu.run('instant');

      const { regs, status } = cpu.getState();
      expect(status, 'CPU should halt cleanly').toBe('HALTED');
      expect(regs[3], 'rsh(0x80, 1) must be 0xC0').toBe(0xC0);
      expect(regs[5], 'rsh(0x80, 8) must propagate negative sign to 0xFF').toBe(0xFF);
      expect(regs[8], 'rsh(0x7F, 12) must propagate positive sign to 0x00').toBe(0x00);
      expect(regs[10], 'lsh(0xFF, 8) must be 0x00').toBe(0x00);
      expect(regs[11], 'lsh(0xFF, 12) must be 0x00').toBe(0x00);
    });
  });

  describe('3. load/store asymmetry and signed 4-bit offsets', () => {
    it('store R1,-2(R2) with R2=0x10 writes mem[0x0E] and load R3,-2(R2) reads it back', () => {
      const cpu = new Cpu();
      const prog = [
        encodeII(OPCODES.lda, 1, 0xA7), // R1 = 0xA7 (value to store)
        encodeII(OPCODES.lda, 2, 0x10), // R2 = 0x10 (base address)
        // store is asymmetric: d=base(R2), s=value(R1), t=-2 (0xE)
        encodeI(OPCODES.store, 2, 1, -2),
        // load: d=dest(R3), s=base(R2), t=-2 (0xE)
        encodeI(OPCODES.load, 3, 2, -2),
        encodeIII(OPCODES.hlt),
      ];

      cpu.loadImage(packProgram(prog), 0x00);
      cpu.run('instant');

      const state = cpu.getState();
      expect(state.mem[0x0E], 'store R1,-2(R2) with R2=0x10 must write 0xA7 to mem[0x0E]').toBe(0xA7);
      expect(state.mem[0x10], 'base address mem[0x10] must not be overwritten').toBe(0x00);
      expect(state.regs[3], 'load R3,-2(R2) must read 0xA7 back into R3').toBe(0xA7);
    });

    it('wraps effective address in 8 bits (base 0x00 offset -1 => 0xFF; base 0xFE offset +3 => 0x01)', () => {
      // Use ioPort: null so 0xFF acts as ordinary RAM and we can verify mem[0xFF] directly
      const cpu = new Cpu({ ioPort: null });
      const prog = [
        encodeII(OPCODES.lda, 1, 0x5C), // R1 = 0x5C (value)
        encodeII(OPCODES.lda, 2, 0x00), // R2 = 0x00 (base)
        // store R1, -1(R2) -> EA = wrap8(0x00 + (-1)) = 0xFF
        encodeI(OPCODES.store, 2, 1, -1),
        // load R3, -1(R2) -> reads mem[0xFF]
        encodeI(OPCODES.load, 3, 2, -1),
        // Positive wrap: base 0xFE, offset +3 -> EA = wrap8(0xFE + 3) = 0x01
        encodeII(OPCODES.lda, 4, 0xFE),
        encodeII(OPCODES.lda, 6, 0x99),
        encodeI(OPCODES.store, 4, 6, 3), // writes mem[0x01] = 0x99
        encodeI(OPCODES.load, 5, 4, 3), // reads mem[0x01] into R5
        encodeIII(OPCODES.hlt),
      ];

      cpu.loadImage(packProgram(prog), 0x00);
      cpu.run('instant');

      const state = cpu.getState();
      expect(state.mem[0xFF], 'base 0x00 + offset -1 must wrap EA to 0xFF on store').toBe(0x5C);
      expect(state.regs[3], 'base 0x00 + offset -1 must wrap EA to 0xFF on load').toBe(0x5C);
      expect(state.mem[0x01], 'base 0xFE + offset +3 must wrap EA to 0x01 on store').toBe(0x99);
      expect(state.regs[5], 'base 0xFE + offset +3 must wrap EA to 0x01 on load').toBe(0x99);
    });
  });

  describe('4. Relative jumps forward and backward (offsets from PC+2)', () => {
    it('jumps forward and backward with jz using PC+2-relative signed offsets', () => {
      const cpu = new Cpu();
      const image = new Uint8Array(RAM_SIZE);

      // Layout (origin 0x00):
      // 0x00: lda R1, 0x00       (after fetch PC=0x02)
      // 0x02: jz R1, -> 0x10     (PC+2=0x04, offset = 0x10 - 0x04 = +12 = 0x0C)
      // 0x04: hlt                (skipped)
      // 0x0A: hlt                (backward jump target)
      // 0x10: jz R1, -> 0x0A     (PC+2=0x12, offset = 0x0A - 0x12 = -8 = 0xF8)
      writeWordAt(image, 0x00, encodeII(OPCODES.lda, 1, 0x00));
      writeWordAt(image, 0x02, encodeII(OPCODES.jz, 1, relOffset(0x02, 0x10)));
      writeWordAt(image, 0x04, encodeIII(OPCODES.hlt));
      writeWordAt(image, 0x0A, encodeIII(OPCODES.hlt));
      writeWordAt(image, 0x10, encodeII(OPCODES.jz, 1, relOffset(0x10, 0x0A)));

      cpu.loadImage(image, 0x00);
      cpu.stepInstruction(); // lda R1, 0
      expect(cpu.getState().pc, 'PC after lda at 0x00 must be 0x02').toBe(0x02);

      cpu.stepInstruction(); // forward jz to 0x10
      expect(cpu.getState().pc, 'forward jz from 0x02 with offset +12 must land on PC=0x10').toBe(0x10);

      cpu.stepInstruction(); // backward jz to 0x0A
      expect(cpu.getState().pc, 'backward jz from 0x10 with offset -8 must land on PC=0x0A').toBe(0x0A);
    });

    it('jumps forward and backward with jg using PC+2-relative signed offsets', () => {
      const cpu = new Cpu();
      const image = new Uint8Array(RAM_SIZE);

      // Layout (origin 0x00):
      // 0x00: lda R2, 0x05       (positive, after fetch PC=0x02)
      // 0x02: jg R2, -> 0x12     (PC+2=0x04, offset = 0x12 - 0x04 = +14 = 0x0E)
      // 0x04: hlt                (skipped)
      // 0x08: hlt                (backward target)
      // 0x12: jg R2, -> 0x08     (PC+2=0x14, offset = 0x08 - 0x14 = -12 = 0xF4)
      writeWordAt(image, 0x00, encodeII(OPCODES.lda, 2, 0x05));
      writeWordAt(image, 0x02, encodeII(OPCODES.jg, 2, relOffset(0x02, 0x12)));
      writeWordAt(image, 0x04, encodeIII(OPCODES.hlt));
      writeWordAt(image, 0x08, encodeIII(OPCODES.hlt));
      writeWordAt(image, 0x12, encodeII(OPCODES.jg, 2, relOffset(0x12, 0x08)));

      cpu.loadImage(image, 0x00);
      cpu.stepInstruction(); // lda R2, 5
      cpu.stepInstruction(); // forward jg to 0x12
      expect(cpu.getState().pc, 'forward jg from 0x02 with offset +14 must land on PC=0x12').toBe(0x12);

      cpu.stepInstruction(); // backward jg to 0x08
      expect(cpu.getState().pc, 'backward jg from 0x12 with offset -12 must land on PC=0x08').toBe(0x08);
    });
  });

  describe('5. call and jmp subroutine linkage', () => {
    it('call R1, target stores instrAddr+2 in R1 and jumps; jmp R1 returns to next instruction', () => {
      const cpu = new Cpu();
      const image = new Uint8Array(RAM_SIZE);

      // Main at 0x00:
      // 0x00: lda R2, 0x10
      // 0x02: call R1, 0x30     -> saves 0x04 in R1, jumps to 0x30
      // 0x04: inc R2            -> runs after return (R2 becomes 0x12)
      // 0x06: hlt
      // Subroutine at 0x30:
      // 0x30: inc R2            -> R2 becomes 0x11
      // 0x32: jmp R1            -> returns to 0x04
      writeWordAt(image, 0x00, encodeII(OPCODES.lda, 2, 0x10));
      writeWordAt(image, 0x02, encodeII(OPCODES.call, 1, 0x30));
      writeWordAt(image, 0x04, encodeIII(OPCODES.inc, 2));
      writeWordAt(image, 0x06, encodeIII(OPCODES.hlt));

      writeWordAt(image, 0x30, encodeIII(OPCODES.inc, 2));
      writeWordAt(image, 0x32, encodeIII(OPCODES.jmp, 1));

      cpu.loadImage(image, 0x00);
      cpu.stepInstruction(); // lda R2, 0x10
      cpu.stepInstruction(); // call R1, 0x30

      const afterCall = cpu.getState();
      expect(afterCall.regs[1], 'call at 0x02 must save return address 0x04 in R1').toBe(0x04);
      expect(afterCall.pc, 'call must jump to target 0x30').toBe(0x30);

      cpu.stepInstruction(); // inc R2 at 0x30
      expect(cpu.getState().regs[2], 'subroutine body must execute and increment R2 to 0x11').toBe(0x11);

      cpu.stepInstruction(); // jmp R1 at 0x32
      expect(cpu.getState().pc, 'jmp R1 must return PC to 0x04').toBe(0x04);

      cpu.stepInstruction(); // inc R2 at 0x04
      expect(cpu.getState().regs[2], 'instruction after call must execute and increment R2 to 0x12').toBe(0x12);
      expect(cpu.getState().pc, 'PC after post-call instruction must be 0x06').toBe(0x06);

      cpu.stepInstruction(); // hlt at 0x06
      expect(cpu.getState().status, 'program should halt cleanly after return').toBe('HALTED');
    });
  });

  describe('6. Time travel (stepMicro / stepBackMicro)', () => {
    it('reverses 20 micro-steps with exact deep equality of PC, 16 regs, 256 mem bytes, phase, cycles, and status', () => {
      const cpu = new Cpu();
      // 4 instructions * 5 micro-steps = 20 micro-steps, mutating registers, RAM, PC, and cycles
      const prog = [
        encodeII(OPCODES.lda, 1, 0x42), // R1 = 0x42
        encodeII(OPCODES.lda, 2, 0x50), // R2 = 0x50
        encodeI(OPCODES.add, 3, 1, 2), // R3 = 0x92
        encodeI(OPCODES.store, 2, 3, 2), // mem[0x52] = 0x92
        encodeIII(OPCODES.hlt),
      ];
      cpu.loadImage(packProgram(prog), 0x00);

      const initial = cpu.getState();
      expect(initial.regs.length, 'initial regs length must be 16').toBe(REG_COUNT);
      expect(initial.mem.length, 'initial mem length must be 256').toBe(RAM_SIZE);

      for (let i = 0; i < 20; i++) {
        cpu.stepMicro();
      }

      const after20 = cpu.getState();
      expect(after20.cycles, '20 micro-steps (4 instructions) should advance 4 cycles').toBe(4);
      expect(after20.pc, 'PC should have advanced to 0x08').toBe(0x08);
      expect(after20.regs[1], 'R1 should be mutated before rewind').toBe(0x42);
      expect(after20.regs[3], 'R3 should be mutated before rewind').toBe(0x92);
      expect(after20.mem[0x52], 'mem[0x52] should be mutated before rewind').toBe(0x92);

      for (let i = 0; i < 20; i++) {
        const steppedBack = cpu.stepBackMicro();
        expect(steppedBack, `stepBackMicro #${i + 1} must succeed`).toBe(true);
      }

      const restored = cpu.getState();
      expect(restored.pc, 'restored PC must match initial').toBe(initial.pc);
      expect(restored.ir, 'restored IR must match initial').toBe(initial.ir);
      expect(Array.from(restored.regs), 'all 16 registers must deep-equal initial').toEqual(
        Array.from(initial.regs),
      );
      expect(Array.from(restored.mem), 'all 256 memory bytes must deep-equal initial').toEqual(
        Array.from(initial.mem),
      );
      expect(restored.phase, 'restored phase must match initial').toBe(initial.phase);
      expect(restored.cycles, 'restored cycles must match initial').toBe(initial.cycles);
      expect(restored.status, 'restored status must match initial').toBe(initial.status);

      expect(cpu.stepBackMicro(), 'stepBackMicro past initial state must return false').toBe(false);
    });
  });

  describe('7. Fetch micro-architecture (little-endian IR & PC+2 in FETCH_HIGH)', () => {
    it('fetches low byte from PC, high byte from PC+1, assembles little-endian IR, and increments PC by 2 during FETCH_HIGH', () => {
      const cpu = new Cpu();
      // Instruction word 0x83CD loaded at origin 0x10 -> low byte 0xCD at 0x10, high byte 0x83 at 0x11
      cpu.loadImage([0xCD, 0x83], 0x10);

      const lowTrace = cpu.stepMicro();
      const afterLow = cpu.getState();
      expect(lowTrace.phase, 'first micro-step must be FETCH_LOW').toBe('FETCH_LOW');
      expect(lowTrace.addressBus, 'FETCH_LOW must read from PC (0x10)').toBe(0x10);
      expect(lowTrace.dataBus, 'FETCH_LOW must fetch low byte 0xCD').toBe(0xCD);
      expect(afterLow.pc, 'PC must NOT increment during FETCH_LOW').toBe(0x10);
      expect(afterLow.phase, 'phase after FETCH_LOW must be FETCH_HIGH').toBe('FETCH_HIGH');

      const highTrace = cpu.stepMicro();
      const afterHigh = cpu.getState();
      expect(highTrace.phase, 'second micro-step must be FETCH_HIGH').toBe('FETCH_HIGH');
      expect(highTrace.addressBus, 'FETCH_HIGH must read from PC+1 (0x11)').toBe(0x11);
      expect(highTrace.dataBus, 'FETCH_HIGH must fetch high byte 0x83').toBe(0x83);
      expect(highTrace.ir, 'FETCH_HIGH trace IR must be assembled little-endian 0x83CD').toBe(0x83CD);
      expect(afterHigh.ir, 'CPU IR must be 0x83CD (low | high<<8)').toBe(0x83CD);
      expect(afterHigh.pc, 'PC must increment by 2 during FETCH_HIGH to 0x12').toBe(0x12);
      expect(afterHigh.phase, 'phase after FETCH_HIGH must be DECODE').toBe('DECODE');
    });

    it('wraps PC+1 and PC+2 in 8 bits when fetching at 0xFF', () => {
      const cpu = new Cpu({ ioPort: null });
      const image = new Uint8Array(RAM_SIZE);
      // 0x00: call RF, 0x10 -> low byte at 0x00 is 0x10
      // 0x10: lda R1, 0xFF
      // 0x12: jmp R1 -> positions PC at 0xFF
      // 0xFF: 0xAA (low byte), wraps to 0x00: 0x10 (high byte) -> IR = 0x10AA, PC wraps to 0x01
      writeWordAt(image, 0x00, encodeII(OPCODES.call, ZERO_REG, 0x10));
      writeWordAt(image, 0x10, encodeII(OPCODES.lda, 1, 0xFF));
      writeWordAt(image, 0x12, encodeIII(OPCODES.jmp, 1));
      image[0xFF] = 0xAA;

      cpu.loadImage(image, 0x00);
      cpu.stepInstruction(); // call RF, 0x10
      cpu.stepInstruction(); // lda R1, 0xFF
      cpu.stepInstruction(); // jmp R1 -> PC = 0xFF
      expect(cpu.getState().pc, 'PC must be positioned at 0xFF before wrap fetch').toBe(0xFF);

      const lowTrace = cpu.stepMicro();
      expect(lowTrace.addressBus, 'FETCH_LOW at 0xFF reads 0xFF').toBe(0xFF);
      expect(lowTrace.dataBus, 'FETCH_LOW reads 0xAA').toBe(0xAA);

      const highTrace = cpu.stepMicro();
      const afterHigh = cpu.getState();
      expect(highTrace.addressBus, 'FETCH_HIGH wraps PC+1 to 0x00').toBe(0x00);
      expect(highTrace.dataBus, 'FETCH_HIGH reads 0x10 from 0x00').toBe(0x10);
      expect(afterHigh.ir, 'IR assembled across wrap boundary must be 0x10AA').toBe(0x10AA);
      expect(afterHigh.pc, 'PC must wrap from 0xFF + 2 to 0x01').toBe(0x01);
    });
  });

  describe('8. hlt instruction and halted no-op', () => {
    it('encodes hlt as 0xF000, sets status HALTED, and makes subsequent stepMicro a no-op', () => {
      const hltWord = encodeIII(OPCODES.hlt);
      expect(hltWord, 'hlt encoding must be 0xF000').toBe(0xF000);
      expect(HLT_ENCODING, 'HLT_ENCODING constant must be 0xF000').toBe(0xF000);

      const cpu = new Cpu();
      cpu.loadImage(packProgram([hltWord, encodeII(OPCODES.lda, 1, 0x99)]), 0x00);

      cpu.stepInstruction();
      const haltedState = cpu.getState();
      expect(haltedState.status, 'hlt must set status to HALTED').toBe('HALTED');
      expect(haltedState.ir, 'IR after hlt must be 0xF000').toBe(0xF000);
      expect(haltedState.cycles, 'hlt completes 1 cycle').toBe(1);
      const historyBeforeNoop = cpu.getHistoryLength();

      const noopTrace = cpu.stepMicro();
      const afterNoop = cpu.getState();
      expect(noopTrace.controlSignals, 'halted stepMicro emits no control signals').toEqual([]);
      expect(afterNoop.status, 'status remains HALTED').toBe('HALTED');
      expect(afterNoop.pc, 'PC unchanged while halted').toBe(haltedState.pc);
      expect(afterNoop.ir, 'IR unchanged while halted').toBe(haltedState.ir);
      expect(afterNoop.cycles, 'cycles unchanged while halted').toBe(haltedState.cycles);
      expect(afterNoop.phase, 'phase unchanged while halted').toBe(haltedState.phase);
      expect(Array.from(afterNoop.regs), 'registers unchanged while halted').toEqual(
        Array.from(haltedState.regs),
      );
      expect(Array.from(afterNoop.mem), 'memory unchanged while halted').toEqual(
        Array.from(haltedState.mem),
      );
      expect(cpu.getHistoryLength(), 'halted stepMicro must not push history').toBe(historyBeforeNoop);
    });
  });

  describe('9. Memory-mapped I/O trap and ioPort null mode', () => {
    it('traps load from ioPort 0xFF into WAITING_INPUT and completes into dest reg on WRITEBACK after supplyInput(5)', () => {
      const cpu = new Cpu({ ioPort: 0xFF });
      const prog = [
        // load R4, -1(RF) -> EA = wrap8(0 - 1) = 0xFF
        encodeI(OPCODES.load, 4, ZERO_REG, -1),
        encodeIII(OPCODES.hlt),
      ];
      cpu.loadImage(packProgram(prog), 0x00);

      // FETCH_LOW -> FETCH_HIGH -> DECODE -> EXECUTE (traps)
      cpu.stepMicro(); // FETCH_LOW
      cpu.stepMicro(); // FETCH_HIGH
      cpu.stepMicro(); // DECODE
      const execTrace = cpu.stepMicro(); // EXECUTE -> WAITING_INPUT

      const waitingState = cpu.getState();
      expect(execTrace.phase, 'trap happens during EXECUTE').toBe('EXECUTE');
      expect(execTrace.addressBus, 'I/O read address bus must be 0xFF').toBe(0xFF);
      expect(waitingState.status, 'load from ioPort must enter WAITING_INPUT').toBe('WAITING_INPUT');
      expect(waitingState.regs[4], 'destination register must not be written yet').toBe(0);

      // Stepping while waiting without input must remain WAITING_INPUT
      cpu.stepMicro();
      expect(cpu.getState().status, 'stepMicro without input stays WAITING_INPUT').toBe('WAITING_INPUT');

      // Out-of-range inputs are rejected
      expect(cpu.supplyInput(256), 'supplyInput(256) must be rejected').toBe(false);
      expect(cpu.supplyInput(-129), 'supplyInput(-129) must be rejected').toBe(false);
      expect(cpu.supplyInput(1.5), 'non-integer supplyInput must be rejected').toBe(false);

      // Supply valid input 5
      expect(cpu.supplyInput(5), 'supplyInput(5) must succeed').toBe(true);
      const beforeWb = cpu.getState();
      expect(beforeWb.status, 'supplyInput resumes status to RUNNING').toBe('RUNNING');
      expect(beforeWb.phase, 'supplyInput transitions phase to WRITEBACK').toBe('WRITEBACK');
      expect(beforeWb.regs[4], 'R4 is still 0 prior to WRITEBACK micro-step').toBe(0);

      // Complete WRITEBACK
      const wbTrace = cpu.stepMicro();
      const afterWb = cpu.getState();
      expect(wbTrace.phase, 'next stepMicro must execute WRITEBACK').toBe('WRITEBACK');
      expect(afterWb.regs[4], 'WRITEBACK must commit supplied value 5 into R4').toBe(5);
      expect(afterWb.phase, 'phase returns to FETCH_LOW after WRITEBACK').toBe('FETCH_LOW');
      expect(afterWb.cycles, 'load instruction completed 1 cycle').toBe(1);
    });

    it('emits IoOutput with exact hex, unsigned, signed, and ascii on write to ioPort 0xFF', () => {
      const cpu = new Cpu({ ioPort: 0xFF });
      const prog = [
        encodeII(OPCODES.lda, 1, 0x41), // 'A' (65, +65, printable)
        encodeI(OPCODES.store, ZERO_REG, 1, -1), // store R1, -1(RF) -> EA=0xFF
        encodeII(OPCODES.lda, 2, 0xFE), // 254, -2, non-ASCII
        encodeI(OPCODES.store, ZERO_REG, 2, -1), // store R2, -1(RF) -> EA=0xFF
        encodeII(OPCODES.lda, 3, 0x0A), // 10, +10, control char (ascii=null)
        encodeI(OPCODES.store, ZERO_REG, 3, -1), // store R3, -1(RF) -> EA=0xFF
        encodeIII(OPCODES.hlt),
      ];
      cpu.loadImage(packProgram(prog), 0x00);
      cpu.run('instant');

      const outputs = cpu.getOutputs();
      expect(outputs, 'three writes to ioPort must emit three IoOutput records').toEqual([
        {
          value: 0x41,
          hex: '0x41',
          unsigned: 65,
          signed: 65,
          ascii: 'A',
          address: 0xFF,
        },
        {
          value: 0xFE,
          hex: '0xFE',
          unsigned: 254,
          signed: -2,
          ascii: null,
          address: 0xFF,
        },
        {
          value: 0x0A,
          hex: '0x0A',
          unsigned: 10,
          signed: 10,
          ascii: null,
          address: 0xFF,
        },
      ]);
      expect(cpu.getState().mem[0xFF], 'writing to I/O port must not overwrite RAM at 0xFF').toBe(0);
    });

    it('treats 0xFF as ordinary RAM when ioPort is null', () => {
      const cpu = new Cpu({ ioPort: null });
      const prog = [
        encodeII(OPCODES.lda, 1, 0x7B),
        encodeI(OPCODES.store, ZERO_REG, 1, -1), // store R1 -> mem[0xFF]
        encodeI(OPCODES.load, 2, ZERO_REG, -1), // load R2 <- mem[0xFF]
        encodeIII(OPCODES.hlt),
      ];
      cpu.loadImage(packProgram(prog), 0x00);
      cpu.run('instant');

      const state = cpu.getState();
      expect(state.status, 'load from 0xFF with ioPort=null must not wait for input').toBe('HALTED');
      expect(state.mem[0xFF], 'store to 0xFF with ioPort=null must write ordinary RAM').toBe(0x7B);
      expect(state.regs[2], 'load from 0xFF with ioPort=null must read back 0x7B from RAM').toBe(0x7B);
      expect(cpu.getOutputs(), 'writes to 0xFF with ioPort=null must emit no IoOutput').toEqual([]);
    });
  });

  describe('10. ALU instructions via CPU (8-bit wrap)', () => {
    it('executes add, sub, and, xor with 8-bit wrap through the CPU datapath', () => {
      const cpu = new Cpu();
      const prog = [
        encodeII(OPCODES.lda, 1, 0xF0),
        encodeII(OPCODES.lda, 2, 0x25),
        encodeI(OPCODES.add, 3, 1, 2), // (0xF0 + 0x25) & 0xFF = 0x15
        encodeI(OPCODES.sub, 4, 2, 1), // (0x25 - 0xF0) & 0xFF = 0x35
        encodeI(OPCODES.and, 5, 1, 2), // 0xF0 & 0x25 = 0x20
        encodeI(OPCODES.xor, 6, 1, 2), // 0xF0 ^ 0x25 = 0xD5
        encodeIII(OPCODES.hlt),
      ];
      cpu.loadImage(packProgram(prog), 0x00);
      cpu.run('instant');

      const { regs, status } = cpu.getState();
      expect(status, 'CPU must halt after ALU program').toBe('HALTED');
      expect(regs[3], 'add 0xF0 + 0x25 wraps to 0x15').toBe(0x15);
      expect(regs[4], 'sub 0x25 - 0xF0 wraps to 0x35').toBe(0x35);
      expect(regs[5], 'and 0xF0 & 0x25 === 0x20').toBe(0x20);
      expect(regs[6], 'xor 0xF0 ^ 0x25 === 0xD5').toBe(0xD5);
    });
  });

  describe('11. Public mutation API, queue lifecycle, and non-zero origin loading', () => {
    it('reset() and clearQueue() clear queued I/O input', () => {
      const cpu = new Cpu();
      cpu.loadImage(packProgram([encodeIII(OPCODES.hlt)]), 0x00);
      cpu.queueInput(0x11);
      cpu.queueInput(0x22);
      expect(cpu.getState().ioQueue, 'queued inputs must appear in state').toEqual([0x11, 0x22]);

      cpu.reset();
      expect(cpu.getState().ioQueue, 'reset() must empty ioQueue').toEqual([]);

      cpu.queueInput(0x33);
      cpu.clearQueue();
      expect(cpu.getState().ioQueue, 'clearQueue() must empty ioQueue').toEqual([]);
    });

    it('setQueue() replaces existing queued values rather than appending and wraps to 0..255', () => {
      const cpu = new Cpu();
      cpu.queueInput(0xAA);
      cpu.queueInput(0xBB);
      cpu.setQueue([0x101, -1, 0x2A]);

      expect(cpu.getState().ioQueue, 'setQueue() must replace and normalize to bytes').toEqual([
        0x01,
        0xFF,
        0x2A,
      ]);
    });

    it('setRegister() and setMemoryByte() push undoable snapshots and preserve RF === 0 with warning', () => {
      const cpu = new Cpu();
      cpu.loadImage(packProgram([encodeIII(OPCODES.hlt)]), 0x00);

      cpu.setRegister(2, 0x1AB);
      expect(cpu.getState().regs[2], 'setRegister must normalize value to 8 bits').toBe(0xAB);
      expect(cpu.stepBackMicro(), 'stepBackMicro must undo setRegister').toBe(true);
      expect(cpu.getState().regs[2], 'R2 must be restored to 0 after undo').toBe(0x00);

      cpu.setRegister(ZERO_REG, 0x55);
      expect(cpu.getState().regs[ZERO_REG], 'RF must remain 0 after setRegister(RF, ...)').toBe(0);
      expect(cpu.getWarnings().length, 'setRegister(RF, ...) must emit a warning').toBe(1);
      const events = cpu.drainEvents();
      expect(
        events.some((ev) => ev.kind === 'warning' && ev.value === 0x55),
        'setRegister(RF, ...) must emit a pedagogical warning event',
      ).toBe(true);
      expect(cpu.stepBackMicro(), 'stepBackMicro must undo setRegister(RF, ...)').toBe(true);
      expect(cpu.getWarnings().length, 'warning history must be restored after undo').toBe(0);
      expect(cpu.getState().regs[ZERO_REG], 'RF remains 0 after undo').toBe(0);

      cpu.setMemoryByte(0x20, 0x1CD);
      expect(cpu.getState().mem[0x20], 'setMemoryByte must normalize byte to 8 bits').toBe(0xCD);
      expect(cpu.stepBackMicro(), 'stepBackMicro must undo setMemoryByte').toBe(true);
      expect(cpu.getState().mem[0x20], 'mem[0x20] must be restored to 0 after undo').toBe(0x00);
    });

    it('supplyInput() pushes history so stepBackMicro() returns to WAITING_INPUT', () => {
      const cpu = new Cpu({ ioPort: 0xFF });
      const prog = [
        encodeI(OPCODES.load, 4, ZERO_REG, -1), // load R4, -1(RF) -> EA = 0xFF
        encodeIII(OPCODES.hlt),
      ];
      cpu.loadImage(packProgram(prog), 0x00);

      cpu.stepMicro(); // FETCH_LOW
      cpu.stepMicro(); // FETCH_HIGH
      cpu.stepMicro(); // DECODE
      cpu.stepMicro(); // EXECUTE -> WAITING_INPUT
      expect(cpu.getState().status, 'CPU must be WAITING_INPUT before supplyInput').toBe(
        'WAITING_INPUT',
      );

      expect(cpu.supplyInput(0x37), 'supplyInput(0x37) must succeed').toBe(true);
      expect(cpu.getState().status, 'status becomes RUNNING after supplyInput').toBe('RUNNING');
      expect(cpu.getState().phase, 'phase advances to WRITEBACK after supplyInput').toBe(
        'WRITEBACK',
      );

      expect(cpu.stepBackMicro(), 'stepBackMicro must undo supplyInput').toBe(true);
      const rewound = cpu.getState();
      expect(rewound.status, 'rewound status must return to WAITING_INPUT').toBe('WAITING_INPUT');
      expect(rewound.phase, 'rewound phase must return to EXECUTE').toBe('EXECUTE');
      expect(rewound.regs[4], 'R4 remains unwritten after rewind').toBe(0);

      expect(cpu.supplyInput(0x42), 'CPU must accept a new supplyInput after rewind').toBe(true);
      cpu.stepMicro(); // WRITEBACK
      expect(cpu.getState().regs[4], 'WRITEBACK must commit newly supplied value 0x42').toBe(0x42);
    });

    it('loadImage(image.subarray(0x10), 0x10) starts PC at 0x10 and executes the instruction at 0x10', () => {
      const cpu = new Cpu();
      const image = new Uint8Array(RAM_SIZE);
      writeWordAt(image, 0x00, encodeII(OPCODES.lda, 1, 0xEE));
      writeWordAt(image, 0x10, encodeII(OPCODES.lda, 1, 0x77));
      writeWordAt(image, 0x12, encodeIII(OPCODES.hlt));

      cpu.loadImage(image.subarray(0x10), 0x10);
      const initial = cpu.getState();
      expect(initial.pc, 'initial PC must start at origin 0x10').toBe(0x10);
      expect(initial.mem[0x10], 'low byte at 0x10 must match lda immediate 0x77').toBe(0x77);
      expect(initial.mem[0x11], 'high byte at 0x11 must match lda R1 opcode 0x81').toBe(0x81);
      expect(initial.mem[0x00], 'bytes prior to origin 0x10 must stay 0').toBe(0x00);

      cpu.run('instant');
      const finalState = cpu.getState();
      expect(finalState.status, 'CPU must halt after executing from origin 0x10').toBe('HALTED');
      expect(finalState.regs[1], 'R1 must receive 0x77 from the instruction at 0x10').toBe(0x77);
      expect(finalState.pc, 'PC must advance past hlt at 0x12 to 0x14').toBe(0x14);
    });
  });
});
