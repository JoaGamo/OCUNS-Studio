import { useState } from 'react';
import {
  OPCODES,
  ZERO_REG,
  decodeInstruction,
  formatHex8,
  toInt8,
  wrap8,
} from '../core/isa';
import type { MicroStepTrace } from '../core/types';

export interface RegistersProps {
  regs: Uint8Array;
  trace: MicroStepTrace | null;
  onEditRegister: (regIndex: number, value: number) => void;
  rfWarning: string | null;
  onAttemptRfEdit: (attemptedRaw: string) => void;
}

function parseByteInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;

  const hexPrefixed = /^([+-]?)0[xX]([0-9a-fA-F]+)$/.exec(trimmed);
  if (hexPrefixed) {
    const val = Number.parseInt(hexPrefixed[2], 16);
    if (!Number.isFinite(val)) return null;
    return wrap8(hexPrefixed[1] === '-' ? -val : val);
  }

  const binPrefixed = /^([+-]?)0[bB]([01]+)$/.exec(trimmed);
  if (binPrefixed) {
    const val = Number.parseInt(binPrefixed[2], 2);
    if (!Number.isFinite(val)) return null;
    return wrap8(binPrefixed[1] === '-' ? -val : val);
  }

  const decMatch = /^([+-]?)([0-9]+)$/.exec(trimmed);
  if (decMatch) {
    const val = Number.parseInt(decMatch[2], 10);
    if (!Number.isFinite(val)) return null;
    return wrap8(decMatch[1] === '-' ? -val : val);
  }

  // Bare 1-2 hex digits containing A-F (e.g. "FF", "2A", "0F")
  if (/^[0-9a-fA-F]{1,2}$/.test(trimmed) && /[a-fA-F]/.test(trimmed)) {
    const val = Number.parseInt(trimmed, 16);
    if (!Number.isFinite(val)) return null;
    return wrap8(val);
  }

  return null;
}

function deriveRegisterActivity(trace: MicroStepTrace | null): {
  readRegs: Set<number>;
  writeRegs: Set<number>;
} {
  const readRegs = new Set<number>();
  const writeRegs = new Set<number>();
  if (!trace || trace.controlSignals.length === 0) {
    return { readRegs, writeRegs };
  }

  const dec = decodeInstruction(trace.ir);

  if (trace.phase === 'EXECUTE') {
    switch (dec.opcode) {
      case OPCODES.add:
      case OPCODES.sub:
      case OPCODES.and:
      case OPCODES.xor:
      case OPCODES.lsh:
      case OPCODES.rsh:
        readRegs.add(dec.s);
        readRegs.add(dec.t);
        break;
      case OPCODES.inc:
      case OPCODES.dec:
      case OPCODES.jz:
      case OPCODES.jg:
      case OPCODES.jmp:
        readRegs.add(dec.d);
        break;
      case OPCODES.load:
        readRegs.add(dec.s);
        break;
      case OPCODES.store:
        readRegs.add(dec.d);
        readRegs.add(dec.s);
        break;
      default:
        break;
    }
  } else if (trace.phase === 'WRITEBACK' && trace.controlSignals.includes('REG_WRITE')) {
    writeRegs.add(dec.d);
  }

  return { readRegs, writeRegs };
}

export default function Registers({
  regs,
  trace,
  onEditRegister,
  rfWarning,
  onAttemptRfEdit,
}: RegistersProps) {
  const [editingReg, setEditingReg] = useState<number | null>(null);
  const [draft, setDraft] = useState<string>('');
  const [parseError, setParseError] = useState<string | null>(null);

  const { readRegs, writeRegs } = deriveRegisterActivity(trace);

  const openEditor = (idx: number) => {
    const current = idx === ZERO_REG ? 0 : regs[idx] ?? 0;
    setEditingReg(idx);
    setDraft(formatHex8(current, true));
    setParseError(null);
    if (idx === ZERO_REG) {
      onAttemptRfEdit('0x00');
    }
  };

  const commitEdit = (idx: number) => {
    if (idx === ZERO_REG) {
      onAttemptRfEdit(draft);
      setEditingReg(null);
      setParseError(null);
      return;
    }
    const parsed = parseByteInput(draft);
    if (parsed === null) {
      setParseError(`Valor inválido «${draft}». Usá 0xHH, decimal o entero con signo.`);
      return;
    }
    onEditRegister(idx, parsed);
    setEditingReg(null);
    setParseError(null);
  };

  const cancelEdit = () => {
    setEditingReg(null);
    setParseError(null);
  };

  return (
    <div aria-label="Banco de registros R0 a RF" className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="etched-label">Banco de Registros (R0–RF)</span>
        <span className="text-[11px]" style={{ color: 'var(--ink-etched)' }}>
          Clic para editar
        </span>
      </div>

      {rfWarning !== null ? (
        <div
          role="alert"
          className="rounded-[2px] border px-2 py-1 text-xs mono-num"
          style={{
            borderColor: 'var(--bus-addr-dim)',
            backgroundColor: 'var(--bus-addr-tint)',
            color: 'var(--bus-addr-bright)',
          }}
        >
          {rfWarning}
        </div>
      ) : null}

      {parseError !== null ? (
        <div
          role="alert"
          className="rounded-[2px] border px-2 py-1 text-xs mono-num"
          style={{
            borderColor: '#7f2929',
            backgroundColor: '#1f1113',
            color: '#fecaca',
          }}
        >
          {parseError}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-1.5">
        {Array.from({ length: 16 }, (_, idx) => {
          const name = `R${idx.toString(16).toUpperCase()}`;
          const isZeroReg = idx === ZERO_REG;
          const val = isZeroReg ? 0 : regs[idx] ?? 0;
          const hex = formatHex8(val);
          const bin = val.toString(2).padStart(8, '0');
          const udec = val;
          const sdec = toInt8(val);

          const isRead = readRegs.has(idx);
          const isWrite = writeRegs.has(idx);
          const isEditing = editingReg === idx;

          const activityClasses = [
            isRead ? `ocuns-reg-${name}-read` : '',
            isWrite ? `ocuns-reg-${name}-write` : '',
          ]
            .filter(Boolean)
            .join(' ');

          const outlineStyle = isWrite
            ? '2px solid var(--bus-addr)'
            : isRead
              ? '2px solid var(--bus-data)'
              : '1px solid var(--line-hairline)';

          return (
            <div
              key={name}
              data-testid={`ocuns-reg-${name}`}
              role="button"
              tabIndex={0}
              aria-label={
                isZeroReg
                  ? `Registro ${name}, cableado a cero, valor 0x00`
                  : `Registro ${name}, hex ${hex}, binario ${bin}, sin signo ${udec}, con signo ${sdec}. Presioná Enter para editar`
              }
              onClick={() => {
                if (!isEditing) openEditor(idx);
              }}
              onKeyDown={(e) => {
                if (!isEditing && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  openEditor(idx);
                }
              }}
              className={`socket-readout px-2 py-1.5 cursor-pointer select-none transition-[outline-color,background-color] duration-200 motion-reduce:transition-none ${activityClasses}`}
              style={{
                border: outlineStyle,
                backgroundColor: isWrite
                  ? 'rgba(245, 166, 35, 0.14)'
                  : isRead
                    ? 'rgba(34, 211, 238, 0.12)'
                    : 'var(--bench-recess)',
              }}
            >
              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1 min-w-0">
                  <span
                    className="text-xs font-bold"
                    style={{ color: isZeroReg ? 'var(--bus-addr-bright)' : 'var(--ink-secondary)' }}
                  >
                    {name}
                  </span>

                  {isZeroReg ? (
                    <span
                      data-testid="ocuns-reg-RF-zero"
                      className="px-1 py-0.2 rounded-[2px] border text-[9px] font-bold tracking-wider"
                      style={{
                        borderColor: 'var(--bus-addr-dim)',
                        backgroundColor: 'var(--bus-addr-tint)',
                        color: 'var(--bus-addr-bright)',
                      }}
                    >
                      ZERO-WIRED
                    </span>
                  ) : null}

                  {isRead ? (
                    <span
                      data-testid={`ocuns-reg-${name}-read`}
                      className="px-1 rounded-[2px] text-[9px] font-bold motion-reduce:animate-none"
                      style={{
                        backgroundColor: 'var(--bus-data-tint)',
                        color: 'var(--bus-data-bright)',
                        border: '1px solid var(--bus-data)',
                      }}
                    >
                      RD
                    </span>
                  ) : null}

                  {isWrite ? (
                    <span
                      data-testid={`ocuns-reg-${name}-write`}
                      className="px-1 rounded-[2px] text-[9px] font-bold motion-reduce:animate-none"
                      style={{
                        backgroundColor: 'var(--bus-addr-tint)',
                        color: 'var(--bus-addr-bright)',
                        border: '1px solid var(--bus-addr)',
                      }}
                    >
                      WR
                    </span>
                  ) : null}
                </div>

                {isEditing ? (
                  <input
                    data-testid={`ocuns-reg-input-${name}`}
                    type="text"
                    autoFocus
                    aria-label={`Editar valor de ${name}`}
                    value={draft}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitEdit(idx);
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        cancelEdit();
                      }
                    }}
                    onBlur={() => cancelEdit()}
                    className="w-16 px-1 py-0.5 text-right text-xs mono-num rounded-[2px] border"
                    style={{
                      backgroundColor: '#090b0e',
                      borderColor: 'var(--bus-addr)',
                      color: 'var(--ink-primary)',
                    }}
                  />
                ) : (
                  <span
                    className="text-xs font-bold"
                    style={{ color: 'var(--ink-primary)' }}
                  >
                    {hex}
                  </span>
                )}
              </div>

              <div
                className="mt-1 flex items-center justify-between gap-1 text-[10px] leading-tight"
                style={{ color: 'var(--ink-etched)' }}
              >
                <span title="Binario 8 bits">{bin}</span>
                <span title="Sin signo / Con signo (C2)">{`${udec} / ${sdec}`}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
