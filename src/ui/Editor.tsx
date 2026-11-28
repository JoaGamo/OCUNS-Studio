import type { Diagnostic } from '../assembler/assembler';

export interface EditorProps {
  source: string;
  onChangeSource: (next: string) => void;
  diagnostics: readonly Diagnostic[];
  currentLine: number | null;
  breakpoints: ReadonlySet<number>;
  onToggleBreakpoint: (line: number) => void;
}

const LINE_HEIGHT_PX = 20;
const MIN_VISIBLE_LINES = 14;

export default function Editor({
  source,
  onChangeSource,
  diagnostics,
  currentLine,
  breakpoints,
  onToggleBreakpoint,
}: EditorProps) {
  const lines = source.split(/\r?\n/);
  const errorLines = new Set<number>();
  for (const diag of diagnostics) {
    errorLines.add(diag.line);
  }

  const contentHeight = Math.max(lines.length, MIN_VISIBLE_LINES) * LINE_HEIGHT_PX + 16;

  return (
    <div className="flex flex-col min-h-0 flex-1" aria-label="Editor de ensamblador OCUNS">
      <div className="bench-panel__header brushed-surface">
        <h2 className="bench-panel__title">Editor Ensamblador</h2>
        <div className="flex items-center gap-3">
          {breakpoints.size > 0 ? (
            <span
              className="mono-num text-[11px] font-semibold"
              style={{ color: 'var(--status-error)' }}
            >
              {`${breakpoints.size} BP`}
            </span>
          ) : null}
          <span className="etched-label mono-num">{`${lines.length} líneas`}</span>
        </div>
      </div>

      <div className="flex flex-col flex-1 min-h-0 p-2.5 gap-2">
        <div
          className="flex-1 min-h-[220px] max-h-[380px] overflow-auto rounded-[2px] border"
          style={{
            borderColor: 'var(--line-hairline)',
            backgroundColor: 'var(--bench-recess)',
          }}
        >
          <div
            className="grid min-w-full"
            style={{
              gridTemplateColumns: '50px minmax(0, 1fr)',
              minHeight: `${contentHeight}px`,
            }}
          >
            {/* Breakpoint + line number gutter */}
            <div
              className="select-none border-r py-2"
              style={{
                backgroundColor: '#0d1015',
                borderColor: 'var(--line-hairline)',
              }}
              role="group"
              aria-label="Margen de puntos de ruptura"
            >
              {lines.map((_, idx) => {
                const lineNum = idx + 1;
                const isBp = breakpoints.has(lineNum);
                const isCurrent = currentLine === lineNum;
                const hasError = errorLines.has(lineNum);

                return (
                  <button
                    key={lineNum}
                    type="button"
                    data-testid={`ocuns-breakpoint-gutter-line-${lineNum}`}
                    aria-label={
                      isBp
                        ? `Quitar punto de ruptura en línea ${lineNum}`
                        : `Agregar punto de ruptura en línea ${lineNum}`
                    }
                    aria-pressed={isBp}
                    onClick={() => onToggleBreakpoint(lineNum)}
                    className="w-full flex items-center justify-between px-1.5 border-0 bg-transparent cursor-pointer mono-num text-[11px] hover:bg-[#1a2230] motion-reduce:transition-none"
                    style={{
                      height: `${LINE_HEIGHT_PX}px`,
                      lineHeight: `${LINE_HEIGHT_PX}px`,
                      color: isCurrent
                        ? 'var(--bus-addr-bright)'
                        : hasError
                          ? '#fca5a5'
                          : 'var(--ink-etched)',
                      fontWeight: isCurrent ? 700 : 500,
                      backgroundColor: isCurrent ? 'rgba(245, 166, 35, 0.12)' : undefined,
                    }}
                    title={`Línea ${lineNum}: clic para alternar punto de ruptura`}
                  >
                    <span className="inline-flex items-center justify-center w-3.5 h-3.5 shrink-0">
                      {isBp ? (
                        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                          <circle cx="5" cy="5" r="4" fill="#f87171" stroke="#fecaca" strokeWidth="1" />
                        </svg>
                      ) : isCurrent ? (
                        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                          <path d="M2 2.2L8 5L2 7.8V2.2Z" fill="#f5a623" />
                        </svg>
                      ) : (
                        <svg width="8" height="8" viewBox="0 0 10 10" aria-hidden="true" className="opacity-20">
                          <circle cx="5" cy="5" r="2.5" fill="none" stroke="#8d9cb0" strokeWidth="1" />
                        </svg>
                      )}
                    </span>
                    <span className="text-right">{lineNum}</span>
                  </button>
                );
              })}
            </div>

            {/* Highlight overlay + transparent textarea */}
            <div className="relative min-w-0" style={{ minHeight: `${contentHeight}px` }}>
              <div
                className="pointer-events-none py-2 select-none"
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '12px',
                  lineHeight: `${LINE_HEIGHT_PX}px`,
                }}
              >
                {lines.map((lineText, idx) => {
                  const lineNum = idx + 1;
                  const isCurrent = currentLine === lineNum;
                  const hasError = errorLines.has(lineNum);

                  return (
                    <div
                      key={lineNum}
                      data-testid={`ocuns-editor-line-${lineNum}`}
                      data-current={isCurrent ? 'true' : 'false'}
                      data-error={hasError ? 'true' : 'false'}
                      className="px-2.5 whitespace-pre overflow-hidden"
                      style={{
                        height: `${LINE_HEIGHT_PX}px`,
                        lineHeight: `${LINE_HEIGHT_PX}px`,
                        backgroundColor: isCurrent
                          ? 'rgba(245, 166, 35, 0.16)'
                          : hasError
                            ? 'rgba(248, 113, 113, 0.11)'
                            : 'transparent',
                        boxShadow: isCurrent
                          ? 'inset 0 0 0 1px rgba(245, 166, 35, 0.45)'
                          : hasError
                            ? 'inset 0 -1.5px 0 #f87171'
                            : 'none',
                      }}
                    >
                      <span
                        style={{
                          color: 'transparent',
                          textDecoration: hasError ? 'underline wavy #f87171' : 'none',
                          textUnderlineOffset: '2px',
                        }}
                      >
                        {lineText.length > 0 ? lineText : ' '}
                      </span>
                    </div>
                  );
                })}
              </div>

              <textarea
                data-testid="ocuns-editor"
                aria-label="Código fuente en ensamblador OCUNS"
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                wrap="off"
                value={source}
                onChange={(e) => onChangeSource(e.target.value)}
                className="absolute inset-0 w-full h-full border-0 bg-transparent resize-none overflow-hidden py-2 px-2.5"
                style={{
                  color: 'var(--ink-primary)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '12px',
                  lineHeight: `${LINE_HEIGHT_PX}px`,
                  tabSize: 4,
                  whiteSpace: 'pre',
                }}
              />
            </div>
          </div>
        </div>

        {/* Diagnostics output container */}
        <div
          data-testid="ocuns-diagnostics"
          role={diagnostics.length > 0 ? 'alert' : 'status'}
          aria-live="polite"
          aria-label="Diagnósticos del ensamblador"
          className={
            diagnostics.length > 0
              ? 'rounded-[2px] border px-2.5 py-2 mono-num text-xs'
              : ''
          }
          style={
            diagnostics.length > 0
              ? {
                  borderColor: '#7f2929',
                  backgroundColor: '#1f1113',
                  color: '#fecaca',
                }
              : undefined
          }
        >
          {diagnostics.length > 0 ? (
            <>
              <div
                className="etched-label mb-1 flex items-center gap-1.5"
                style={{ color: '#fca5a5' }}
              >
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    d="M8 2L14.5 13.5H1.5L8 2Z"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                  />
                  <path d="M8 6.2V9.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  <circle cx="8" cy="11.6" r="0.8" fill="currentColor" />
                </svg>
                <span>{`Diagnósticos (${diagnostics.length})`}</span>
              </div>
              <ul className="m-0 list-none p-0 space-y-1 max-h-24 overflow-auto">
                {diagnostics.map((diag, idx) => (
                  <li key={`${diag.line}-${diag.column}-${idx}`} className="leading-snug">
                    {`${diag.line}:${diag.column} — ${diag.message}`}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
