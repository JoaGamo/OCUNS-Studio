import type {
  DecodedInstruction,
  InstructionFormat,
  Mnemonic,
  Opcode,
} from './types';

export const RAM_SIZE = 256;
export const REG_COUNT = 16;
export const ZERO_REG = 0xF;
export const DEFAULT_IO_PORT = 0xFF;
export const HLT_ENCODING = 0xF000;

export const OPCODES = {
  add: 0x0,
  sub: 0x1,
  and: 0x2,
  xor: 0x3,
  lsh: 0x4,
  rsh: 0x5,
  load: 0x6,
  store: 0x7,
  lda: 0x8,
  jz: 0x9,
  jg: 0xA,
  call: 0xB,
  jmp: 0xC,
  inc: 0xD,
  dec: 0xE,
  hlt: 0xF,
} as const satisfies Record<Mnemonic, Opcode>;

export const MNEMONICS: Readonly<Record<Mnemonic, Opcode>> = OPCODES;

export const OPCODE_TO_MNEMONIC: Readonly<Record<Opcode, Mnemonic>> = {
  0x0: 'add',
  0x1: 'sub',
  0x2: 'and',
  0x3: 'xor',
  0x4: 'lsh',
  0x5: 'rsh',
  0x6: 'load',
  0x7: 'store',
  0x8: 'lda',
  0x9: 'jz',
  0xA: 'jg',
  0xB: 'call',
  0xC: 'jmp',
  0xD: 'inc',
  0xE: 'dec',
  0xF: 'hlt',
};

export function wrap8(n: number): number {
  return n & 0xFF;
}

export function toInt8(v: number): number {
  return (v & 0x80) ? (v & 0xFF) - 256 : (v & 0xFF);
}

export function signExt4(n: number): number {
  return (n & 0x8) ? (n & 0xF) - 16 : (n & 0xF);
}

export function formatHex8(n: number, prefix = false): string {
  const hex = (n & 0xFF).toString(16).toUpperCase().padStart(2, '0');
  return prefix ? `0x${hex}` : hex;
}

export function formatHex16(n: number, prefix = false): string {
  const hex = (n & 0xFFFF).toString(16).toUpperCase().padStart(4, '0');
  return prefix ? `0x${hex}` : hex;
}

export function getInstructionFormat(opcode: Opcode): InstructionFormat {
  if (opcode < 0x8) return 'I';
  if (opcode < 0xC) return 'II';
  return 'III';
}

export function decodeInstruction(ir: number): DecodedInstruction {
  const word = ir & 0xFFFF;
  const opcode = ((word >>> 12) & 0xF) as Opcode;
  return {
    opcode,
    d: (word >>> 8) & 0xF,
    s: (word >>> 4) & 0xF,
    t: word & 0xF,
    addr: word & 0xFF,
    format: getInstructionFormat(opcode),
    mnemonic: OPCODE_TO_MNEMONIC[opcode],
  };
}

/**
 * Format I: opcode<<12 | d<<8 | s<<4 | t.
 * load: d = dest, s = base, t = signed 4-bit offset.
 * store (asymmetric): d = base, s = value reg, t = signed 4-bit offset.
 */
export function encodeI(opcode: Opcode, d: number, s: number, t: number): number {
  return (((opcode & 0xF) << 12) | ((d & 0xF) << 8) | ((s & 0xF) << 4) | (t & 0xF)) & 0xFFFF;
}

/** Format II: opcode<<12 | d<<8 | addr8. */
export function encodeII(opcode: Opcode, d: number, addr: number): number {
  return (((opcode & 0xF) << 12) | ((d & 0xF) << 8) | (addr & 0xFF)) & 0xFFFF;
}

/** Format III: opcode<<12 | d<<8 | 0x00. hlt always encodes to 0xF000. */
export function encodeIII(opcode: Opcode, d = 0): number {
  if (opcode === OPCODES.hlt) return HLT_ENCODING;
  return (((opcode & 0xF) << 12) | ((d & 0xF) << 8)) & 0xFFFF;
}

export function encodeInstruction(
  opcode: Opcode,
  d = 0,
  sOrAddr = 0,
  t = 0,
): number {
  const format = getInstructionFormat(opcode);
  if (format === 'I') return encodeI(opcode, d, sOrAddr, t);
  if (format === 'II') return encodeII(opcode, d, sOrAddr);
  return encodeIII(opcode, d);
}
