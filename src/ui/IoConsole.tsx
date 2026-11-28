import type { IoOutput } from '../core/cpu';
import { formatHex8 } from '../core/isa';
import type { CpuStatus } from '../core/types';

export interface IoFormatFlags {
  hex: boolean;
  unsigned: boolean;
  signed: boolean;
  ascii: boolean;
}

export interface IoConsoleProps {
  outputs: readonly IoOutput[];
  status: CpuStatus;
  ioPort: number | null;
  ioQueue: readonly number[];
  warnings: readonly string[];
  inputText: string;
  onChangeInputText: (next: string) => void;
  onSubmitInput: () => void;
  inputError: string | null;
  queueText: string;
  onChangeQueueText: (next: string) => void;
  formats: IoFormatFlags;
  onToggleFormat: (key: keyof IoFormatFlags) => void;
}

type IoConsoleStatusLabel = 'IDLE' | 'WAITING_INPUT' | 'READY';

function deriveIoStatus(
  cpuStatus: CpuStatus,
  ioPort: number | null,
  ioQueue: readonly number[],
): IoConsoleStatusLabel {
  if (cpuStatus === 'WAITING_INPUT') return 'WAITING_INPUT';
  if (ioPort !== null && ioQueue.length > 0) return 'READY';
  return 'IDLE';
}

export default function IoConsole({
  outputs,
  status,
  ioPort,
  ioQueue,
  warnings,
  inputText,
  onChangeInputText,
  onSubmitInput,
  inputError,
  queueText,
  onChangeQueueText,
  formats,
  onToggleFormat,
}: IoConsoleProps) {
  const ioStatus = deriveIoStatus(status, ioPort, ioQueue);
  const portLabel = ioPort !== null ? formatHex8(ioPort, true) : 'off';
  const isWaiting = status === 'WAITING_INPUT';

  const statusColor =
    ioStatus === 'WAITING_INPUT'
      ? 'var(--status-waiting)'
      : ioStatus === 'READY'
        ? 'var(--status-running)'
        : 'var(--ink-secondary)';

  const formatButtons: readonly {
    key: keyof IoFormatFlags;
    testid: string;
    label: string;
    aria: string;
  }[] = [
    { key: 'hex', testid: 'ocuns-fmt-hex', label: 'HEX', aria: 'Mostrar columna hexadecimal' },
    { key: 'unsigned', testid: 'ocuns-fmt-unsigned', label: 'UDEC', aria: 'Mostrar columna decimal sin signo' },
    { key: 'signed', testid: 'ocuns-fmt-signed', label: 'DEC±', aria: 'Mostrar columna decimal con signo' },
    { key: 'ascii', testid: 'ocuns-fmt-ascii', label: 'ASCII', aria: 'Mostrar columna ASCII imprimible' },
  ];

  return (
    <section
      className="bench-console"
      aria-label="Consola de entrada y salida por traps"
    >
      {/* Console header bar */}
      <div className="bench-panel__header brushed-surface flex-wrap">
        <div className="flex items-center gap-3">
          <h2 className="bench-panel__title">Consola de E/S (Traps)</h2>
          <span
            className="socket-readout px-2 py-0.5 text-[11px] font-bold"
            style={{ color: statusColor }}
          >
            <span data-testid="ocuns-io-status">{ioStatus}</span>
          </span>
          <span className="mono-num text-xs" style={{ color: 'var(--ink-secondary)' }}>
            {`PUERTO: ${portLabel}`}
          </span>
        </div>

        {/* Output format toggles */}
        <div className="flex items-center gap-1.5" role="group" aria-label="Formatos de salida">
          <span className="etched-label mr-1">Formato</span>
          {formatButtons.map((btn) => {
            const active = formats[btn.key];
            return (
              <button
                key={btn.key}
                type="button"
                data-testid={btn.testid}
                aria-label={btn.aria}
                aria-pressed={active}
                onClick={() => onToggleFormat(btn.key)}
                className="inst-btn mono-num"
                style={{
                  minHeight: '24px',
                  padding: '0 8px',
                  fontSize: '11px',
                  borderColor: active ? 'var(--bus-data)' : 'var(--line-hairline)',
                  backgroundColor: active ? 'var(--bus-data-tint)' : 'var(--control-face)',
                  color: active ? 'var(--bus-data-bright)' : 'var(--ink-etched)',
                }}
              >
                {btn.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Console body: Output log (left) + Input & Preload Queue (right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 p-2.5">
        {/* Output log */}
        <div className="lg:col-span-7 flex flex-col gap-1.5 min-w-0">
          <div className="flex items-center justify-between">
            <span className="etched-label">{`Registro de Salida (${outputs.length})`}</span>
            {warnings.length > 0 ? (
              <span className="mono-num text-[11px]" style={{ color: 'var(--bus-addr-bright)' }}>
                {`${warnings.length} aviso${warnings.length === 1 ? '' : 's'}`}
              </span>
            ) : null}
          </div>

          <div
            data-testid="ocuns-io-output"
            aria-label="Registro de salidas del puerto de E/S"
            className="socket-readout min-h-[72px] max-h-[120px] overflow-auto p-1.5"
          >
            {outputs.length === 0 ? (
              <div className="px-2 py-1 text-xs" style={{ color: 'var(--ink-etched)' }}>
                {ioPort === null
                  ? 'Puerto de E/S desactivado (off). No se interceptan lecturas ni escrituras.'
                  : `Sin salidas todavía. Las instrucciones store a ${portLabel} aparecerán aquí.`}
              </div>
            ) : (
              <ul className="m-0 list-none p-0 space-y-1">
                {outputs.map((row, idx) => {
                  const asciiText = row.ascii !== null ? `'${row.ascii}'` : '·';
                  return (
                    <li
                      key={`${idx}-${row.value}-${row.address}`}
                      data-testid={`ocuns-io-row-${idx}`}
                      className="flex flex-wrap items-center gap-3 px-2 py-0.5 rounded-[2px] text-xs mono-num"
                      style={{
                        backgroundColor: idx % 2 === 0 ? 'rgba(255, 255, 255, 0.02)' : 'transparent',
                        color: 'var(--ink-primary)',
                      }}
                    >
                      <span className="text-[10px]" style={{ color: 'var(--ink-etched)' }}>
                        {`#${idx + 1}`}
                      </span>
                      {formats.hex ? (
                        <span className="font-semibold" style={{ color: 'var(--bus-addr-bright)' }}>
                          {formatHex8(row.value, true)}
                        </span>
                      ) : null}
                      {formats.unsigned ? (
                        <span style={{ color: 'var(--bus-data-bright)' }}>
                          {`${row.unsigned}`}
                        </span>
                      ) : null}
                      {formats.signed ? (
                        <span style={{ color: 'var(--ink-primary)' }}>
                          {`${row.signed}`}
                        </span>
                      ) : null}
                      {formats.ascii ? (
                        <span
                          style={{
                            color: row.ascii !== null ? 'var(--status-running)' : 'var(--ink-etched)',
                          }}
                          title={row.ascii !== null ? `Carácter ASCII ${row.ascii}` : 'Carácter no imprimible'}
                        >
                          {asciiText}
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Interactive input + preload queue */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-2 min-w-0">
          {/* Interactive trap input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSubmitInput();
            }}
            className="space-y-1"
            aria-label="Entrada interactiva de puerto E/S"
          >
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="ocuns-io-input-field" className="etched-label">
                Entrada de Trap
              </label>
              {isWaiting ? (
                <span
                  className="text-[11px] font-semibold mono-num"
                  style={{ color: 'var(--bus-addr-bright)' }}
                >
                  CPU esperando dato…
                </span>
              ) : null}
            </div>

            <div className="flex items-center gap-1.5">
              {isWaiting ? (
                <input
                  key="io-input-waiting"
                  id="ocuns-io-input-field"
                  data-testid="ocuns-io-input"
                  type="text"
                  autoFocus
                  value={inputText}
                  onChange={(e) => onChangeInputText(e.target.value)}
                  placeholder="0xHH, decimal o -decimal"
                  aria-label="Valor de entrada para trap de lectura"
                  className="flex-1 min-w-0 px-2 py-1.5 text-xs mono-num rounded-[2px] border"
                  style={{
                    backgroundColor: 'var(--bench-recess)',
                    borderColor: 'var(--bus-addr)',
                    color: 'var(--ink-primary)',
                  }}
                />
              ) : (
                <input
                  key="io-input-idle"
                  id="ocuns-io-input-field"
                  data-testid="ocuns-io-input"
                  type="text"
                  value={inputText}
                  onChange={(e) => onChangeInputText(e.target.value)}
                  placeholder="0xHH, decimal o -decimal"
                  aria-label="Valor de entrada para trap de lectura"
                  className="flex-1 min-w-0 px-2 py-1.5 text-xs mono-num rounded-[2px] border"
                  style={{
                    backgroundColor: 'var(--bench-recess)',
                    borderColor: 'var(--line-strong)',
                    color: 'var(--ink-primary)',
                  }}
                />
              )}

              <button
                type="submit"
                data-testid="ocuns-io-submit"
                className={isWaiting ? 'inst-btn inst-btn--primary' : 'inst-btn'}
                aria-label="Enviar valor de entrada a la CPU"
              >
                Enviar
              </button>
            </div>

            {inputError !== null ? (
              <div
                role="alert"
                className="text-[11px] mono-num"
                style={{ color: '#fca5a5' }}
              >
                {inputError}
              </div>
            ) : null}
          </form>

          {/* Preload input queue */}
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="ocuns-io-queue-field" className="etched-label">
                Cola Pre-cargada (separada por comas)
              </label>
              <span className="mono-num text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                {ioQueue.length > 0
                  ? `[${ioQueue.map((b) => formatHex8(b, true)).join(', ')}]`
                  : 'vacía'}
              </span>
            </div>

            <input
              id="ocuns-io-queue-field"
              data-testid="ocuns-io-queue"
              type="text"
              value={queueText}
              onChange={(e) => onChangeQueueText(e.target.value)}
              placeholder="Ej: 5, 7, 0  o  0x05, 0x07, 0"
              aria-label="Cola precargada de valores de entrada separados por comas"
              className="w-full px-2 py-1 text-xs mono-num rounded-[2px] border"
              style={{
                backgroundColor: 'var(--bench-recess)',
                borderColor: 'var(--line-hairline)',
                color: 'var(--ink-primary)',
              }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
