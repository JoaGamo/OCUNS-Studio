import { OPCODES, toInt8, wrap8 } from './isa';

/**
 * 8-bit OCUNS ALU.
 * add/sub wrap mod 256; lsh returns 0 for shift >= 8;
 * rsh performs signed 8-bit arithmetic right shift with shift clamped to 7;
 * inc/dec operate on `a` and ignore `b`.
 */
export function alu(op: number, a: number, b = 0): number {
  const ua = wrap8(a);
  const ub = wrap8(b);

  switch (op) {
    case OPCODES.add:
      return wrap8(ua + ub);
    case OPCODES.sub:
      return wrap8(ua - ub);
    case OPCODES.and:
      return ua & ub;
    case OPCODES.xor:
      return ua ^ ub;
    case OPCODES.lsh:
      if (b >= 8 || ub >= 8) return 0;
      return wrap8(ua << ub);
    case OPCODES.rsh: {
      const sh = Math.min(b >= 8 ? b : ub, 7);
      return wrap8(toInt8(ua) >> sh);
    }
    case OPCODES.inc:
      return wrap8(ua + 1);
    case OPCODES.dec:
      return wrap8(ua - 1);
    default:
      throw new RangeError(`Unsupported ALU opcode: 0x${op.toString(16)}`);
  }
}

export function isZero(regVal: number): boolean {
  return wrap8(regVal) === 0;
}

export function isGreaterThanZero(regVal: number): boolean {
  return toInt8(regVal) > 0;
}

export function evalBranch(op: number, regVal: number): boolean {
  switch (op) {
    case OPCODES.jz:
      return isZero(regVal);
    case OPCODES.jg:
      return isGreaterThanZero(regVal);
    default:
      throw new RangeError(`Unsupported branch opcode: 0x${op.toString(16)}`);
  }
}
