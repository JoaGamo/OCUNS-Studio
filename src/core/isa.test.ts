import { describe, expect, it } from 'vitest';
import {
  DEFAULT_IO_PORT,
  HLT_ENCODING,
  OPCODES,
  OPCODE_TO_MNEMONIC,
  RAM_SIZE,
  REG_COUNT,
  ZERO_REG,
  decodeInstruction,
  encodeI,
  encodeII,
  encodeIII,
  encodeInstruction,
  formatHex8,
  formatHex16,
  getInstructionFormat,
  signExt4,
  toInt8,
  wrap8,
} from './isa';
import type { Opcode } from './types';

describe('ISA helpers and encodings', () => {
  it('defines architectural constants matching OCUNS specification', () => {
    expect(RAM_SIZE, 'RAM must be 256 bytes').toBe(256);
    expect(REG_COUNT, 'CPU must have 16 registers').toBe(16);
    expect(ZERO_REG, 'Zero register must be R15 (0xF)').toBe(0xF);
    expect(DEFAULT_IO_PORT, 'Default I/O port must be 0xFF').toBe(0xFF);
    expect(HLT_ENCODING, 'HLT encoding must be 0xF000').toBe(0xF000);
  });

  it('wraps values into unsigned 8-bit range with wrap8', () => {
    expect(wrap8(0), 'wrap8(0)').toBe(0x00);
    expect(wrap8(255), 'wrap8(255)').toBe(0xFF);
    expect(wrap8(256), 'wrap8(256) wraps to 0').toBe(0x00);
    expect(wrap8(-1), 'wrap8(-1) wraps to 0xFF').toBe(0xFF);
    expect(wrap8(-128), 'wrap8(-128) wraps to 0x80').toBe(0x80);
    expect(wrap8(0x1AB), 'wrap8(0x1AB) masks high bits').toBe(0xAB);
  });

  it('interprets two’s complement 8-bit signed integers with toInt8', () => {
    expect(toInt8(0x00), '0x00 is 0').toBe(0);
    expect(toInt8(0x01), '0x01 is +1').toBe(1);
    expect(toInt8(0x7F), '0x7F is +127').toBe(127);
    expect(toInt8(0x80), '0x80 is -128').toBe(-128);
    expect(toInt8(0xFF), '0xFF is -1').toBe(-1);
    expect(toInt8(0xC0), '0xC0 is -64').toBe(-64);
  });

  it('sign-extends 4-bit signed offsets with signExt4', () => {
    expect(signExt4(-1), 'signExt4(-1) must equal -1').toBe(-1);
    expect(signExt4(0xF), 'signExt4(0xF) must equal -1').toBe(-1);
    expect(signExt4(0xE), 'signExt4(0xE) must equal -2').toBe(-2);
    expect(signExt4(-2), 'signExt4(-2) must equal -2').toBe(-2);
    expect(signExt4(0x8), 'signExt4(0x8) must equal -8').toBe(-8);
    expect(signExt4(-8), 'signExt4(-8) must equal -8').toBe(-8);
    expect(signExt4(0x7), 'signExt4(0x7) must equal +7').toBe(7);
    expect(signExt4(0x0), 'signExt4(0x0) must equal 0').toBe(0);
  });

  it('formats 8-bit and 16-bit uppercase hex strings', () => {
    expect(formatHex8(0x0A), '8-bit hex without prefix').toBe('0A');
    expect(formatHex8(0x0A, true), '8-bit hex with prefix').toBe('0x0A');
    expect(formatHex16(0x00F5), '16-bit hex without prefix').toBe('00F5');
    expect(formatHex16(0xF000, true), '16-bit hex with prefix').toBe('0xF000');
  });

  it('classifies opcodes into Formats I, II, and III', () => {
    const formatIOpcodes: Opcode[] = [0x0, 0x1, 0x2, 0x3, 0x4, 0x5, 0x6, 0x7];
    const formatIIOpcodes: Opcode[] = [0x8, 0x9, 0xA, 0xB];
    const formatIIIOpcodes: Opcode[] = [0xC, 0xD, 0xE, 0xF];

    for (const op of formatIOpcodes) {
      expect(getInstructionFormat(op), `opcode 0x${op.toString(16)} should be Format I`).toBe('I');
    }
    for (const op of formatIIOpcodes) {
      expect(getInstructionFormat(op), `opcode 0x${op.toString(16)} should be Format II`).toBe('II');
    }
    for (const op of formatIIIOpcodes) {
      expect(getInstructionFormat(op), `opcode 0x${op.toString(16)} should be Format III`).toBe('III');
    }
  });

  it('encodes and decodes Format I, II, and III instructions including hlt 0xF000', () => {
    // Format I: store R1, -2(R2) -> d=base(R2), s=value(R1), t=-2(0xE)
    const storeWord = encodeI(OPCODES.store, 2, 1, -2);
    expect(storeWord, 'store R1,-2(R2) encoding').toBe(0x721E);
    const decodedStore = decodeInstruction(storeWord);
    expect(decodedStore, 'decoded store fields').toEqual({
      opcode: OPCODES.store,
      d: 2,
      s: 1,
      t: 0xE,
      addr: 0x1E,
      format: 'I',
      mnemonic: 'store',
    });

    // Format II: lda R4, 0xAB
    const ldaWord = encodeII(OPCODES.lda, 4, 0xAB);
    expect(ldaWord, 'lda R4, 0xAB encoding').toBe(0x84AB);
    const decodedLda = decodeInstruction(ldaWord);
    expect(decodedLda, 'decoded lda fields').toEqual({
      opcode: OPCODES.lda,
      d: 4,
      s: 0xA,
      t: 0xB,
      addr: 0xAB,
      format: 'II',
      mnemonic: 'lda',
    });

    // Format III: inc R3 and hlt
    const incWord = encodeIII(OPCODES.inc, 3);
    expect(incWord, 'inc R3 encoding').toBe(0xD300);
    expect(decodeInstruction(incWord).mnemonic, 'decoded inc mnemonic').toBe(OPCODE_TO_MNEMONIC[0xD]);

    expect(encodeIII(OPCODES.hlt), 'hlt default encoding must be 0xF000').toBe(0xF000);
    expect(encodeIII(OPCODES.hlt, 0xA), 'hlt ignores d and always encodes to 0xF000').toBe(0xF000);
    expect(encodeInstruction(OPCODES.hlt, 0x5), 'encodeInstruction(hlt) must be 0xF000').toBe(0xF000);
    expect(decodeInstruction(0xF000), 'decoded hlt fields').toEqual({
      opcode: OPCODES.hlt,
      d: 0,
      s: 0,
      t: 0,
      addr: 0,
      format: 'III',
      mnemonic: 'hlt',
    });
  });
});
