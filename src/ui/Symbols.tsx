import { formatHex8 } from '../core/isa';

export interface SymbolsProps {
  symbols: ReadonlyMap<string, number>;
  loadedBase: number;
}

export default function Symbols({ symbols, loadedBase }: SymbolsProps) {
  const entries = [...symbols.entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));

  if (entries.length === 0) {
    return (
      <div
        className="p-3 text-xs"
        style={{ color: 'var(--ink-secondary)' }}
        role="status"
      >
        Sin etiquetas definidas en el programa actual.
      </div>
    );
  }

  return (
    <div className="overflow-auto max-h-[210px] p-2" aria-label="Tabla de símbolos del ensamblador">
      <ul className="m-0 list-none p-0 divide-y" style={{ borderColor: 'var(--line-hairline)' }}>
        {entries.map(([name, addr]) => {
          const relocated = addr + loadedBase;
          const showRelocated = loadedBase > 0 && relocated < 256;

          return (
            <li
              key={name}
              data-testid={`ocuns-symbol-${name}`}
              className="flex items-center justify-between gap-2 py-1.5 px-2 mono-num text-xs"
              style={{
                borderColor: 'rgba(39, 48, 61, 0.65)',
                color: 'var(--ink-primary)',
              }}
            >
              <span className="font-semibold">
                {`${name} = ${formatHex8(addr, true)}`}
              </span>
              {showRelocated ? (
                <span
                  className="text-[11px]"
                  style={{ color: 'var(--bus-addr-bright)' }}
                >
                  {`→ ${formatHex8(relocated, true)}`}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
