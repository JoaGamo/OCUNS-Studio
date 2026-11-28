import type { ClockRate } from '../hooks/useCpuClock';
import { CLOCK_RATES } from '../hooks/useCpuClock';

export type ControlPhase =
  | 'FETCH_LOW'
  | 'FETCH_HIGH'
  | 'DECODE'
  | 'EXECUTE'
  | 'WRITEBACK';

export type ControlStatus = 'RUNNING' | 'HALTED' | 'WAITING_INPUT' | 'ERROR';

export interface ControlPresetOption {
  id: string;
  title: string;
}

export interface ControlBarProps {
  presets: readonly ControlPresetOption[];
  selectedPresetId: string;
  onSelectPreset: (presetId: string) => void;
  onAssemble: () => void;
  onReset: () => void;
  onOpenGuide: () => void;
  onStepBackMicro: () => void;
  onStepBackInst: () => void;
  onStepMicro: () => void;
  onStepInst: () => void;
  onToggleRun: () => void;
  running: boolean;
  canStepBack: boolean;
  clockHz: ClockRate;
  onChangeClockHz: (hz: ClockRate) => void;
  phase: ControlPhase;
  phaseLabel: string;
  cycles: number;
  status: ControlStatus;
  ioPort: number | null;
  onChangeIoPort: (port: number | null) => void;
}

const PHASE_SEQUENCE: readonly { phase: ControlPhase; label: string }[] = [
  { phase: 'FETCH_LOW', label: 'FETCH_L' },
  { phase: 'FETCH_HIGH', label: 'FETCH_H' },
  { phase: 'DECODE', label: 'DECODE' },
  { phase: 'EXECUTE', label: 'EXEC' },
  { phase: 'WRITEBACK', label: 'WB' },
];

function ioPortToSelectValue(port: number | null): string {
  if (port === 0xff) return '0xFF';
  if (port === 0xfe) return '0xFE';
  return 'off';
}

function selectValueToIoPort(raw: string): number | null {
  if (raw === '0xFF') return 0xff;
  if (raw === '0xFE') return 0xfe;
  return null;
}

function parseClockRate(raw: string): ClockRate {
  if (raw === 'instant') return 'instant';
  const parsed = Number(raw);
  for (const rate of CLOCK_RATES) {
    if (rate === parsed) return rate;
  }
  return 5;
}

function ScrewHead() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <circle cx="5" cy="5" r="4.2" fill="#1e2530" stroke="#3c495c" strokeWidth="0.9" />
      <line x1="2.4" y1="6.8" x2="7.6" y2="3.2" stroke="#0b0d10" strokeWidth="1.2" />
    </svg>
  );
}

export default function ControlBar(props: ControlBarProps) {
  const {
    presets,
    selectedPresetId,
    onSelectPreset,
    onAssemble,
    onReset,
    onOpenGuide,
    onStepBackMicro,
    onStepBackInst,
    onStepMicro,
    onStepInst,
    onToggleRun,
    running,
    canStepBack,
    clockHz,
    onChangeClockHz,
    phase,
    phaseLabel,
    cycles,
    status,
    ioPort,
    onChangeIoPort,
  } = props;

  const isTerminal = status === 'HALTED' || status === 'ERROR';
  const stepBackDisabled = running || !canStepBack;
  const stepForwardDisabled = running || isTerminal;
  const runDisabled = !running && isTerminal;

  return (
    <header className="control-rail brushed-surface" aria-label="Barra de control de la CPU">
      {/* Left rail: Brand + Primary Action (Assemble & Load) + Preset + Reset */}
      <div className="control-rail__group">
        <div className="brand-plate">
          <ScrewHead />
          <h1 className="brand-plate__title">OCUNS Studio</h1>
          <span className="brand-plate__rev">8-BIT</span>
        </div>

        <button
          type="button"
          data-testid="ocuns-btn-assemble"
          className="inst-btn inst-btn--primary"
          onClick={onAssemble}
          title="Ensamblar código fuente y cargar imagen en RAM"
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="M8.5 1.5L3 9h4.5L6.5 14.5 13 7H8.5V1.5z"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </svg>
          <span>Ensamblar y Cargar</span>
        </button>

        <label className="telemetry-cell">
          <span className="etched-label">Programa</span>
          <select
            data-testid="ocuns-preset-select"
            className="inst-select inst-select--label"
            aria-label="Seleccionar programa preestablecido"
            value={selectedPresetId}
            onChange={(e) => onSelectPreset(e.target.value)}
          >
            {presets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.title}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          data-testid="ocuns-btn-reset"
          className="inst-btn"
          onClick={onReset}
          title="Reiniciar máquina al estado inicial cargado"
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="M3 8a5 5 0 1 0 1.4-3.5L2.5 6.4"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M2.5 2.8v3.6h3.6"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>Reiniciar</span>
        </button>

        <button
          type="button"
          data-testid="ocuns-btn-guide"
          className="inst-btn"
          onClick={onOpenGuide}
          title="Abrir guía rápida de uso"
          aria-label="Abrir guía rápida de uso"
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.5" />
            <path
              d="M6.2 6.2a1.9 1.9 0 0 1 3.6.7c0 1.2-1.8 1.4-1.8 2.6"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M8 11.75v.05"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
            />
          </svg>
          <span>¿Cómo usar?</span>
        </button>
      </div>

      {/* Center rail: Time-travel stepping + Run/Pause + Clock frequency */}
      <div className="control-rail__group" role="group" aria-label="Controles de ejecución y reloj">
        <button
          type="button"
          data-testid="ocuns-btn-step-back-inst"
          className="inst-btn"
          disabled={stepBackDisabled}
          onClick={onStepBackInst}
          title="Retroceder hasta el inicio de la instrucción anterior"
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3 4v8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <path d="M9 4l-4 4 4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M13 4l-4 4 4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="mono-num">−1 Inst</span>
        </button>

        <button
          type="button"
          data-testid="ocuns-btn-step-back-micro"
          className="inst-btn"
          disabled={stepBackDisabled}
          onClick={onStepBackMicro}
          title="Retroceder una micro-fase"
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M10.5 3.5L6 8l4.5 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="mono-num">−1 Micro</span>
        </button>

        <button
          type="button"
          data-testid="ocuns-btn-run"
          className={running ? 'inst-btn inst-btn--running' : 'inst-btn inst-btn--run'}
          aria-pressed={running}
          disabled={runDisabled}
          onClick={onToggleRun}
          title={running ? 'Pausar reloj de la CPU' : 'Ejecutar de forma continua'}
        >
          {running ? (
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <rect x="3.5" y="3" width="3" height="10" stroke="currentColor" strokeWidth="1.5" />
              <rect x="9.5" y="3" width="3" height="10" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          ) : (
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M4.5 3l8 5-8 5V3z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
            </svg>
          )}
          <span>{running ? 'Pause' : 'Run'}</span>
        </button>

        <button
          type="button"
          data-testid="ocuns-btn-step-micro"
          className="inst-btn"
          disabled={stepForwardDisabled}
          onClick={onStepMicro}
          title="Avanzar una micro-fase"
        >
          <span className="mono-num">+1 Micro</span>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M5.5 3.5L10 8l-4.5 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>

        <button
          type="button"
          data-testid="ocuns-btn-step-inst"
          className="inst-btn"
          disabled={stepForwardDisabled}
          onClick={onStepInst}
          title="Avanzar una instrucción completa"
        >
          <span className="mono-num">+1 Inst</span>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M7 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M13 4v8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>

        <span className="control-rail__divider" aria-hidden="true" />

        <label className="telemetry-cell">
          <span className="etched-label">Reloj</span>
          <select
            data-testid="ocuns-clock-select"
            className="inst-select"
            aria-label="Frecuencia del reloj"
            value={String(clockHz)}
            onChange={(e) => onChangeClockHz(parseClockRate(e.target.value))}
          >
            {CLOCK_RATES.map((rate) => (
              <option key={String(rate)} value={String(rate)}>
                {rate === 'instant' ? 'instant' : `${rate} Hz`}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Right rail: Phase strip + Cycle readout + Status + I/O Port */}
      <div className="control-rail__group">
        <div className="telemetry-cell" aria-label="Indicador de micro-fase">
          <span className="etched-label">Fase</span>
          <div className="phase-strip" aria-hidden="true">
            {PHASE_SEQUENCE.map((item) => (
              <span
                key={item.phase}
                className={
                  item.phase === phase ? 'phase-seg phase-seg--active' : 'phase-seg'
                }
              >
                {item.label}
              </span>
            ))}
          </div>
          <span data-testid="ocuns-phase" className="socket-readout phase-readout">
            {phaseLabel}
          </span>
        </div>

        <div className="telemetry-cell">
          <span className="etched-label">Ciclos</span>
          <span data-testid="ocuns-cycle-count" className="socket-readout telemetry-value">
            {cycles}
          </span>
        </div>

        <div className="telemetry-cell">
          <span className="etched-label">Estado</span>
          <span className={`status-badge status-badge--${status}`}>
            <span className="status-dot" aria-hidden="true" />
            <span data-testid="ocuns-status">{status}</span>
          </span>
        </div>

        <label className="telemetry-cell">
          <span className="etched-label">Puerto E/S</span>
          <select
            data-testid="ocuns-io-port"
            className="inst-select"
            aria-label="Dirección del puerto de entrada y salida"
            value={ioPortToSelectValue(ioPort)}
            onChange={(e) => onChangeIoPort(selectValueToIoPort(e.target.value))}
          >
            <option value="0xFF">0xFF</option>
            <option value="0xFE">0xFE</option>
            <option value="off">off</option>
          </select>
        </label>
      </div>
    </header>
  );
}
