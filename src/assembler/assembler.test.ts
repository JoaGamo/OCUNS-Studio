import { describe, expect, it } from 'vitest';
import { assemble } from './assembler';
import { disassemble, disassembleAt } from './disassembler';
import { relocate } from './relocator';
import { OPCODES, RAM_SIZE, encodeI, encodeII, encodeIII } from '../core/isa';

describe('Assembler, Disassembler, and Relocator', () => {
  describe('assemble + disassemble round-trip', () => {
    it('round-trips all 16 opcodes byte-for-byte via disassembleAt and disassemble', () => {
      const source = `
.org 0x00
START:
    add R0, R1, R2
    sub R3, R4, R5
    and R6, R7, R8
    xor R9, RA, RB
    lsh RC, RD, RE
    rsh R0, R1, R2
    load R3, 0(R4)
    load R5, 7(R6)
    load R7, -1(R8)
    load R9, -8(RA)
    store R1, 0(R2)
    store R3, 5(R4)
    store R5, -2(R6)
    store R7, -8(R8)
    lda R0, 0x5A
    lda R1, SUB
    jz R0, SKIP
    jg R1, START
SKIP:
    call R2, SUB
    jmp R2
    inc R3
    dec R4
    hlt
SUB:
    inc R0
    jmp R2
`;
      const first = assemble(source);
      expect(first.ok, `diagnostics: ${JSON.stringify(first.diagnostics)}`).toBe(true);
      expect(first.diagnostics).toEqual([]);

      // Disassemble at every assembled instruction address and reassemble
      const instrAddrs = [...first.addressToLine.keys()].sort((a, b) => a - b);
      expect(instrAddrs.length).toBeGreaterThan(0);

      const disassembledLines: string[] = [];
      for (const addr of instrAddrs) {
        const row = disassembleAt(first.image, addr);
        expect(row.address).toBe(addr);
        expect(row.bytes).toEqual([first.image[addr], first.image[(addr + 1) & 0xFF]]);
        disassembledLines.push(row.text);
      }

      const reassembled = assemble(disassembledLines.join('\n'));
      expect(
        reassembled.ok,
        `reassembly diagnostics: ${JSON.stringify(reassembled.diagnostics)}`,
      ).toBe(true);
      expect(reassembled.diagnostics).toEqual([]);
      expect(Array.from(reassembled.image)).toEqual(Array.from(first.image));

      // disassemble() stops right after hlt (before SUB)
      const rowsUntilHlt = disassemble(first.image, 0);
      expect(rowsUntilHlt[rowsUntilHlt.length - 1].mnemonic).toBe('hlt');
      expect(rowsUntilHlt.length).toBe(instrAddrs.length - 2);
    });

    it('prints store as store Rs, off(Rd) and load as load Rd, off(Rs) with negative -N offsets', () => {
      const src = `
    load R2, -3(R5)
    store R1, -2(R4)
    store R6, 4(R9)
    hlt
`;
      const res = assemble(src);
      expect(res.ok).toBe(true);

      // Verify raw little-endian encoding confirms store asymmetry (d=base, s=value)
      const loadWord = res.image[0] | (res.image[1] << 8);
      const storeNegWord = res.image[2] | (res.image[3] << 8);
      const storePosWord = res.image[4] | (res.image[5] << 8);
      expect(loadWord).toBe(encodeI(OPCODES.load, 2, 5, -3));
      expect(storeNegWord).toBe(encodeI(OPCODES.store, 4, 1, -2));
      expect(storePosWord).toBe(encodeI(OPCODES.store, 9, 6, 4));

      const rows = disassemble(res.image, 0);
      expect(rows.map((r) => r.text)).toEqual([
        'load R2, -3(R5)',
        'store R1, -2(R4)',
        'store R6, 4(R9)',
        'hlt',
      ]);
      expect(rows[0].format).toBe('I');
      expect(rows[1].format).toBe('I');
      expect(rows[3].format).toBe('III');
    });

    it('formats jz/jg with label target when symbols provided and signed relative offset otherwise', () => {
      const src = `
LOOP:
    dec R0
    jz R0, DONE
    jg R0, LOOP
DONE:
    hlt
`;
      const res = assemble(src);
      expect(res.ok).toBe(true);

      // Addresses: 0x00 dec R0, 0x02 jz R0, DONE(0x06 -> rel +2), 0x04 jg R0, LOOP(0x00 -> rel -6), 0x06 hlt
      const withoutSyms = disassemble(res.image, 0);
      expect(withoutSyms.map((r) => r.text)).toEqual([
        'dec R0',
        'jz R0, 2',
        'jg R0, -6',
        'hlt',
      ]);

      const withSyms = disassemble(res.image, 0, 256, res.symbols);
      expect(withSyms.map((r) => r.text)).toEqual([
        'dec R0',
        'jz R0, DONE',
        'jg R0, LOOP',
        'hlt',
      ]);
    });

    it('accepts R10..R15 aliases and round-trips cleanly', () => {
      const res = assemble('add R10, R11, R15\ninc R14\nhlt');
      expect(res.ok).toBe(true);
      const rows = disassemble(res.image, 0);
      expect(rows.map((r) => r.text)).toEqual(['add RA, RB, RF', 'inc RE', 'hlt']);
      const again = assemble(rows.map((r) => r.text).join('\n'));
      expect(again.ok).toBe(true);
      expect(Array.from(again.image)).toEqual(Array.from(res.image));
    });
  });

  describe('disassemble termination and edge cases', () => {
    it('stops after hlt and omits trailing zero rows', () => {
      const image = new Uint8Array(RAM_SIZE);
      const ldaWord = encodeII(OPCODES.lda, 0, 0x12);
      const hltWord = encodeIII(OPCODES.hlt);
      image[0] = ldaWord & 0xFF;
      image[1] = (ldaWord >>> 8) & 0xFF;
      image[2] = hltWord & 0xFF;
      image[3] = (hltWord >>> 8) & 0xFF;

      const rows = disassemble(image, 0, 256);
      expect(rows).toHaveLength(2);
      expect(rows[0].text).toBe('lda R0, 0x12');
      expect(rows[1].text).toBe('hlt');
    });

    it('bounds zero-filled images without hlt to maxRows and image size without infinite looping', () => {
      const empty = new Uint8Array(RAM_SIZE);

      const bounded = disassemble(empty, 0, 5);
      expect(bounded).toHaveLength(5);
      expect(bounded.every((r) => r.text === 'add R0, R0, R0')).toBe(true);

      const full = disassemble(empty, 0, 256);
      expect(full).toHaveLength(RAM_SIZE / 2);

      const zeroMax = disassemble(empty, 0, 0);
      expect(zeroMax).toHaveLength(0);
    });

    it('wraps high byte read at address 0xFF to 0x00 in disassembleAt', () => {
      const image = new Uint8Array(RAM_SIZE);
      image[0xFF] = 0x34;
      image[0x00] = 0x82; // lda R2, 0x34
      const row = disassembleAt(image, 0xFF);
      expect(row.address).toBe(0xFF);
      expect(row.bytes).toEqual([0x34, 0x82]);
      expect(row.text).toBe('lda R2, 0x34');
      expect(row.format).toBe('II');
    });
  });

  describe('assembler diagnostics', () => {
    it('reports an error when load/store offset is 9 (outside [-8, +7])', () => {
      const resLoad = assemble('load R0, 9(R1)\nhlt');
      expect(resLoad.ok).toBe(false);
      expect(resLoad.diagnostics.length).toBeGreaterThan(0);
      expect(resLoad.diagnostics[0].severity).toBe('error');
      expect(resLoad.diagnostics[0].message.toLowerCase()).toContain('offset');

      const resStore = assemble('store R0, 9(R1)\nhlt');
      expect(resStore.ok).toBe(false);
      expect(resStore.diagnostics[0].message.toLowerCase()).toContain('offset');
    });

    it('reports an error for an undefined label', () => {
      const res = assemble('call R1, MISSING_LABEL\nhlt');
      expect(res.ok).toBe(false);
      expect(res.diagnostics).toHaveLength(1);
      expect(res.diagnostics[0].severity).toBe('error');
      expect(res.diagnostics[0].message).toContain('MISSING_LABEL');
    });

    it('reports an error for an out-of-range relative jump (> +127 or < -128)', () => {
      const resForward = assemble(`
.org 0x00
    jz R0, FAR
.org 0xA0
FAR:
    hlt
`);
      expect(resForward.ok).toBe(false);
      expect(resForward.diagnostics.length).toBeGreaterThan(0);
      expect(resForward.diagnostics[0].message.toLowerCase()).toContain('relative jump');

      const resBackward = assemble(`
.org 0x00
START:
    inc R0
.org 0x90
    jg R0, START
    hlt
`);
      expect(resBackward.ok).toBe(false);
      expect(resBackward.diagnostics.length).toBeGreaterThan(0);
      expect(resBackward.diagnostics[0].message.toLowerCase()).toContain('relative jump');
    });
  });

  describe('relocate', () => {
    it('shifts image to base, rewrites only absolute refs, and reports only ref diffs', () => {
      const src = `
.org 0x00
START:
    call R1, WORKER
    lda R2, TABLE
    jz RF, END
END:
    hlt
WORKER:
    inc R0
    jmp R1
TABLE:
    .byte 0x11, 0x22
`;
      const assembled = assemble(src);
      expect(assembled.ok).toBe(true);
      // Only call and lda with label produce relocation refs; jz does not
      expect(assembled.relocations).toHaveLength(2);
      expect(assembled.relocations.map((r) => r.kind)).toEqual(['call', 'lda']);

      const base = 0x40;
      const originalSnapshot = new Uint8Array(assembled.image);
      const relocated = relocate(assembled.image, assembled.relocations, base);

      expect(relocated.base).toBe(base);
      expect(relocated.image.length).toBe(RAM_SIZE);
      // Original image untouched
      expect(Array.from(assembled.image)).toEqual(Array.from(originalSnapshot));

      // Bytes before base are zero
      for (let i = 0; i < base; i++) {
        expect(relocated.image[i]).toBe(0);
      }

      // Diff contains ONLY the 2 absolute-address bytes, not copied code bytes
      expect(relocated.diff).toEqual([
        {
          address: 0x00 + base,
          from: assembled.symbols.get('WORKER')!,
          to: (assembled.symbols.get('WORKER')! + base) & 0xFF,
          label: 'WORKER',
        },
        {
          address: 0x02 + base,
          from: assembled.symbols.get('TABLE')!,
          to: (assembled.symbols.get('TABLE')! + base) & 0xFF,
          label: 'TABLE',
        },
      ]);

      // Patched low bytes match diff.to; high bytes unchanged from original
      expect(relocated.image[0x00 + base]).toBe(relocated.diff[0].to);
      expect(relocated.image[0x01 + base]).toBe(assembled.image[0x01]);
      expect(relocated.image[0x02 + base]).toBe(relocated.diff[1].to);
      expect(relocated.image[0x03 + base]).toBe(assembled.image[0x03]);
      // Relative jump byte untouched
      expect(relocated.image[0x04 + base]).toBe(assembled.image[0x04]);
      expect(relocated.image[0x05 + base]).toBe(assembled.image[0x05]);
      // Data table shifted cleanly
      const tableAddr = assembled.symbols.get('TABLE')!;
      expect(relocated.image[tableAddr + base]).toBe(0x11);
      expect(relocated.image[tableAddr + base + 1]).toBe(0x22);
    });

    it('drops bytes past 0xFF without wrapping and clamps overflowed ref diff to 0xFF', () => {
      const image = new Uint8Array(RAM_SIZE);
      image[0x00] = 0xAA;
      image[0xF0] = 0xBB; // beyond 0xFF when base = 0x20, must be dropped not wrapped

      const relocated = relocate(
        image,
        [{ address: 0xF0, line: 10, label: 'LATE', kind: 'call' }],
        0x20,
      );

      expect(relocated.image[0x10]).toBe(0x00); // did NOT wrap 0xF0 + 0x20 -> 0x10
      expect(relocated.image[0x20]).toBe(0xAA);
      expect(relocated.diff).toEqual([
        { address: 0x110, from: 0xBB, to: 0xFF, label: 'LATE' },
      ]);
    });

    it('rejects relocation bases outside [0x00, 0xE0]', () => {
      const image = new Uint8Array(RAM_SIZE);
      expect(() => relocate(image, [], -1)).toThrow(RangeError);
      expect(() => relocate(image, [], 0xE1)).toThrow(RangeError);
    });
  });
});
