import { useState } from 'react';
import { formatHex8, wrap8 } from '../core/isa';

export interface RamGridProps {
  mem: Uint8Array;
  pc: number;
  ioPort: number | null;
  codeAddresses: ReadonlySet<number>;
  regs: Uint8Array;
  stackOverlayEnabled: boolean;
  onToggleStackOverlay: () => void;
  stackReg: number;
  onChangeStackReg: (regIndex: number) => void;
  onEditByte: (address: number, value: number) => void;
  lastAccessAddr: number | null;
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

  if (/^[0-9a-fA-F]{1,2}$/.test(trimmed) && /[a-fA-F]/.test(trimmed)) {
    const val = Number.parseInt(trimmed, 16);
    if (!Number.isFinite(val)) return null;
    return wrap8(val);
  }

  return null;
}

const REG_OPTIONS = Array.from({ length: 15 }, (_, idx) => ({
  idx,
  label: `R${idx.toString(16).toUpperCase()}`,
}));

export default function RamGrid({
  mem,
  pc,
  ioPort,
  codeAddresses,
  regs,
  stackOverlayEnabled,
  onToggleStackOverlay,
  stackReg,
  onChangeStackReg,
  onEditByte,
  lastAccessAddr,
}: RamGridProps) {
  const [editingAddr, setEditingAddr] = useState<number | null>(null);
  const [draft, setDraft] = useState<string>('');
  const [parseError, setParseError] = useState<string | null>(null);

  const pcAddr = wrap8(pc);
  const pc1Addr = wrap8(pc + 1);
  const ioAddr = ioPort !== null ? wrap8(ioPort) : null;
  const spAddr = wrap8(regs[stackReg] ?? 0);
  const stackRegName = `R${(stackReg & 0xf).toString(16).toUpperCase()}`;

  const hasStackIoConflict =
    stackOverlayEnabled && ioAddr !== null && spAddr === ioAddr;

  const openCellEditor = (addr: number) => {
    setEditingAddr(addr);
    setDraft(formatHex8(mem[addr] ?? 0, true));
    setParseError(null);
  };

  const commitCell = (addr: number) => {
    const parsed = parseByteInput(draft);
    if (parsed === null) {
      setParseError(`Byte inválido «${draft}» en ${formatHex8(addr, true)}.`);
      return;
    }
    onEditByte(addr, parsed);
    setEditingAddr(null);
    setParseError(null);
  };

  const cancelCell = () => {
    setEditingAddr(null);
    setParseError(null);
  };

  return (
    <div aria-label="Mapa de memoria RAM 16 por 16" className="space-y-2">
      {/* Header + Stack overlay controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="etched-label">Memoria RAM (256 B · 0x00–0xFF)</span>

        <div className="flex items-center gap-2">
          <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs select-none">
            <input
              data-testid="ocuns-stack-toggle"
              type="checkbox"
              checked={stackOverlayEnabled}
              onChange={onToggleStackOverlay}
              aria-label="Activar superposición de pila descendente"
              className="cursor-pointer accent-[#22d3ee]"
            />
            <span className="etched-label">Pila</span>
          </label>

          <select
            data-testid="ocuns-stack-reg"
            aria-label="Registro puntero de pila"
            value={stackRegName}
            onChange={(e) => {
              const found = REG_OPTIONS.find((opt) => opt.label === e.target.value);
              if (found) onChangeStackReg(found.idx);
            }}
            className="inst-select"
            style={{ minHeight: '24px', padding: '0 18px 0 6px', fontSize: '11px' }}
          >
            {REG_OPTIONS.map((opt) => (
              <option key={opt.label} value={opt.label}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] mono-num" style={{ color: 'var(--ink-secondary)' }}>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block w-2.5 h-2.5 rounded-[1px]" style={{ backgroundColor: 'var(--bus-addr)' }} />
          PC
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block w-2.5 h-2.5 rounded-[1px]" style={{ backgroundColor: 'var(--bus-data)' }} />
          PC+1
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block w-2.5 h-2.5 rounded-[1px] border" style={{ backgroundColor: '#1b2636', borderColor: '#4c678a' }} />
          Código
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block w-2.5 h-2.5 rounded-[1px]" style={{ backgroundColor: 'var(--bus-ctrl)' }} />
          I/O
        </span>
        {stackOverlayEnabled ? (
          <span className="inline-flex items-center gap-1">
            <span className="inline-block w-2.5 h-2.5 rounded-[1px] border" style={{ backgroundColor: '#11292e', borderColor: '#22d3ee' }} />
            {`Pila (${stackRegName}=${formatHex8(spAddr, true)})`}
          </span>
        ) : null}
      </div>

      {hasStackIoConflict ? (
        <div
          role="alert"
          className="rounded-[2px] border px-2 py-1 text-xs mono-num"
          style={{
            borderColor: '#7f2929',
            backgroundColor: '#1f1113',
            color: '#fecaca',
          }}
        >
          {`Aviso: ${stackRegName} apunta a ${formatHex8(spAddr, true)}, que coincide con el puerto I/O. El puerto I/O prevalece sobre la pila.`}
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

      {/* 16x16 RAM Grid */}
      <div
        className="overflow-x-auto rounded-[2px] border p-1"
        style={{
          borderColor: 'var(--line-hairline)',
          backgroundColor: 'var(--bench-recess)',
        }}
      >
        <div
          className="grid gap-[2px] mono-num"
          style={{ gridTemplateColumns: '22px repeat(16, minmax(22px, 1fr))' }}
        >
          {/* Column headers */}
          <div className="text-[9px] text-center" style={{ color: 'var(--ink-etched)' }} />
          {Array.from({ length: 16 }, (_, col) => (
            <div
              key={`col-${col}`}
              className="text-[9px] text-center font-semibold pb-0.5"
              style={{ color: 'var(--ink-etched)' }}
            >
              {col.toString(16).toUpperCase()}
            </div>
          ))}

          {/* 16 rows x 16 cols */}
          {Array.from({ length: 16 }, (_, row) => {
            const rowPrefix = `${row.toString(16).toUpperCase()}0`;
            return (
              <div key={`row-group-${row}`} className="contents">
                <div
                  className="text-[9px] font-semibold flex items-center justify-end pr-1"
                  style={{ color: 'var(--ink-etched)' }}
                >
                  {rowPrefix}
                </div>

                {Array.from({ length: 16 }, (_, col) => {
                  const addr = (row << 4) | col;
                  const hexAddr = formatHex8(addr, true);
                  const val = mem[addr] ?? 0;
                  const hexVal = formatHex8(val);

                  const isPc = addr === pcAddr;
                  const isPc1 = addr === pc1Addr;
                  const isIo = ioAddr !== null && addr === ioAddr;
                  const isCode = codeAddresses.has(addr);
                  // I/O badge always wins over stack overlay at the same address
                  const isStack = stackOverlayEnabled && !isIo && addr <= spAddr;
                  const isSpTop = isStack && addr === spAddr;
                  const isBusHit = lastAccessAddr === addr;
                  const isEditing = editingAddr === addr;

                  let bgColor = '#0f1319';
                  let borderColor = '#1e2632';
                  let textColor = val === 0 ? '#6e7e94' : 'var(--ink-primary)';

                  if (isCode) {
                    bgColor = '#172130';
                    borderColor = '#334a66';
                    textColor = '#dbe7f6';
                  }
                  if (isStack) {
                    bgColor = isSpTop ? '#13343c' : '#10242a';
                    borderColor = isSpTop ? '#22d3ee' : '#1b505d';
                    textColor = '#c6f6fe';
                  }
                  if (isPc1) {
                    bgColor = 'rgba(34, 211, 238, 0.22)';
                    borderColor = 'var(--bus-data)';
                    textColor = '#eefcff';
                  }
                  if (isPc) {
                    bgColor = 'rgba(245, 166, 35, 0.26)';
                    borderColor = 'var(--bus-addr)';
                    textColor = '#fff7e0';
                  }
                  if (isIo) {
                    bgColor = 'rgba(236, 72, 153, 0.24)';
                    borderColor = 'var(--bus-ctrl)';
                    textColor = '#ffe4f2';
                  }
                  if (isBusHit && !isPc && !isIo) {
                    borderColor = 'var(--bus-addr-bright)';
                  }

                  const flags = [
                    isPc ? 'PC' : null,
                    isPc1 ? 'PC+1' : null,
                    isIo ? 'Puerto I/O' : null,
                    isCode ? 'Código' : null,
                    isStack ? `Pila (${stackRegName})` : null,
                  ]
                    .filter(Boolean)
                    .join(', ');

                  return (
                    <div
                      key={hexAddr}
                      data-testid={`ocuns-ram-${hexAddr}`}
                      role="button"
                      tabIndex={0}
                      aria-label={`RAM ${hexAddr}, valor 0x${hexVal}${flags ? `, ${flags}` : ''}. Clic para editar`}
                      title={`${hexAddr}: 0x${hexVal} (${val})${flags ? ` · ${flags}` : ''}`}
                      onClick={() => {
                        if (!isEditing) openCellEditor(addr);
                      }}
                      onKeyDown={(e) => {
                        if (!isEditing && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          openCellEditor(addr);
                        }
                      }}
                      className="relative flex flex-col items-center justify-center rounded-[1px] border cursor-pointer select-none min-h-[24px] leading-none transition-colors duration-150 motion-reduce:transition-none"
                      style={{
                        backgroundColor: bgColor,
                        borderColor,
                        color: textColor,
                      }}
                    >
                      {isEditing ? (
                        <input
                          data-testid={`ocuns-ram-input-${hexAddr}`}
                          type="text"
                          autoFocus
                          aria-label={`Editar byte en RAM ${hexAddr}`}
                          value={draft}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setDraft(e.target.value)}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitCell(addr);
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              cancelCell();
                            }
                          }}
                          onBlur={() => cancelCell()}
                          className="w-full h-full px-0.5 text-center text-[10px] mono-num border-0 bg-[#090b0e]"
                          style={{ color: 'var(--ink-primary)' }}
                        />
                      ) : (
                        <>
                          <span className="text-[10px] font-semibold">{hexVal}</span>
                          {isPc ? (
                            <span
                              data-testid="ocuns-ram-pc"
                              className="text-[7px] font-bold leading-none"
                              style={{ color: 'var(--bus-addr-bright)' }}
                            >
                              PC
                            </span>
                          ) : null}
                          {isPc1 ? (
                            <span
                              data-testid="ocuns-ram-pc1"
                              className="text-[7px] font-bold leading-none"
                              style={{ color: 'var(--bus-data-bright)' }}
                            >
                              +1
                            </span>
                          ) : null}
                          {isIo ? (
                            <span
                              data-testid="ocuns-ram-io"
                              className="text-[7px] font-bold leading-none"
                              style={{ color: 'var(--bus-ctrl-bright)' }}
                            >
                              I/O
                            </span>
                          ) : null}
                          {isCode ? (
                            <span
                              data-testid="ocuns-ram-code"
                              aria-hidden="true"
                              className="absolute top-[1px] right-[1px] w-[3px] h-[3px] rounded-full"
                              style={{ backgroundColor: '#60a5fa' }}
                            />
                          ) : null}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
