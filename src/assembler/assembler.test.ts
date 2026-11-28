import { describe, expect, it } from 'vitest';
import { assemble, parseLiteral } from './assembler';
import { disassemble, disassembleAt } from './disassembler';
import { relocate } from './relocator';
import { OPCODES, RAM_SIZE, encodeI, encodeII, encodeIII } from '../core/isa';

// Note: disassembler.ts is outside the bare-hex assembler change and currently formats
// lda/call with 0x prefixes and jz/jg relative offsets in decimal. Normalize to bare hex
// so the assembler round-trip check validates byte-for-byte reassembly.
function normalizeDisassembledToBareHex(text: string): string {
  const withoutHexPrefix = text.replace(/\b0x([0-9A-Fa-f]+)\b/g, '$1');
  return withoutHexPrefix.replace(
    /^(jz|jg)\s+(R[0-9A-F]),\s*(-?\d+)$/,
    (_, mnemonic: string, reg: string, decStr: string) => {
      const value = Number.parseInt(decStr, 10);
      const hex = Math.abs(value).toString(16).toUpperCase();
      return `${mnemonic} ${reg}, ${value < 0 ? `-${hex}` : hex}`;
    },
  );
}

describe('Assembler, Disassembler, and Relocator', () => {
  describe('assemble + disassemble round-trip', () => {
    it('round-trips all 16 opcodes byte-for-byte via disassembleAt and disassemble', () => {
      const source = `
.org 00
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
    lda R0, 5A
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
        disassembledLines.push(normalizeDisassembledToBareHex(row.text));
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
      expect(resLoad.diagnostics[0].message.toLowerCase()).toContain('desplazamiento');

      const resStore = assemble('store R0, 9(R1)\nhlt');
      expect(resStore.ok).toBe(false);
      expect(resStore.diagnostics[0].message.toLowerCase()).toContain('desplazamiento');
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
.org 00
    jz R0, FAR
.org A0
FAR:
    hlt
`);
      expect(resForward.ok).toBe(false);
      expect(resForward.diagnostics.length).toBeGreaterThan(0);
      expect(resForward.diagnostics[0].message.toLowerCase()).toContain('salto relativo');

      const resBackward = assemble(`
.org 00
START:
    inc R0
.org 90
    jg R0, START
    hlt
`);
      expect(resBackward.ok).toBe(false);
      expect(resBackward.diagnostics.length).toBeGreaterThan(0);
      expect(resBackward.diagnostics[0].message.toLowerCase()).toContain('salto relativo');
    });
  });

  describe('bare hex literal parsing', () => {
    it('parses bare hexadecimal literals with optional leading minus', () => {
      expect(parseLiteral('FF')).toBe(255);
      expect(parseLiteral('ff')).toBe(255);
      expect(parseLiteral('0A')).toBe(10);
      expect(parseLiteral('0B')).toBe(11);
      expect(parseLiteral('-0B')).toBe(-11);
      expect(parseLiteral('0B2A')).toBe(2858); // 0x0B2A
      expect(parseLiteral('0BFF')).toBe(0x0BFF);
      expect(parseLiteral('10')).toBe(16);
      expect(parseLiteral('-2')).toBe(-2);
      expect(parseLiteral('-10')).toBe(-16);
      expect(parseLiteral('19')).toBe(25);
      expect(parseLiteral('0')).toBe(0);
      expect(parseLiteral('-0')).toBe(0);
    });

    it('rejects 0x/0X, 0b/0B binary prefixes, + signs, and non-hex characters in parseLiteral', () => {
      expect(parseLiteral('0xFF')).toBeNull();
      expect(parseLiteral('0XFF')).toBeNull();
      expect(parseLiteral('-0x10')).toBeNull();
      expect(parseLiteral('0b1010')).toBeNull();
      expect(parseLiteral('0B10')).toBeNull();
      expect(parseLiteral('0B1010')).toBeNull();
      expect(parseLiteral('-0b10')).toBeNull();
      expect(parseLiteral('+5')).toBeNull();
      expect(parseLiteral('12G')).toBeNull();
      expect(parseLiteral('')).toBeNull();
    });

    it('assembles 0B, -0B, and 0B2A as valid bare hex literals', () => {
      const res = assemble(`
.org 00
    lda R0, 0B
    hlt
    .byte -0B
    .word 0B2A
`);
      expect(res.ok, `diagnostics: ${JSON.stringify(res.diagnostics)}`).toBe(true);
      expect(res.diagnostics).toEqual([]);
      expect(res.image[0x00]).toBe(0x0B); // lda R0, 0B (11)
      expect(res.image[0x04]).toBe(0xF5); // -11 as int8 (0xF5)
      expect(res.image[0x05]).toBe(0x2A); // 0x0B2A low byte
      expect(res.image[0x06]).toBe(0x0B); // 0x0B2A high byte
    });

    it('assembles bare hex literals in lda, .org, and .byte with expected bytes', () => {
      const res = assemble(`
.org 10
    lda R0, FF
    lda R1, 0A
    lda R2, 10
    lda R3, -2
    lda R4, -10
    hlt
    .byte FF, 0A, 10, -2, -10
`);
      expect(res.ok, `diagnostics: ${JSON.stringify(res.diagnostics)}`).toBe(true);
      expect(res.diagnostics).toEqual([]);
      expect(res.relocations).toEqual([]);

      // .org 10 places instructions starting at address 0x10 (16)
      expect(res.image[0x10]).toBe(0xFF); // lda R0, FF
      expect(res.image[0x11]).toBe(0x80);
      expect(res.image[0x12]).toBe(0x0A); // lda R1, 0A
      expect(res.image[0x14]).toBe(0x10); // lda R2, 10
      expect(res.image[0x16]).toBe(0xFE); // lda R3, -2
      expect(res.image[0x18]).toBe(0xF0); // lda R4, -10
      expect(Array.from(res.image.slice(0x1C, 0x21))).toEqual([0xFF, 0x0A, 0x10, 0xFE, 0xF0]);
    });

    it('rejects 0xFF and 0b1010 with clear error messages and 1-based line/column', () => {
      const hexRes = assemble('lda R0, 0xFF\nhlt');
      expect(hexRes.ok).toBe(false);
      expect(hexRes.diagnostics).toHaveLength(1);
      expect(hexRes.diagnostics[0].severity).toBe('error');
      expect(hexRes.diagnostics[0].line).toBe(1);
      expect(hexRes.diagnostics[0].column).toBe(9);
      expect(hexRes.diagnostics[0].message).toContain('0xFF');
      expect(hexRes.diagnostics[0].message.toLowerCase()).toContain('hexadecimal simple');
      expect(hexRes.diagnostics[0].message).toContain('0x');

      const binRes = assemble('lda R0, 0b1010\nhlt');
      expect(binRes.ok).toBe(false);
      expect(binRes.diagnostics).toHaveLength(1);
      expect(binRes.diagnostics[0].severity).toBe('error');
      expect(binRes.diagnostics[0].line).toBe(1);
      expect(binRes.diagnostics[0].column).toBe(9);
      expect(binRes.diagnostics[0].message).toContain('0b1010');
      expect(binRes.diagnostics[0].message.toLowerCase()).toContain('hexadecimal simple');
      expect(binRes.diagnostics[0].message).toContain('0b');

      const byteRes = assemble('.byte 0xFF, 0b1010');
      expect(byteRes.ok).toBe(false);
      expect(byteRes.diagnostics).toHaveLength(2);
      expect(byteRes.diagnostics[0].message).toContain('0xFF');
      expect(byteRes.diagnostics[1].message).toContain('0b1010');

      const orgRes = assemble('.org 0x00\nhlt');
      expect(orgRes.ok).toBe(false);
      expect(orgRes.diagnostics).toHaveLength(1);
      expect(orgRes.diagnostics[0].message).toContain('0x00');
    });

    it('resolves a defined label whose name is also valid hex, while treating undefined hex tokens as literals', () => {
      const res = assemble(`
.org 00
    call R1, FA
    lda RE, FF
    hlt
FA:
    jmp R1
`);
      expect(res.ok, `diagnostics: ${JSON.stringify(res.diagnostics)}`).toBe(true);
      expect(res.relocations).toEqual([
        { address: 0x00, line: 3, label: 'FA', kind: 'call' },
      ]);
      expect(res.image[0x00]).toBe(0x06); // FA label address
      expect(res.image[0x02]).toBe(0xFF); // FF literal
    });
  });

  describe('relocate', () => {
    it('shifts image to base, rewrites only absolute refs, and reports only ref diffs', () => {
      const src = `
.org 00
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
    .byte 11, 22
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
