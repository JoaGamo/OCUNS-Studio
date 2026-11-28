import { describe, expect, it } from 'vitest';
import { alu, evalBranch, isGreaterThanZero, isZero } from './alu';
import { OPCODES } from './isa';

describe('ALU 8-bit arithmetic, bitwise, shift, and branch evaluation', () => {
  it('wraps add, sub, inc, and dec in 8 bits', () => {
    expect(alu(OPCODES.add, 0xFF, 0x01), '0xFF + 0x01 wraps to 0x00').toBe(0x00);
    expect(alu(OPCODES.add, 0xFE, 0x05), '0xFE + 0x05 wraps to 0x03').toBe(0x03);
    expect(alu(OPCODES.add, 0x7F, 0x01), '0x7F + 0x01 yields 0x80').toBe(0x80);

    expect(alu(OPCODES.sub, 0x00, 0x01), '0x00 - 0x01 wraps to 0xFF').toBe(0xFF);
    expect(alu(OPCODES.sub, 0x02, 0x05), '0x02 - 0x05 wraps to 0xFD').toBe(0xFD);
    expect(alu(OPCODES.sub, 0x80, 0x01), '0x80 - 0x01 yields 0x7F').toBe(0x7F);

    expect(alu(OPCODES.inc, 0xFF), 'inc(0xFF) wraps to 0x00').toBe(0x00);
    expect(alu(OPCODES.dec, 0x00), 'dec(0x00) wraps to 0xFF').toBe(0xFF);
  });

  it('masks and computes bitwise and/xor in 8 bits', () => {
    expect(alu(OPCODES.and, 0xF0, 0xAA), '0xF0 & 0xAA === 0xA0').toBe(0xA0);
    expect(alu(OPCODES.and, 0x1FF, 0x30F), 'and wraps inputs to 8 bits').toBe(0x0F);

    expect(alu(OPCODES.xor, 0xAA, 0xFF), '0xAA ^ 0xFF === 0x55').toBe(0x55);
    expect(alu(OPCODES.xor, 0x5A, 0x5A), 'x ^ x === 0x00').toBe(0x00);
    expect(alu(OPCODES.xor, 0x1F0, 0x20F), 'xor wraps inputs to 8 bits').toBe(0xFF);
  });

  it('computes logical left shift (lsh) with shift >= 8 returning 0', () => {
    expect(alu(OPCODES.lsh, 0x01, 0), 'lsh by 0 keeps value').toBe(0x01);
    expect(alu(OPCODES.lsh, 0x01, 7), '0x01 << 7 === 0x80').toBe(0x80);
    expect(alu(OPCODES.lsh, 0x81, 1), '0x81 << 1 drops MSB and wraps to 0x02').toBe(0x02);
    expect(alu(OPCODES.lsh, 0xFF, 8), 'lsh by 8 must return 0').toBe(0x00);
    expect(alu(OPCODES.lsh, 0xFF, 9), 'lsh by 9 must return 0').toBe(0x00);
    expect(alu(OPCODES.lsh, 0xAA, 255), 'lsh by 255 must return 0').toBe(0x00);
  });

  it('computes signed two’s complement arithmetic right shift (rsh) with sign propagation', () => {
    expect(alu(OPCODES.rsh, 0x80, 1), 'rsh(0x80, 1) must propagate sign bit to 0xC0').toBe(0xC0);
    expect(alu(OPCODES.rsh, 0x80, 2), 'rsh(0x80, 2) must equal 0xE0').toBe(0xE0);
    expect(alu(OPCODES.rsh, 0x80, 7), 'rsh(0x80, 7) must equal 0xFF').toBe(0xFF);
    expect(alu(OPCODES.rsh, 0x80, 8), 'rsh(0x80, 8) must propagate negative sign to 0xFF').toBe(0xFF);
    expect(alu(OPCODES.rsh, 0x80, 15), 'rsh(0x80, 15) must propagate negative sign to 0xFF').toBe(0xFF);
    expect(alu(OPCODES.rsh, 0xFE, 255), 'rsh(0xFE, 255) must propagate negative sign to 0xFF').toBe(0xFF);

    expect(alu(OPCODES.rsh, 0x7F, 1), 'rsh(0x7F, 1) must equal 0x3F').toBe(0x3F);
    expect(alu(OPCODES.rsh, 0x7F, 7), 'rsh(0x7F, 7) must equal 0x00').toBe(0x00);
    expect(alu(OPCODES.rsh, 0x7F, 8), 'rsh(0x7F, 8) must propagate positive sign to 0x00').toBe(0x00);
    expect(alu(OPCODES.rsh, 0x7F, 200), 'rsh(0x7F, 200) must propagate positive sign to 0x00').toBe(0x00);
    expect(alu(OPCODES.rsh, 0x00, 8), 'rsh(0x00, 8) must equal 0x00').toBe(0x00);
  });

  it('evaluates signed branch predicates for jz and jg', () => {
    expect(isZero(0x00), '0x00 is zero').toBe(true);
    expect(isZero(0x01), '0x01 is not zero').toBe(false);
    expect(isZero(0xFF), '0xFF is not zero').toBe(false);

    expect(isGreaterThanZero(0x7F), '0x7F (+127) is > 0').toBe(true);
    expect(isGreaterThanZero(0x01), '0x01 (+1) is > 0').toBe(true);
    expect(isGreaterThanZero(0x00), '0x00 (0) is not > 0').toBe(false);
    expect(isGreaterThanZero(0xFF), '0xFF (-1) is not > 0').toBe(false);
    expect(isGreaterThanZero(0x80), '0x80 (-128) is not > 0').toBe(false);

    expect(evalBranch(OPCODES.jz, 0x00), 'jz taken on 0x00').toBe(true);
    expect(evalBranch(OPCODES.jz, 0x80), 'jz not taken on 0x80').toBe(false);
    expect(evalBranch(OPCODES.jg, 0x7F), 'jg taken on 0x7F (+127)').toBe(true);
    expect(evalBranch(OPCODES.jg, 0xFF), 'jg not taken on 0xFF (-1)').toBe(false);
    expect(evalBranch(OPCODES.jg, 0x80), 'jg not taken on 0x80 (-128)').toBe(false);
    expect(evalBranch(OPCODES.jg, 0x00), 'jg not taken on 0x00 (0)').toBe(false);
  });

  it('throws RangeError on unsupported ALU or branch opcodes', () => {
    expect(() => alu(OPCODES.hlt, 0, 0), 'hlt is not an ALU op').toThrow(RangeError);
    expect(() => evalBranch(OPCODES.add, 0), 'add is not a branch op').toThrow(RangeError);
  });
});
