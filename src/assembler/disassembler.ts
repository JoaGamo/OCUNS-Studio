import {
  OPCODES,
  RAM_SIZE,
  decodeInstruction,
  formatHex8,
  signExt4,
  toInt8,
  wrap8,
} from '../core/isa';
import type { InstructionFormat } from '../core/types';

export interface DisassemblyRow {
  address: number;
  bytes: number[];
  mnemonic: string;
  text: string;
  format: InstructionFormat;
}

function regName(idx: number): string {
  return `R${(idx & 0xF).toString(16).toUpperCase()}`;
}

function buildReverseSymbolMap(
  symbols?: ReadonlyMap<string, number>,
): Map<number, string> | null {
  if (!symbols || symbols.size === 0) return null;
  const reverse = new Map<number, string>();
  for (const [name, addr] of symbols) {
    const key = wrap8(addr);
    if (!reverse.has(key)) {
      reverse.set(key, name);
    }
  }
  return reverse;
}

function disassembleAtWithLookup(
  image: Uint8Array,
  address: number,
  reverseSymbols: Map<number, string> | null,
): DisassemblyRow {
  const addr = wrap8(address);
  const low = image[addr] ?? 0;
  const high = image[wrap8(addr + 1)] ?? 0;
  const word = (low | (high << 8)) & 0xFFFF;
  const dec = decodeInstruction(word);

  let text: string;
  switch (dec.opcode) {
    case OPCODES.add:
    case OPCODES.sub:
    case OPCODES.and:
    case OPCODES.xor:
    case OPCODES.lsh:
    case OPCODES.rsh:
      text = `${dec.mnemonic} ${regName(dec.d)}, ${regName(dec.s)}, ${regName(dec.t)}`;
      break;

    case OPCODES.load: {
      const off = signExt4(dec.t);
      text = `load ${regName(dec.d)}, ${off}(${regName(dec.s)})`;
      break;
    }

    case OPCODES.store: {
      // Asymmetric encoding: d = base, s = value reg, t = signed 4-bit offset
      const off = signExt4(dec.t);
      text = `store ${regName(dec.s)}, ${off}(${regName(dec.d)})`;
      break;
    }

    case OPCODES.lda: {
      text = `lda ${regName(dec.d)}, ${formatHex8(dec.addr, true)}`;
      break;
    }

    case OPCODES.call: {
      const targetLabel = reverseSymbols?.get(wrap8(dec.addr));
      const target = targetLabel ?? formatHex8(dec.addr, true);
      text = `call ${regName(dec.d)}, ${target}`;
      break;
    }

    case OPCODES.jz:
    case OPCODES.jg: {
      const rel = toInt8(dec.addr);
      const absTarget = wrap8(addr + 2 + rel);
      const targetLabel = reverseSymbols?.get(absTarget);
      if (targetLabel !== undefined) {
        text = `${dec.mnemonic} ${regName(dec.d)}, ${targetLabel}`;
      } else {
        text = `${dec.mnemonic} ${regName(dec.d)}, ${rel}`;
      }
      break;
    }

    case OPCODES.jmp:
    case OPCODES.inc:
    case OPCODES.dec:
      text = `${dec.mnemonic} ${regName(dec.d)}`;
      break;

    case OPCODES.hlt:
      text = 'hlt';
      break;
  }

  return {
    address: addr,
    bytes: [low, high],
    mnemonic: dec.mnemonic,
    text,
    format: dec.format,
  };
}

export function disassembleAt(
  image: Uint8Array,
  address: number,
  symbols?: ReadonlyMap<string, number>,
): DisassemblyRow {
  return disassembleAtWithLookup(image, address, buildReverseSymbolMap(symbols));
}

export function disassemble(
  image: Uint8Array,
  origin = 0,
  maxRows = 256,
  symbols?: ReadonlyMap<string, number>,
): DisassemblyRow[] {
  const rows: DisassemblyRow[] = [];
  if (maxRows <= 0 || image.length === 0) return rows;

  const reverseSymbols = buildReverseSymbolMap(symbols);
  const start = wrap8(origin);
  const byteLimit = Math.min(image.length, RAM_SIZE);
  const visited = new Set<number>();

  for (let addr = start; addr < byteLimit && rows.length < maxRows; addr += 2) {
    if (visited.has(addr)) break;
    visited.add(addr);

    const row = disassembleAtWithLookup(image, addr, reverseSymbols);
    rows.push(row);

    if (row.mnemonic === 'hlt') {
      break;
    }
  }

  return rows;
}
