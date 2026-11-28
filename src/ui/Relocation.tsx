import type { RelocationRef } from '../assembler/assembler';
import { MAX_RELOCATION_BASE } from '../assembler/relocator';
import type { RelocationDiff } from '../assembler/relocator';
import { formatHex8 } from '../core/isa';

export interface RelocationProps {
  base: number;
  onChangeBase: (nextBase: number) => void;
  refs: readonly RelocationRef[];
  diff: readonly RelocationDiff[];
  overflowWarning: string | null;
  onApply: () => void;
  canApply: boolean;
}

export default function Relocation({
  base,
  onChangeBase,
  refs,
  diff,
  overflowWarning,
  onApply,
  canApply,
}: RelocationProps) {
  const clampedSliderVal = Math.max(0, Math.min(MAX_RELOCATION_BASE, base));
  const displayBase = base >= 0 && base <= 0xff ? formatHex8(base, true) : `0x${base.toString(16).toUpperCase()}`;

  return (
    <section
      className="border-t"
      style={{
        borderColor: 'var(--line-strong)',
        backgroundColor: 'var(--panel-bg)',
      }}
      aria-label="Laboratorio de relocalización"
    >
      <div className="bench-panel__header brushed-surface">
        <h2 className="bench-panel__title">Laboratorio de Relocalización</h2>
        <div className="flex items-center gap-2">
          <span className="etched-label">Base</span>
          <span
            data-testid="ocuns-relocation-base-value"
            className="socket-readout px-2 py-0.5 text-xs font-bold"
            style={{ color: 'var(--bus-addr-bright)' }}
          >
            {displayBase}
          </span>
        </div>
      </div>

      <div className="p-2.5 space-y-2.5">
        {/* Slider + Apply control row */}
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2.5 flex-1 min-w-[200px]">
            <span className="etched-label whitespace-nowrap">Dirección base (0x00–0xE0)</span>
            <input
              data-testid="ocuns-relocation-base"
              type="range"
              min={0}
              max={MAX_RELOCATION_BASE}
              step={1}
              value={clampedSliderVal}
              onChange={(e) => onChangeBase(Number(e.target.value))}
              aria-label="Dirección base de relocalización"
              className="flex-1 cursor-pointer accent-[#f5a623]"
            />
          </label>

          <button
            type="button"
            data-testid="ocuns-relocation-apply"
            className="inst-btn inst-btn--primary"
            disabled={!canApply || overflowWarning !== null}
            onClick={onApply}
            aria-label="Aplicar relocalización y cargar imagen en CPU"
            title="Cargar imagen relocalizada en RAM y mover PC a la dirección base"
          >
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M3 8h9M9 4.5L12.5 8L9 11.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>Aplicar y Recargar</span>
          </button>
        </div>

        {/* Overflow warning */}
        {overflowWarning !== null ? (
          <div
            data-testid="ocuns-relocation-warning"
            role="alert"
            className="rounded-[2px] border px-2.5 py-1.5 text-xs mono-num flex items-center gap-2"
            style={{
              borderColor: '#7f2929',
              backgroundColor: '#1f1113',
              color: '#fecaca',
            }}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
              <path
                d="M8 2L14.5 13.5H1.5L8 2Z"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              <path d="M8 6V9.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <circle cx="8" cy="11.7" r="0.8" fill="currentColor" />
            </svg>
            <span>{overflowWarning}</span>
          </div>
        ) : null}

        {/* Side-by-side References & Relocation Diff */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {/* References table */}
          <div
            className="rounded-[2px] border overflow-hidden"
            style={{
              borderColor: 'var(--line-hairline)',
              backgroundColor: 'var(--bench-recess)',
            }}
          >
            <div
              className="px-2 py-1 border-b flex items-center justify-between"
              style={{
                borderColor: 'var(--line-hairline)',
                backgroundColor: 'var(--panel-header)',
              }}
            >
              <span className="etched-label">Referencias Absolutas</span>
              <span className="mono-num text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                {refs.length}
              </span>
            </div>

            <div
              data-testid="ocuns-relocation-refs"
              className="max-h-24 overflow-auto"
              aria-label="Tabla de referencias relocalizables"
            >
              {refs.length === 0 ? (
                <div className="px-2.5 py-2 text-xs" style={{ color: 'var(--ink-etched)' }}>
                  Sin instrucciones call/lda con etiqueta.
                </div>
              ) : (
                <table className="w-full border-collapse mono-num text-xs">
                  <tbody>
                    {refs.map((ref, idx) => (
                      <tr
                        key={`${ref.address}-${ref.label}-${idx}`}
                        className="border-b last:border-b-0"
                        style={{ borderColor: 'rgba(39, 48, 61, 0.6)' }}
                      >
                        <td
                          className="py-1 px-2 font-semibold whitespace-nowrap"
                          style={{ color: 'var(--bus-addr-bright)' }}
                        >
                          {formatHex8(ref.address, true)}
                        </td>
                        <td
                          className="py-1 px-2 whitespace-nowrap"
                          style={{ color: 'var(--bus-data-bright)' }}
                        >
                          {`${ref.kind} ${ref.label}`}
                        </td>
                        <td
                          className="py-1 px-2 text-right whitespace-nowrap"
                          style={{ color: 'var(--ink-etched)' }}
                        >
                          {`L${ref.line}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Diff preview table */}
          <div
            className="rounded-[2px] border overflow-hidden"
            style={{
              borderColor: 'var(--line-hairline)',
              backgroundColor: 'var(--bench-recess)',
            }}
          >
            <div
              className="px-2 py-1 border-b flex items-center justify-between"
              style={{
                borderColor: 'var(--line-hairline)',
                backgroundColor: 'var(--panel-header)',
              }}
            >
              <span className="etched-label">Diferencias de Bytes</span>
              <span className="mono-num text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                {diff.length}
              </span>
            </div>

            <div className="max-h-24 overflow-auto" aria-label="Diferencias de relocalización">
              {diff.length === 0 ? (
                <div className="px-2.5 py-2 text-xs" style={{ color: 'var(--ink-etched)' }}>
                  Sin bytes modificados por relocalización.
                </div>
              ) : (
                <ul className="m-0 list-none p-0 divide-y" style={{ borderColor: 'rgba(39, 48, 61, 0.6)' }}>
                  {diff.map((entry, idx) => {
                    const addrStr =
                      entry.address <= 0xff
                        ? formatHex8(entry.address, true)
                        : `0x${entry.address.toString(16).toUpperCase()}`;

                    return (
                      <li
                        key={`${entry.address}-${entry.label}-${idx}`}
                        data-testid={`ocuns-relocation-diff-${idx}`}
                        className="flex items-center justify-between gap-2 px-2 py-1 mono-num text-xs"
                        style={{ color: 'var(--ink-primary)' }}
                      >
                        <span>
                          {`${addrStr}: ${formatHex8(entry.from, true)} -> ${formatHex8(entry.to, true)}`}
                        </span>
                        <span
                          className="text-[11px]"
                          style={{ color: 'var(--ink-etched)' }}
                        >
                          {entry.label}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
