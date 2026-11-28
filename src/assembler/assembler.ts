import {
  OPCODES,
  RAM_SIZE,
  encodeI,
  encodeII,
  encodeIII,
  wrap8,
} from '../core/isa';
import type { Mnemonic, Opcode } from '../core/types';

export interface Diagnostic {
  line: number;
  column: number;
  message: string;
  severity: 'error' | 'warning';
}

export interface RelocationRef {
  address: number;
  line: number;
  label: string;
  kind: 'call' | 'lda';
}

export interface AssemblyResult {
  image: Uint8Array;
  lineToAddress: Map<number, number>;
  addressToLine: Map<number, number>;
  symbols: Map<string, number>;
  relocations: RelocationRef[];
  diagnostics: Diagnostic[];
  ok: boolean;
}

type TokenKind = 'word' | 'colon' | 'comma' | 'lparen' | 'rparen';

interface Token {
  kind: TokenKind;
  text: string;
  column: number; // 1-based
}

type AddrOrLabel =
  | { readonly kind: 'literal'; readonly value: number; readonly column: number }
  | { readonly kind: 'label'; readonly name: string; readonly column: number }
  | {
      readonly kind: 'labelOrLiteral';
      readonly name: string;
      readonly value: number;
      readonly column: number;
    };

type ParsedStatement =
  | {
      readonly kind: 'bytes';
      readonly line: number;
      readonly column: number;
      readonly address: number;
      readonly bytes: number[];
    }
  | {
      readonly kind: 'alu3';
      readonly line: number;
      readonly column: number;
      readonly address: number;
      readonly opcode: Opcode;
      readonly d: number;
      readonly s: number;
      readonly t: number;
    }
  | {
      readonly kind: 'mem';
      readonly line: number;
      readonly column: number;
      readonly address: number;
      readonly opcode: Opcode;
      readonly d: number;
      readonly s: number;
      readonly t: number;
    }
  | {
      readonly kind: 'fmt2';
      readonly line: number;
      readonly column: number;
      readonly address: number;
      readonly mnemonic: 'lda' | 'jz' | 'jg' | 'call';
      readonly opcode: Opcode;
      readonly d: number;
      readonly target: AddrOrLabel;
    }
  | {
      readonly kind: 'fmt3';
      readonly line: number;
      readonly column: number;
      readonly address: number;
      readonly opcode: Opcode;
      readonly d: number;
    };

const LABEL_RE = /^[A-Za-z_]\w*$/;
const REG_RE = /^R([0-9]|[A-F]|1[0-5])$/;
const PREFIXED_HEX_RE = /^-?0[xX]/;
const PREFIXED_BIN_RE = /^-?0[bB][01]+$/;
const BARE_HEX_RE = /^(-?)([0-9A-Fa-f]+)$/;

function hex8(n: number): string {
  return `0x${wrap8(n).toString(16).toUpperCase().padStart(2, '0')}`;
}

function tokenizeLine(rawLine: string): Token[] {
  const commentIdx = rawLine.indexOf(';');
  const code = commentIdx === -1 ? rawLine : rawLine.slice(0, commentIdx);
  const tokens: Token[] = [];
  let i = 0;

  while (i < code.length) {
    const ch = code[i];
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      i++;
      continue;
    }

    const column = i + 1;
    if (ch === ':') {
      tokens.push({ kind: 'colon', text: ':', column });
      i++;
    } else if (ch === ',') {
      tokens.push({ kind: 'comma', text: ',', column });
      i++;
    } else if (ch === '(') {
      tokens.push({ kind: 'lparen', text: '(', column });
      i++;
    } else if (ch === ')') {
      tokens.push({ kind: 'rparen', text: ')', column });
      i++;
    } else {
      const start = i;
      while (i < code.length) {
        const c = code[i];
        if (c === ' ' || c === '\t' || c === '\r' || c === ':' || c === ',' || c === '(' || c === ')') {
          break;
        }
        i++;
      }
      tokens.push({ kind: 'word', text: code.slice(start, i), column });
    }
  }

  return tokens;
}

function parseRegister(text: string): number | null {
  const upper = text.toUpperCase();
  const match = REG_RE.exec(upper);
  if (!match) return null;
  const suffix = match[1];
  if (suffix.length === 2) {
    return Number.parseInt(suffix, 10);
  }
  return Number.parseInt(suffix, 16);
}

export function parseLiteral(text: string): number | null {
  if (PREFIXED_HEX_RE.test(text) || PREFIXED_BIN_RE.test(text)) {
    return null;
  }

  const match = BARE_HEX_RE.exec(text);
  if (!match) return null;

  const value = Number.parseInt(match[2], 16);
  if (value === 0) return 0;
  return match[1] === '-' ? -value : value;
}

function invalidLiteralMessage(text: string): string {
  if (/^[+-]?0[xX]/.test(text)) {
    return `Literal inválido '${text}': usá hexadecimal simple (p. ej. FF) sin prefijo 0x`;
  }
  if (/^[+-]?0[bB][01]+$/.test(text)) {
    return `Literal inválido '${text}': usá hexadecimal simple (p. ej. FF) sin prefijo 0b`;
  }
  return `Literal inválido '${text}': se esperaba hexadecimal simple (p. ej. FF, 0A, -2)`;
}

function fmt2Range(mnemonic: 'lda' | 'jz' | 'jg' | 'call'): {
  min: number;
  max: number;
  rangeMessage: string;
} {
  if (mnemonic === 'lda') {
    return {
      min: -128,
      max: 255,
      rangeMessage: 'Literal inmediato fuera de rango [-128, 255]',
    };
  }
  if (mnemonic === 'jz' || mnemonic === 'jg') {
    return {
      min: -128,
      max: 127,
      rangeMessage: 'Salto relativo fuera de [-128,+127]',
    };
  }
  return {
    min: 0,
    max: 255,
    rangeMessage: 'Literal de dirección fuera de rango [0, 255]',
  };
}

interface OperandSlice {
  tokens: Token[];
  column: number;
}

function splitOperands(
  tokens: Token[],
  startIndex: number,
  line: number,
  diagnostics: Diagnostic[],
): OperandSlice[] {
  if (startIndex >= tokens.length) return [];

  const slices: OperandSlice[] = [];
  let current: Token[] = [];
  let sliceStartCol = tokens[startIndex].column;

  for (let i = startIndex; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.kind === 'comma') {
      if (current.length === 0) {
        diagnostics.push({
          line,
          column: tok.column,
          message: 'Falta operando antes de la coma',
          severity: 'error',
        });
      }
      slices.push({ tokens: current, column: sliceStartCol });
      current = [];
      sliceStartCol = i + 1 < tokens.length ? tokens[i + 1].column : tok.column + 1;
    } else {
      if (current.length === 0) {
        sliceStartCol = tok.column;
      }
      current.push(tok);
    }
  }

  if (current.length === 0) {
    const lastTok = tokens[tokens.length - 1];
    diagnostics.push({
      line,
      column: lastTok.column,
      message: 'Falta operando después de la coma',
      severity: 'error',
    });
  }
  slices.push({ tokens: current, column: sliceStartCol });

  return slices;
}

function expectRegisterOperand(
  slice: OperandSlice,
  line: number,
  diagnostics: Diagnostic[],
): number {
  if (slice.tokens.length === 0) {
    return 0;
  }
  if (slice.tokens.length !== 1 || slice.tokens[0].kind !== 'word') {
    diagnostics.push({
      line,
      column: slice.tokens[0].column,
      message: `Registro inválido '${slice.tokens.map((t) => t.text).join(' ')}'`,
      severity: 'error',
    });
    return 0;
  }
  const reg = parseRegister(slice.tokens[0].text);
  if (reg === null) {
    diagnostics.push({
      line,
      column: slice.tokens[0].column,
      message: `Registro inválido '${slice.tokens[0].text}'`,
      severity: 'error',
    });
    return 0;
  }
  return reg;
}

function expectMemOperand(
  slice: OperandSlice,
  line: number,
  diagnostics: Diagnostic[],
): { baseReg: number; offset4: number } {
  // Exact syntax: off(Rs) -> [word, lparen, word, rparen]
  const toks = slice.tokens;
  if (toks.length === 0) {
    return { baseReg: 0, offset4: 0 };
  }

  if (
    toks.length !== 4 ||
    toks[0].kind !== 'word' ||
    toks[1].kind !== 'lparen' ||
    toks[2].kind !== 'word' ||
    toks[3].kind !== 'rparen'
  ) {
    diagnostics.push({
      line,
      column: toks[0].column,
      message: `Operando de memoria inválido '${toks.map((t) => t.text).join('')}' (se esperaba off(Rs))`,
      severity: 'error',
    });
    return { baseReg: 0, offset4: 0 };
  }

  const offsetVal = parseLiteral(toks[0].text);
  let offset4 = 0;
  if (offsetVal === null) {
    diagnostics.push({
      line,
      column: toks[0].column,
      message: invalidLiteralMessage(toks[0].text),
      severity: 'error',
    });
  } else if (offsetVal < -8 || offsetVal > 7) {
    diagnostics.push({
      line,
      column: toks[0].column,
      message: `desplazamiento fuera de [-8,+7] (se obtuvo ${offsetVal})`,
      severity: 'error',
    });
    offset4 = offsetVal & 0xF;
  } else {
    offset4 = offsetVal & 0xF;
  }

  const baseReg = parseRegister(toks[2].text);
  if (baseReg === null) {
    diagnostics.push({
      line,
      column: toks[2].column,
      message: `Registro inválido '${toks[2].text}'`,
      severity: 'error',
    });
    return { baseReg: 0, offset4 };
  }

  return { baseReg, offset4 };
}

function expectLiteralOperand(
  slice: OperandSlice,
  line: number,
  min: number,
  max: number,
  rangeMessage: string,
  diagnostics: Diagnostic[],
): number | null {
  const toks = slice.tokens;
  if (toks.length === 0) return null;
  if (toks.length !== 1 || toks[0].kind !== 'word') {
    diagnostics.push({
      line,
      column: toks[0].column,
      message: `Literal inválido '${toks.map((t) => t.text).join(' ')}'`,
      severity: 'error',
    });
    return null;
  }
  const val = parseLiteral(toks[0].text);
  if (val === null) {
    diagnostics.push({
      line,
      column: toks[0].column,
      message: invalidLiteralMessage(toks[0].text),
      severity: 'error',
    });
    return null;
  }
  if (val < min || val > max) {
    diagnostics.push({
      line,
      column: toks[0].column,
      message: `${rangeMessage} (se obtuvo ${val})`,
      severity: 'error',
    });
    return null;
  }
  return val;
}

function expectAddrOrLabelOperand(
  slice: OperandSlice,
  line: number,
  min: number,
  max: number,
  rangeMessage: string,
  diagnostics: Diagnostic[],
): AddrOrLabel {
  const toks = slice.tokens;
  if (toks.length === 0) {
    return { kind: 'literal', value: 0, column: slice.column };
  }
  if (toks.length !== 1 || toks[0].kind !== 'word') {
    diagnostics.push({
      line,
      column: toks[0].column,
      message: `Operando inválido '${toks.map((t) => t.text).join(' ')}'`,
      severity: 'error',
    });
    return { kind: 'literal', value: 0, column: toks[0].column };
  }

  const tok = toks[0];
  const val = parseLiteral(tok.text);
  const isLabel = LABEL_RE.test(tok.text);

  if (val !== null && isLabel) {
    return {
      kind: 'labelOrLiteral',
      name: tok.text.toUpperCase(),
      value: val,
      column: tok.column,
    };
  }

  if (val !== null) {
    if (val < min || val > max) {
      diagnostics.push({
        line,
        column: tok.column,
        message: `${rangeMessage} (se obtuvo ${val})`,
        severity: 'error',
      });
    }
    return { kind: 'literal', value: val, column: tok.column };
  }

  if (isLabel) {
    return { kind: 'label', name: tok.text.toUpperCase(), column: tok.column };
  }

  diagnostics.push({
    line,
    column: tok.column,
    message: invalidLiteralMessage(tok.text),
    severity: 'error',
  });
  return { kind: 'literal', value: 0, column: tok.column };
}

function isMnemonic(name: string): name is Mnemonic {
  return Object.hasOwn(OPCODES, name);
}

export function assemble(source: string): AssemblyResult {
  const diagnostics: Diagnostic[] = [];
  const symbols = new Map<string, number>();
  const statements: ParsedStatement[] = [];

  const lines = source.split(/\r?\n/);
  let pc = 0;

  // Pass 1: Lex, parse structure, collect labels & .org positions
  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1;
    const tokens = tokenizeLine(lines[i]);
    if (tokens.length === 0) continue;

    let idx = 0;

    // Parse zero or more leading labels: `name:`
    while (idx + 1 < tokens.length && tokens[idx + 1].kind === 'colon') {
      const labelTok = tokens[idx];
      if (labelTok.kind !== 'word' || !LABEL_RE.test(labelTok.text)) {
        diagnostics.push({
          line: lineNum,
          column: labelTok.column,
          message: `Nombre de etiqueta inválido '${labelTok.text}'`,
          severity: 'error',
        });
      } else {
        const normalized = labelTok.text.toUpperCase();
        if (symbols.has(normalized)) {
          diagnostics.push({
            line: lineNum,
            column: labelTok.column,
            message: `Etiqueta duplicada '${normalized}'`,
            severity: 'error',
          });
        } else {
          symbols.set(normalized, wrap8(pc));
        }
      }
      idx += 2;
    }

    // Label-only line
    if (idx >= tokens.length) continue;

    const head = tokens[idx];
    if (head.kind !== 'word') {
      diagnostics.push({
        line: lineNum,
        column: head.column,
        message: `Token inesperado '${head.text}'`,
        severity: 'error',
      });
      continue;
    }

    const headLower = head.text.toLowerCase();

    // Directives
    if (headLower.startsWith('.')) {
      const operands = splitOperands(tokens, idx + 1, lineNum, diagnostics);

      if (headLower === '.org') {
        if (operands.length === 0) {
          diagnostics.push({
            line: lineNum,
            column: head.column,
            message: "Falta operando para '.org'",
            severity: 'error',
          });
          continue;
        }
        if (operands.length > 1) {
          diagnostics.push({
            line: lineNum,
            column: operands[1].column,
            message: "Operandos extra para '.org' (se esperaba 1)",
            severity: 'error',
          });
        }
        const orgAddr = expectLiteralOperand(
          operands[0],
          lineNum,
          0,
          RAM_SIZE - 1,
          'Desbordamiento de dirección más allá de 0xFF (se esperaba [0x00, 0xFF])',
          diagnostics,
        );
        if (orgAddr !== null) {
          pc = orgAddr;
        }
        continue;
      }

      if (headLower === '.byte') {
        if (operands.length === 0) {
          diagnostics.push({
            line: lineNum,
            column: head.column,
            message: "Faltan operandos para '.byte'",
            severity: 'error',
          });
          continue;
        }
        const bytes: number[] = [];
        for (const op of operands) {
          const val = expectLiteralOperand(
            op,
            lineNum,
            -128,
            255,
            'Literal de byte fuera de rango [-128, 255]',
            diagnostics,
          );
          bytes.push(val === null ? 0 : wrap8(val));
        }
        statements.push({
          kind: 'bytes',
          line: lineNum,
          column: head.column,
          address: pc,
          bytes,
        });
        pc += bytes.length;
        continue;
      }

      if (headLower === '.word') {
        if (operands.length === 0) {
          diagnostics.push({
            line: lineNum,
            column: head.column,
            message: "Faltan operandos para '.word'",
            severity: 'error',
          });
          continue;
        }
        const bytes: number[] = [];
        for (const op of operands) {
          const val = expectLiteralOperand(
            op,
            lineNum,
            -32768,
            65535,
            'Literal de palabra fuera de rango [-32768, 65535]',
            diagnostics,
          );
          const w = val === null ? 0 : val & 0xFFFF;
          // Little-endian 2 bytes
          bytes.push(w & 0xFF, (w >>> 8) & 0xFF);
        }
        statements.push({
          kind: 'bytes',
          line: lineNum,
          column: head.column,
          address: pc,
          bytes,
        });
        pc += bytes.length;
        continue;
      }

      diagnostics.push({
        line: lineNum,
        column: head.column,
        message: `Directiva inválida '${head.text}'`,
        severity: 'error',
      });
      continue;
    }

    // Instructions
    if (!isMnemonic(headLower)) {
      diagnostics.push({
        line: lineNum,
        column: head.column,
        message: `Mnemónico inválido '${head.text}'`,
        severity: 'error',
      });
      continue;
    }

    const mnemonic: Mnemonic = headLower;
    const opcode: Opcode = OPCODES[mnemonic];
    const operands = splitOperands(tokens, idx + 1, lineNum, diagnostics);

    switch (mnemonic) {
      case 'add':
      case 'sub':
      case 'and':
      case 'xor':
      case 'lsh':
      case 'rsh': {
        if (operands.length < 3) {
          diagnostics.push({
            line: lineNum,
            column: head.column,
            message: `Faltan operandos para '${mnemonic}' (se esperaban 3, se obtuvieron ${operands.length})`,
            severity: 'error',
          });
        } else if (operands.length > 3) {
          diagnostics.push({
            line: lineNum,
            column: operands[3].column,
            message: `Operandos extra para '${mnemonic}' (se esperaban 3, se obtuvieron ${operands.length})`,
            severity: 'error',
          });
        }
        const d = operands.length >= 1 ? expectRegisterOperand(operands[0], lineNum, diagnostics) : 0;
        const s = operands.length >= 2 ? expectRegisterOperand(operands[1], lineNum, diagnostics) : 0;
        const t = operands.length >= 3 ? expectRegisterOperand(operands[2], lineNum, diagnostics) : 0;
        statements.push({
          kind: 'alu3',
          line: lineNum,
          column: head.column,
          address: pc,
          opcode,
          d,
          s,
          t,
        });
        pc += 2;
        break;
      }

      case 'load':
      case 'store': {
        if (operands.length < 2) {
          diagnostics.push({
            line: lineNum,
            column: head.column,
            message: `Faltan operandos para '${mnemonic}' (se esperaban 2, se obtuvieron ${operands.length})`,
            severity: 'error',
          });
        } else if (operands.length > 2) {
          diagnostics.push({
            line: lineNum,
            column: operands[2].column,
            message: `Operandos extra para '${mnemonic}' (se esperaban 2, se obtuvieron ${operands.length})`,
            severity: 'error',
          });
        }
        const reg = operands.length >= 1 ? expectRegisterOperand(operands[0], lineNum, diagnostics) : 0;
        const mem = operands.length >= 2
          ? expectMemOperand(operands[1], lineNum, diagnostics)
          : { baseReg: 0, offset4: 0 };

        // load Rd, off(Rs):  d = Rd, s = Rs, t = off & 0xF
        // store Rs, off(Rd): d = Rd (base), s = Rs (value), t = off & 0xF (ASYMMETRIC)
        const d = mnemonic === 'load' ? reg : mem.baseReg;
        const s = mnemonic === 'load' ? mem.baseReg : reg;
        statements.push({
          kind: 'mem',
          line: lineNum,
          column: head.column,
          address: pc,
          opcode,
          d,
          s,
          t: mem.offset4,
        });
        pc += 2;
        break;
      }

      case 'lda':
      case 'jz':
      case 'jg':
      case 'call': {
        if (operands.length < 2) {
          diagnostics.push({
            line: lineNum,
            column: head.column,
            message: `Faltan operandos para '${mnemonic}' (se esperaban 2, se obtuvieron ${operands.length})`,
            severity: 'error',
          });
        } else if (operands.length > 2) {
          diagnostics.push({
            line: lineNum,
            column: operands[2].column,
            message: `Operandos extra para '${mnemonic}' (se esperaban 2, se obtuvieron ${operands.length})`,
            severity: 'error',
          });
        }
        const d = operands.length >= 1 ? expectRegisterOperand(operands[0], lineNum, diagnostics) : 0;

        const { min, max, rangeMessage } = fmt2Range(mnemonic);

        const target: AddrOrLabel = operands.length >= 2
          ? expectAddrOrLabelOperand(operands[1], lineNum, min, max, rangeMessage, diagnostics)
          : { kind: 'literal', value: 0, column: head.column };

        statements.push({
          kind: 'fmt2',
          line: lineNum,
          column: head.column,
          address: pc,
          mnemonic,
          opcode,
          d,
          target,
        });
        pc += 2;
        break;
      }

      case 'jmp':
      case 'inc':
      case 'dec': {
        if (operands.length < 1) {
          diagnostics.push({
            line: lineNum,
            column: head.column,
            message: `Falta operando para '${mnemonic}' (se esperaba 1)`,
            severity: 'error',
          });
        } else if (operands.length > 1) {
          diagnostics.push({
            line: lineNum,
            column: operands[1].column,
            message: `Operandos extra para '${mnemonic}' (se esperaba 1, se obtuvieron ${operands.length})`,
            severity: 'error',
          });
        }
        const d = operands.length >= 1 ? expectRegisterOperand(operands[0], lineNum, diagnostics) : 0;
        statements.push({
          kind: 'fmt3',
          line: lineNum,
          column: head.column,
          address: pc,
          opcode,
          d,
        });
        pc += 2;
        break;
      }

      case 'hlt': {
        if (operands.length > 0) {
          diagnostics.push({
            line: lineNum,
            column: operands[0].column,
            message: `Operandos extra para 'hlt' (se esperaban 0, se obtuvieron ${operands.length})`,
            severity: 'error',
          });
        }
        statements.push({
          kind: 'fmt3',
          line: lineNum,
          column: head.column,
          address: pc,
          opcode,
          d: 0,
        });
        pc += 2;
        break;
      }
    }
  }

  // Pass 2: Resolve symbols, encode instructions, write image & track maps/relocations
  const image = new Uint8Array(RAM_SIZE);
  const written = new Uint8Array(RAM_SIZE);
  const lineToAddress = new Map<number, number>();
  const addressToLine = new Map<number, number>();
  const relocations: RelocationRef[] = [];

  for (const stmt of statements) {
    let bytes: number[];

    if (stmt.kind === 'bytes') {
      bytes = stmt.bytes;
    } else {
      let word: number;
      if (stmt.kind === 'alu3' || stmt.kind === 'mem') {
        word = encodeI(stmt.opcode, stmt.d, stmt.s, stmt.t);
      } else if (stmt.kind === 'fmt3') {
        word = encodeIII(stmt.opcode, stmt.d);
      } else {
        // Format II: lda, jz, jg, call
        let addrByte = 0;
        let resolvedSymbol: { name: string; addr: number; column: number } | null = null;
        if (stmt.target.kind === 'literal') {
          addrByte = wrap8(stmt.target.value);
        } else if (stmt.target.kind === 'label') {
          const symAddr = symbols.get(stmt.target.name);
          if (symAddr === undefined) {
            diagnostics.push({
              line: stmt.line,
              column: stmt.target.column,
              message: `Etiqueta no definida '${stmt.target.name}'`,
              severity: 'error',
            });
          } else {
            resolvedSymbol = {
              name: stmt.target.name,
              addr: symAddr,
              column: stmt.target.column,
            };
          }
        } else {
          const symAddr = symbols.get(stmt.target.name);
          if (symAddr !== undefined) {
            resolvedSymbol = {
              name: stmt.target.name,
              addr: symAddr,
              column: stmt.target.column,
            };
          } else {
            const { min, max, rangeMessage } = fmt2Range(stmt.mnemonic);
            if (stmt.target.value < min || stmt.target.value > max) {
              diagnostics.push({
                line: stmt.line,
                column: stmt.target.column,
                message: `${rangeMessage} (se obtuvo ${stmt.target.value})`,
                severity: 'error',
              });
            }
            addrByte = wrap8(stmt.target.value);
          }
        }

        if (resolvedSymbol !== null) {
          if (stmt.mnemonic === 'jz' || stmt.mnemonic === 'jg') {
            const diff = resolvedSymbol.addr - (stmt.address + 2);
            if (diff < -128 || diff > 127) {
              diagnostics.push({
                line: stmt.line,
                column: resolvedSymbol.column,
                message: `Salto relativo fuera de [-128,+127] (desplazamiento ${diff} hacia '${resolvedSymbol.name}')`,
                severity: 'error',
              });
            }
            addrByte = wrap8(diff);
          } else {
            // lda or call with label -> absolute address + RelocationRef at instrAddr (low byte)
            addrByte = wrap8(resolvedSymbol.addr);
            if (stmt.address < RAM_SIZE) {
              relocations.push({
                address: wrap8(stmt.address),
                line: stmt.line,
                label: resolvedSymbol.name,
                kind: stmt.mnemonic,
              });
            }
          }
        }
        word = encodeII(stmt.opcode, stmt.d, addrByte);
      }
      // Instruction word (little-endian): low byte (s|t or addr) at instrAddr, high byte (opcode|d) at instrAddr+1
      bytes = [word & 0xFF, (word >>> 8) & 0xFF];
    }

    if (stmt.address + bytes.length > RAM_SIZE) {
      diagnostics.push({
        line: stmt.line,
        column: stmt.column,
        message: `Desbordamiento de dirección más allá de 0xFF (en ${hex8(stmt.address)}, ${bytes.length} byte${bytes.length === 1 ? '' : 's'})`,
        severity: 'error',
      });
    }

    let reportedCollision = false;
    for (let j = 0; j < bytes.length; j++) {
      const targetAddr = stmt.address + j;
      if (targetAddr >= RAM_SIZE) break;
      if (written[targetAddr] === 1 && !reportedCollision) {
        diagnostics.push({
          line: stmt.line,
          column: stmt.column,
          message: `Colisión de direcciones en ${hex8(targetAddr)}`,
          severity: 'error',
        });
        reportedCollision = true;
      }
      image[targetAddr] = bytes[j] & 0xFF;
      written[targetAddr] = 1;
    }

    if (stmt.address < RAM_SIZE && bytes.length > 0) {
      lineToAddress.set(stmt.line, stmt.address);
      addressToLine.set(stmt.address, stmt.line);
    }
  }

  diagnostics.sort((a, b) => a.line - b.line || a.column - b.column);
  const ok = !diagnostics.some((d) => d.severity === 'error');

  return {
    image,
    lineToAddress,
    addressToLine,
    symbols,
    relocations,
    diagnostics,
    ok,
  };
}
