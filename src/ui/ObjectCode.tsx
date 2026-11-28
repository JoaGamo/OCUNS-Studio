import { disassemble } from '../assembler/disassembler';
import type { DisassemblyRow } from '../assembler/disassembler';
import { formatHex8, wrap8 } from '../core/isa';

export interface ObjectCodeProps {
  image: Uint8Array;
  origin: number;
  symbols: ReadonlyMap<string, number>;
  pc: number;
  assembledAddresses: readonly number[];
  loadedBase: number;
}

function collectDisassemblyRows(
  image: Uint8Array,
  origin: number,
  symbols: ReadonlyMap<string, number>,
  assembledAddresses: readonly number[],
  loadedBase: number,
): DisassemblyRow[] {
  const shiftedSymbols = new Map<string, number>();
  for (const [name, addr] of symbols) {
    const shifted = addr + loadedBase;
    if (shifted >= 0 && shifted < 256) {
      shiftedSymbols.set(name, shifted);
    }
  }

  if (assembledAddresses.length === 0) {
    return disassemble(image, origin, 16, shiftedSymbols);
  }

  const shiftedSorted = assembledAddresses
    .map((addr) => addr + loadedBase)
    .filter((addr) => addr >= 0 && addr < 256)
    .sort((a, b) => a - b);

  if (shiftedSorted.length === 0) {
    return disassemble(image, origin, 16, shiftedSymbols);
  }

  const maxAddr = shiftedSorted[shiftedSorted.length - 1];
  const rows: DisassemblyRow[] = [];
  const seen = new Set<number>();

  // Disassemble starting from origin, then continue for any subroutines placed after hlt.
  let cursor = wrap8(origin);
  while (cursor <= maxAddr && rows.length < 128) {
    const maxSpan = Math.max(1, Math.floor((maxAddr - cursor) / 2) + 1);
    const segment = disassemble(image, cursor, maxSpan, shiftedSymbols);
    if (segment.length === 0) break;

    for (const row of segment) {
      if (!seen.has(row.address)) {
        seen.add(row.address);
        rows.push(row);
      }
    }

    const lastEnd = segment[segment.length - 1].address + 2;
    const nextAssembled = shiftedSorted.find((addr) => addr >= lastEnd && !seen.has(addr));
    if (nextAssembled === undefined) break;
    cursor = nextAssembled;
  }

  return rows;
}

export default function ObjectCode({
  image,
  origin,
  symbols,
  pc,
  assembledAddresses,
  loadedBase,
}: ObjectCodeProps) {
  const rows = collectDisassemblyRows(image, origin, symbols, assembledAddresses, loadedBase);
  const currentPc = wrap8(pc);

  if (rows.length === 0) {
    return (
      <div
        className="p-3 text-xs"
        style={{ color: 'var(--ink-secondary)' }}
        role="status"
      >
        Sin código objeto ensamblado. Presioná «Ensamblar y Cargar» para generar bytes.
      </div>
    );
  }

  return (
    <div className="overflow-auto max-h-[210px]" aria-label="Listado de código objeto y desensamblado">
      <table className="w-full border-collapse mono-num text-xs">
        <thead>
          <tr
            className="border-b text-left"
            style={{
              borderColor: 'var(--line-hairline)',
              backgroundColor: 'var(--panel-header)',
            }}
          >
            <th className="py-1.5 px-2 etched-label font-semibold">Dir</th>
            <th
              className="py-1.5 px-2 etched-label font-semibold"
              title="Bytes en memoria little-endian: byte bajo en addr, byte alto en addr+1"
            >
              Bytes
            </th>
            <th className="py-1.5 px-2 etched-label font-semibold">Instrucción</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => {
            const isPc = row.address === currentPc;
            const lowByte = row.bytes[0] ?? 0;
            const highByte = row.bytes[1] ?? 0;

            return (
              <tr
                key={`${row.address}-${idx}`}
                data-testid={`ocuns-obj-row-${idx}`}
                className="border-b"
                style={{
                  borderColor: 'rgba(39, 48, 61, 0.65)',
                  backgroundColor: isPc ? 'var(--bus-addr-tint)' : 'transparent',
                  color: isPc ? 'var(--bus-addr-bright)' : 'var(--ink-primary)',
                }}
              >
                <td className="py-1 px-2 whitespace-nowrap font-semibold">
                  {formatHex8(row.address, true)}
                </td>
                <td
                  className="py-1 px-2 whitespace-nowrap"
                  style={{ color: isPc ? 'var(--bus-addr-bright)' : 'var(--bus-data-bright)' }}
                  title={`Little-endian: byte bajo en ${formatHex8(row.address, true)}=${formatHex8(lowByte)}, byte alto en ${formatHex8(row.address + 1, true)}=${formatHex8(highByte)} (palabra 0x${formatHex8(highByte)}${formatHex8(lowByte)})`}
                >
                  {`${formatHex8(lowByte)} ${formatHex8(highByte)}`}
                </td>
                <td className="py-1 px-2 whitespace-nowrap">
                  {row.text}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
