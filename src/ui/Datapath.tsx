import { useState, useSyncExternalStore } from 'react';
import type { ClockRate } from '../hooks/useCpuClock';

export type DatapathPhase =
  | 'FETCH_LOW'
  | 'FETCH_HIGH'
  | 'DECODE'
  | 'EXECUTE'
  | 'WRITEBACK';

export interface DatapathStateView {
  pc: number;
  ir: number;
  regs: Uint8Array;
  mem: Uint8Array;
  phase: DatapathPhase;
  status: 'RUNNING' | 'HALTED' | 'WAITING_INPUT' | 'ERROR';
  ioPort: number | null;
}

export interface DatapathTraceView {
  phase: DatapathPhase;
  addressBus: number | null;
  dataBus: number | null;
  controlSignals: string[];
  aluOp: string | null;
  sourceNode: string | null;
  targetNode: string | null;
  value: number | null;
  pc: number;
  ir: number;
  detail: string;
}

export interface DatapathProps {
  state: DatapathStateView;
  trace: DatapathTraceView | null;
  clockHz: ClockRate;
  running: boolean;
  stepSeq: number;
}

type BlockId = 'PC' | 'IR' | 'CONTROL' | 'REGS' | 'ALU' | 'RAM' | 'IO';

const OPCODE_MNEMONICS: readonly string[] = [
  'add',
  'sub',
  'and',
  'xor',
  'lsh',
  'rsh',
  'load',
  'store',
  'lda',
  'jz',
  'jg',
  'call',
  'jmp',
  'inc',
  'dec',
  'hlt',
];

const BLOCK_TOOLTIPS: Record<BlockId, string> = {
  PC: 'Contador de programa de 8 bits (PC): se incrementa en +2 durante FETCH_HIGH con wrap-around en 0xFF.',
  IR: 'Registro de instrucción de 16 bits (IR): codificación little-endian dividida en 4 nibbles OP | D | S | T/ADDR.',
  CONTROL:
    'Unidad de control: decodifica el nibble OP y emite las señales de control sincronizadas a cada micro-fase.',
  REGS: 'Banco de 16 registros de 8 bits (R0–RF): RF está cableado a cero (ZERO-WIRED) y descarta toda escritura.',
  ALU: 'Unidad aritmético-lógica (ALU): ejecuta operaciones aritmético-lógicas en complemento a dos (8 bits) y cálculo de dirección efectiva.',
  RAM: 'Memoria RAM de 256 bytes (0x00–0xFF): espacio unificado de direcciones por byte para instrucciones, datos y pila.',
  IO: 'Puerto de E/S mapeado en memoria: intercepta load/store en la dirección configurada generando traps de lectura/escritura.',
};

const ADDR_BUS_PATH = 'M 112 38 L 732 38';
const DATA_BUS_PATH = 'M 112 286 L 732 286';
const CTRL_BUS_PATH = 'M 120 524 L 732 524';

export type BusKind = 'address' | 'data' | 'control';

export interface BusPulseSegment {
  path: string;
  local: boolean;
}

const BUS_Y: Record<BusKind, number> = {
  address: 38,
  data: 286,
  control: 524,
};

const DEFAULT_BUS_PATHS: Record<BusKind, string> = {
  address: ADDR_BUS_PATH,
  data: DATA_BUS_PATH,
  control: CTRL_BUS_PATH,
};

const ADDR_ANCHORS: Record<BlockId, number> = {
  PC: 112,
  IR: 404,
  ALU: 404,
  REGS: 410,
  RAM: 732,
  IO: 732,
  CONTROL: 120,
};

const DATA_ANCHORS: Record<BlockId, number> = {
  PC: 112,
  IR: 112,
  ALU: 320,
  REGS: 410,
  RAM: 692,
  IO: 692,
  CONTROL: 120,
};

const CTRL_ANCHORS: Record<BlockId, number> = {
  CONTROL: 120,
  REGS: 410,
  IO: 732,
  RAM: 732,
  ALU: 320,
  PC: 112,
  IR: 404,
};

const LOCAL_PULSE_THRESHOLD = 12;

function resolveAnchor(anchors: Record<BlockId, number>, node: string | null): number | null {
  if (node !== null && Object.prototype.hasOwnProperty.call(anchors, node)) {
    return anchors[node as BlockId];
  }
  return null;
}

function makeSegment(fromX: number, toX: number, y: number): BusPulseSegment {
  return {
    path: `M ${fromX} ${y} L ${toX} ${y}`,
    local: Math.abs(toX - fromX) < LOCAL_PULSE_THRESHOLD,
  };
}

export function busPulseSegment(
  bus: BusKind,
  trace: DatapathTraceView,
): BusPulseSegment {
  const y = BUS_Y[bus];

  if (bus === 'address') {
    if (trace.phase === 'FETCH_LOW' || trace.phase === 'FETCH_HIGH') {
      return makeSegment(ADDR_ANCHORS.PC, ADDR_ANCHORS.RAM, y);
    }
    if (trace.controlSignals.includes('ALU_EA')) {
      return makeSegment(ADDR_ANCHORS.ALU, ADDR_ANCHORS.RAM, y);
    }
    if (
      (trace.phase === 'WRITEBACK' && trace.controlSignals.includes('PC_WRITE')) ||
      (trace.phase === 'EXECUTE' && trace.controlSignals.includes('REG_OUT'))
    ) {
      const fromX = resolveAnchor(ADDR_ANCHORS, trace.sourceNode);
      const toX = resolveAnchor(ADDR_ANCHORS, trace.targetNode);
      if (fromX !== null && toX !== null) {
        return makeSegment(fromX, toX, y);
      }
      return { path: DEFAULT_BUS_PATHS.address, local: false };
    }
    return makeSegment(ADDR_ANCHORS.PC, ADDR_ANCHORS.RAM, y);
  }

  if (bus === 'data') {
    const fromX = resolveAnchor(DATA_ANCHORS, trace.sourceNode);
    const toX = resolveAnchor(DATA_ANCHORS, trace.targetNode);
    if (fromX !== null && toX !== null) {
      return makeSegment(fromX, toX, y);
    }
    return { path: DEFAULT_BUS_PATHS.data, local: false };
  }

  // Control bus
  if (trace.sourceNode !== null && trace.sourceNode === trace.targetNode) {
    const anchor = resolveAnchor(CTRL_ANCHORS, trace.sourceNode);
    if (anchor !== null) {
      return makeSegment(anchor, anchor, y);
    }
    return { path: DEFAULT_BUS_PATHS.control, local: false };
  }

  if (trace.targetNode === 'CONTROL' && trace.sourceNode !== 'CONTROL') {
    const fromX = resolveAnchor(CTRL_ANCHORS, trace.sourceNode);
    if (fromX !== null) {
      return makeSegment(fromX, CTRL_ANCHORS.CONTROL, y);
    }
    return { path: DEFAULT_BUS_PATHS.control, local: false };
  }

  const toX = resolveAnchor(CTRL_ANCHORS, trace.targetNode);
  if (toX !== null) {
    return makeSegment(CTRL_ANCHORS.CONTROL, toX, y);
  }
  return { path: DEFAULT_BUS_PATHS.control, local: false };
}

interface PulseMetadata {
  direction: 'ltr' | 'rtl' | 'local';
  fromX: string;
  toX: string;
}

const SEGMENT_PATH_RE = /^M\s+(-?\d+(?:\.\d+)?)\s+\S+\s+L\s+(-?\d+(?:\.\d+)?)\s+\S+$/;

function getPulseMetadata(segment: BusPulseSegment): PulseMetadata {
  const match = SEGMENT_PATH_RE.exec(segment.path);
  const fromNum = match ? Number(match[1]) : 0;
  const toNum = match ? Number(match[2]) : 0;
  const direction: 'ltr' | 'rtl' | 'local' = segment.local
    ? 'local'
    : fromNum > toNum
      ? 'rtl'
      : 'ltr';
  return {
    direction,
    fromX: match ? match[1] : '0',
    toX: match ? match[2] : '0',
  };
}

function subscribeReducedMotion(callback: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  mq.addEventListener('change', callback);
  return () => mq.removeEventListener('change', callback);
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false,
  );
}

function hex2(n: number): string {
  return (n & 0xff).toString(16).toUpperCase().padStart(2, '0');
}

function hex4(n: number): string {
  return (n & 0xffff).toString(16).toUpperCase().padStart(4, '0');
}

function hex1(n: number): string {
  return (n & 0xf).toString(16).toUpperCase();
}

function formatBusBadge(trace: DatapathTraceView | null): string {
  if (!trace) return '—';
  if (trace.dataBus !== null) return `0x${hex2(trace.dataBus)}`;
  if (trace.addressBus !== null) return `0x${hex2(trace.addressBus)}`;
  if (trace.value !== null) {
    return trace.value > 0xff ? `0x${hex4(trace.value)}` : `0x${hex2(trace.value)}`;
  }
  return '—';
}

function CornerScrew({ cx, cy }: { cx: number; cy: number }) {
  return (
    <g aria-hidden="true">
      <circle cx={cx} cy={cy} r="4.5" fill="#1e2530" stroke="#3c495c" strokeWidth="1" />
      <line x1={cx - 2.6} y1={cy + 1.6} x2={cx + 2.6} y2={cy - 1.6} stroke="#0b0d10" strokeWidth="1.2" />
    </g>
  );
}

export default function Datapath({
  state,
  trace,
  clockHz,
  running,
  stepSeq,
}: DatapathProps) {
  const [hoveredBlock, setHoveredBlock] = useState<BlockId | null>(null);
  const reducedMotion = usePrefersReducedMotion();

  const animatePulses =
    !reducedMotion && clockHz !== 'instant' && clockHz <= 10;

  const pulseDurationMs =
    running && clockHz !== 'instant'
      ? Math.min(540, Math.max(90, Math.round(750 / clockHz)))
      : 420;

  const addrVal = trace?.addressBus ?? null;
  const dataVal = trace?.dataBus ?? null;
  const addrActive = addrVal !== null;
  const dataActive = dataVal !== null;
  const ctrlActive = trace !== null && trace.controlSignals.length > 0;

  const isNodeActive = (node: BlockId): boolean =>
    trace !== null && (trace.sourceNode === node || trace.targetNode === node);

  const pcLit =
    isNodeActive('PC') ||
    Boolean(
      trace?.controlSignals.some(
        (s) => s === 'PC_OUT' || s === 'PC_INC' || s === 'PC_WRITE',
      ),
    );
  const irLit =
    isNodeActive('IR') ||
    Boolean(trace?.controlSignals.includes('IR_LOAD'));
  const ctrlLit = isNodeActive('CONTROL') || ctrlActive;
  const regsLit =
    isNodeActive('REGS') ||
    Boolean(trace?.controlSignals.includes('REG_WRITE'));
  const aluLit = isNodeActive('ALU') || Boolean(trace?.aluOp);
  const ramLit =
    isNodeActive('RAM') ||
    Boolean(
      trace?.controlSignals.some(
        (s) => s === 'MEM_READ' || s === 'MEM_WRITE',
      ),
    );
  const ioLit =
    isNodeActive('IO') ||
    Boolean(
      trace?.controlSignals.some(
        (s) => s === 'IO_READ' || s === 'IO_WRITE' || s === 'IO_WAIT',
      ),
    );

  const opNib = (state.ir >>> 12) & 0xf;
  const dNib = (state.ir >>> 8) & 0xf;
  const sNib = (state.ir >>> 4) & 0xf;
  const tNib = state.ir & 0xf;
  const addrByte = state.ir & 0xff;
  const irMnemonic = OPCODE_MNEMONICS[opNib] ?? '---';

  const busValueText = formatBusBadge(trace);

  const activeTooltipText = hoveredBlock
    ? BLOCK_TOOLTIPS[hoveredBlock]
    : trace
      ? trace.detail
      : 'Enfocá con Tab o pasá el cursor por cualquier bloque para ver su rol en el camino de datos.';

  const bindBlockFocus = (id: BlockId) => ({
    tabIndex: 0,
    onMouseEnter: () => setHoveredBlock(id),
    onMouseLeave: () => setHoveredBlock((prev) => (prev === id ? null : prev)),
    onFocus: () => setHoveredBlock(id),
    onBlur: () => setHoveredBlock((prev) => (prev === id ? null : prev)),
  });

  const pcBase = state.pc & 0xff;
  const ramPreview = [0, 1, 2, 3].map((offset) => {
    const addr = (pcBase + offset) & 0xff;
    return { addr, val: state.mem[addr] ?? 0 };
  });

  const visibleSignals = trace ? trace.controlSignals.slice(0, 6) : [];
  const ioStateLabel = ioLit
    ? trace?.controlSignals.includes('IO_WAIT')
      ? 'ESPERA E/S'
      : trace?.controlSignals.includes('IO_WRITE')
        ? 'TRAP ESCRITURA'
        : 'TRAP LECTURA'
    : state.ioPort === null
      ? 'DESACTIVADO'
      : 'EN ESPERA';

  const addrPulse =
    addrActive && animatePulses && trace ? busPulseSegment('address', trace) : null;
  const dataPulse =
    dataActive && animatePulses && trace ? busPulseSegment('data', trace) : null;
  const ctrlPulse =
    ctrlActive && animatePulses && trace ? busPulseSegment('control', trace) : null;

  const addrPulseMeta = addrPulse ? getPulseMetadata(addrPulse) : null;
  const dataPulseMeta = dataPulse ? getPulseMetadata(dataPulse) : null;
  const ctrlPulseMeta = ctrlPulse ? getPulseMetadata(ctrlPulse) : null;

  return (
    <div className="datapath-shell">
      <div className="bench-panel__header brushed-surface">
        <h2 className="bench-panel__title">Tablero del Camino de Datos</h2>
        <div className="datapath-bus-legend" aria-label="Leyenda de buses">
          <span className="bus-legend-item">
            <span className="bus-swatch bus-swatch--addr" aria-hidden="true" />
            <span>ADDR</span>
          </span>
          <span className="bus-legend-item">
            <span className="bus-swatch bus-swatch--data" aria-hidden="true" />
            <span>DATA</span>
          </span>
          <span className="bus-legend-item">
            <span className="bus-swatch bus-swatch--ctrl" aria-hidden="true" />
            <span>CTRL</span>
          </span>
        </div>
      </div>

      <div className="datapath-canvas">
        <svg
          className="datapath-svg"
          viewBox="0 0 880 556"
          role="group"
          aria-label="Diagrama interactivo del camino de datos de la CPU OCUNS"
        >
          {/* Machined board perimeter & mounting screws */}
          <rect
            x="4"
            y="4"
            width="872"
            height="548"
            rx="2"
            fill="#10141a"
            stroke="#27303d"
            strokeWidth="1.25"
          />
          <CornerScrew cx={16} cy={16} />
          <CornerScrew cx={864} cy={16} />
          <CornerScrew cx={16} cy={540} />
          <CornerScrew cx={864} cy={540} />

          {/* ===================== ADDRESS BUS (PHOSPHOR AMBER) ===================== */}
          <g
            data-testid="ocuns-bus-address"
            data-active={addrActive ? 'true' : 'false'}
            data-motion={addrActive ? (animatePulses ? 'pulse' : 'static') : 'idle'}
          >
            <text x="32" y="34" className="dp-sublabel" fill={addrActive ? '#ffcb6b' : '#8d9cb0'}>
              BUS DIRECCIONES (8b)
            </text>
            <text
              x="744"
              y="34"
              className="dp-sublabel"
              fill={addrActive ? '#ffcb6b' : '#6c7a8e'}
            >
              {addrVal !== null ? `0x${hex2(addrVal)}` : 'INACTIVO'}
            </text>

            {/* Vertical taps */}
            <path
              d="M 112 38 L 112 66 M 404 38 L 404 66 M 732 38 L 732 66 M 796 38 L 796 314"
              stroke={addrActive ? '#f5a623' : '#5e4112'}
              className={addrActive ? 'dp-bus-tap dp-bus-tap--lit' : 'dp-bus-tap'}
            />
            <path
              d={ADDR_BUS_PATH}
              className={
                addrActive
                  ? 'dp-bus-path dp-bus-path--addr dp-bus-path--lit'
                  : 'dp-bus-path dp-bus-path--addr'
              }
            />
            {addrPulse && addrPulseMeta ? (
              <circle
                key={`addr-${stepSeq}`}
                cx="0"
                cy="0"
                r="5.5"
                data-direction={addrPulseMeta.direction}
                data-pulse-from={addrPulseMeta.fromX}
                data-pulse-to={addrPulseMeta.toX}
                className={
                  addrPulse.local
                    ? 'dp-bus-pulse dp-bus-pulse--addr dp-bus-pulse--local'
                    : 'dp-bus-pulse dp-bus-pulse--addr'
                }
                style={{
                  offsetPath: `path('${addrPulse.path}')`,
                  ['--dp-pulse-ms' as string]: `${pulseDurationMs}ms`,
                }}
              />
            ) : null}
          </g>

          {/* ===================== DATA BUS (CYAN) ===================== */}
          <g
            data-testid="ocuns-bus-data"
            data-active={dataActive ? 'true' : 'false'}
            data-motion={dataActive ? (animatePulses ? 'pulse' : 'static') : 'idle'}
          >
            <text x="32" y="278" className="dp-sublabel" fill={dataActive ? '#7ee8fa' : '#8d9cb0'}>
              BUS DE DATOS (8b)
            </text>
            <text
              x="744"
              y="278"
              className="dp-sublabel"
              fill={dataActive ? '#7ee8fa' : '#6c7a8e'}
            >
              {dataVal !== null ? `0x${hex2(dataVal)}` : 'INACTIVO'}
            </text>

            {/* Vertical taps connecting IR/ALU/RAM/REGS/IO */}
            <path
              d="M 112 258 L 112 286 M 320 258 L 320 286 M 410 286 L 410 314 M 692 258 L 692 286 M 692 286 L 692 314"
              stroke={dataActive ? '#22d3ee' : '#114b57'}
              className={dataActive ? 'dp-bus-tap dp-bus-tap--lit' : 'dp-bus-tap'}
            />
            <path
              d={DATA_BUS_PATH}
              className={
                dataActive
                  ? 'dp-bus-path dp-bus-path--data dp-bus-path--lit'
                  : 'dp-bus-path dp-bus-path--data'
              }
            />
            {dataPulse && dataPulseMeta ? (
              <circle
                key={`data-${stepSeq}`}
                cx="0"
                cy="0"
                r="5.5"
                data-direction={dataPulseMeta.direction}
                data-pulse-from={dataPulseMeta.fromX}
                data-pulse-to={dataPulseMeta.toX}
                className={
                  dataPulse.local
                    ? 'dp-bus-pulse dp-bus-pulse--data dp-bus-pulse--local'
                    : 'dp-bus-pulse dp-bus-pulse--data'
                }
                style={{
                  offsetPath: `path('${dataPulse.path}')`,
                  ['--dp-pulse-ms' as string]: `${pulseDurationMs}ms`,
                }}
              />
            ) : null}
          </g>

          {/* ===================== CONTROL BUS (MAGENTA) ===================== */}
          <g
            data-testid="ocuns-bus-control"
            data-active={ctrlActive ? 'true' : 'false'}
            data-motion={ctrlActive ? (animatePulses ? 'pulse' : 'static') : 'idle'}
          >
            <text x="32" y="542" className="dp-sublabel" fill={ctrlActive ? '#f77ebc' : '#8d9cb0'}>
              BUS DE CONTROL
            </text>
            <text
              x="744"
              y="542"
              className="dp-sublabel"
              fill={ctrlActive ? '#f77ebc' : '#6c7a8e'}
            >
              {ctrlActive ? `${trace?.controlSignals.length ?? 0} SEÑALES` : 'INACTIVO'}
            </text>

            {/* Vertical taps from Control Unit across bottom rail */}
            <path
              d="M 120 492 L 120 524 M 410 492 L 410 524 M 732 492 L 732 524"
              stroke={ctrlActive ? '#ec4899' : '#5a1c3c'}
              className={ctrlActive ? 'dp-bus-tap dp-bus-tap--lit' : 'dp-bus-tap'}
            />
            <path
              d={CTRL_BUS_PATH}
              className={
                ctrlActive
                  ? 'dp-bus-path dp-bus-path--ctrl dp-bus-path--lit'
                  : 'dp-bus-path dp-bus-path--ctrl'
              }
            />
            {ctrlPulse && ctrlPulseMeta ? (
              <circle
                key={`ctrl-${stepSeq}`}
                cx="0"
                cy="0"
                r="5"
                data-direction={ctrlPulseMeta.direction}
                data-pulse-from={ctrlPulseMeta.fromX}
                data-pulse-to={ctrlPulseMeta.toX}
                className={
                  ctrlPulse.local
                    ? 'dp-bus-pulse dp-bus-pulse--ctrl dp-bus-pulse--local'
                    : 'dp-bus-pulse dp-bus-pulse--ctrl'
                }
                style={{
                  offsetPath: `path('${ctrlPulse.path}')`,
                  ['--dp-pulse-ms' as string]: `${pulseDurationMs}ms`,
                }}
              />
            ) : null}
          </g>

          {/* ===================== BLOCK 1: PC ===================== */}
          <g
            data-testid="ocuns-datapath-pc"
            role="button"
            aria-label={`Contador de programa PC: 0x${hex2(state.pc)}`}
            className={pcLit ? 'dp-block dp-block--active-addr' : 'dp-block'}
            {...bindBlockFocus('PC')}
          >
            <rect x="24" y="66" width="176" height="94" rx="2" className="dp-block__frame" />
            <text x="36" y="84" className="dp-title">
              PC · PROGRAMA
            </text>
            <circle
              cx="186"
              cy="80"
              r="3.5"
              fill={pcLit ? '#f5a623' : '#2d3748'}
            />
            <rect x="36" y="94" width="152" height="40" rx="2" className="dp-socket" />
            <text
              x="112"
              y="122"
              textAnchor="middle"
              className="dp-value"
              fontSize="24"
              fontWeight="700"
              fill={pcLit ? '#ffcb6b' : '#f5a623'}
            >
              {`0x${hex2(state.pc)}`}
            </text>
            <text x="36" y="150" className="dp-sublabel">
              {`DEC ${state.pc} · NEXT 0x${hex2(state.pc + 2)}`}
            </text>
          </g>

          {/* ===================== BUS VALUE BADGE SOCKET ===================== */}
          <g aria-label={`Valor en bus: ${busValueText}`}>
            <rect
              x="24"
              y="182"
              width="176"
              height="76"
              rx="2"
              fill="#12161c"
              stroke="#2a3444"
              strokeWidth="1"
            />
            <text x="36" y="200" className="dp-title">
              VALOR EN BUS
            </text>
            <rect x="36" y="210" width="152" height="36" rx="2" className="dp-socket" />
            <text
              data-testid="ocuns-bus-value"
              x="112"
              y="235"
              textAnchor="middle"
              className="dp-value"
              fontSize="18"
              fontWeight="700"
              fill={dataActive ? '#7ee8fa' : addrActive ? '#ffcb6b' : '#a8b5c7'}
            >
              {busValueText}
            </text>
          </g>

          {/* ===================== BLOCK 2: IR (4 NIBBLE CELLS) ===================== */}
          <g
            data-testid="ocuns-datapath-ir"
            role="button"
            aria-label={`Registro de instrucción IR: 0x${hex4(state.ir)}, mnemónico ${irMnemonic}`}
            className={irLit ? 'dp-block dp-block--active-data' : 'dp-block'}
            {...bindBlockFocus('IR')}
          >
            <rect x="224" y="66" width="360" height="94" rx="2" className="dp-block__frame" />
            <text x="236" y="84" className="dp-title">
              IR · INSTRUCCIÓN (16-BIT)
            </text>
            <text x="572" y="84" textAnchor="end" className="dp-sublabel" fill="#7ee8fa">
              {`0x${hex4(state.ir)} · ${irMnemonic.toUpperCase()}`}
            </text>

            {/* 4 nibble sockets: OP | D | S | T/ADDR */}
            {[
              { x: 236, label: 'OP', val: hex1(opNib), accent: '#f77ebc' },
              { x: 322, label: 'D', val: hex1(dNib), accent: '#7ee8fa' },
              { x: 408, label: 'S', val: hex1(sNib), accent: '#7ee8fa' },
              { x: 494, label: 'T/ADDR', val: hex1(tNib), accent: '#ffcb6b' },
            ].map((cell) => (
              <g key={cell.label}>
                <rect x={cell.x} y="94" width="78" height="44" rx="2" className="dp-socket" />
                <text x={cell.x + 39} y="107" textAnchor="middle" className="dp-sublabel">
                  {cell.label}
                </text>
                <text
                  x={cell.x + 39}
                  y="130"
                  textAnchor="middle"
                  className="dp-value"
                  fontSize="19"
                  fontWeight="700"
                  fill={cell.accent}
                >
                  {cell.val}
                </text>
              </g>
            ))}

            <text x="236" y="152" className="dp-sublabel">
              {`Rd=R${hex1(dNib)}  Rs=R${hex1(sNib)}  Rt=R${hex1(tNib)}  ADDR=0x${hex2(addrByte)}`}
            </text>
          </g>

          {/* ===================== BLOCK 3: ALU ===================== */}
          <g
            data-testid="ocuns-datapath-alu"
            role="button"
            aria-label={`Unidad aritmético-lógica ALU: operación ${trace?.aluOp ?? 'inactiva'}`}
            className={aluLit ? 'dp-block dp-block--active-data' : 'dp-block'}
            {...bindBlockFocus('ALU')}
          >
            <rect x="224" y="182" width="360" height="76" rx="2" className="dp-block__frame" />
            <text x="236" y="200" className="dp-title">
              ALU · ARITMÉTICA Y DIRECCIÓN EFECTIVA
            </text>
            <circle
              cx="570"
              cy="196"
              r="3.5"
              fill={aluLit ? '#22d3ee' : '#2d3748'}
            />

            <rect x="236" y="210" width="110" height="36" rx="2" className="dp-socket" />
            <text
              x="291"
              y="233"
              textAnchor="middle"
              className="dp-value"
              fontSize="14"
              fontWeight="700"
              fill={aluLit ? '#7ee8fa' : '#7b8a9e'}
            >
              {trace?.aluOp ?? 'INACTIVA'}
            </text>

            <rect x="356" y="210" width="216" height="36" rx="2" className="dp-socket" />
            <text
              x="366"
              y="225"
              className="dp-sublabel"
              fill="#8d9cb0"
            >
              OPERANDOS / SALIDA
            </text>
            <text
              x="366"
              y="240"
              className="dp-value"
              fontSize="11"
              fill={aluLit ? '#eef2f7' : '#6c7a8e'}
            >
              {aluLit && trace
                ? trace.detail.slice(0, 30)
                : '8-bit CA2 · wrap-around'}
            </text>
          </g>

          {/* ===================== BLOCK 4: RAM (256B) ===================== */}
          <g
            data-testid="ocuns-datapath-ram"
            role="button"
            aria-label={`Memoria RAM de 256 bytes, dirección en bus ${trace?.addressBus !== null && trace?.addressBus !== undefined ? `0x${hex2(trace.addressBus)}` : 'inactiva'}`}
            className={ramLit ? 'dp-block dp-block--active-addr' : 'dp-block'}
            {...bindBlockFocus('RAM')}
          >
            <rect x="608" y="66" width="248" height="192" rx="2" className="dp-block__frame" />
            <text x="620" y="84" className="dp-title">
              RAM · 256 BYTES
            </text>
            <circle
              cx="842"
              cy="80"
              r="3.5"
              fill={ramLit ? '#f5a623' : '#2d3748'}
            />

            {/* Bus address & data sockets inside RAM */}
            <rect x="620" y="96" width="108" height="44" rx="2" className="dp-socket" />
            <text x="628" y="110" className="dp-sublabel">
              ADDR
            </text>
            <text
              x="674"
              y="131"
              textAnchor="middle"
              className="dp-value"
              fontSize="15"
              fontWeight="700"
              fill={addrActive ? '#ffcb6b' : '#6c7a8e'}
            >
              {addrVal !== null ? `0x${hex2(addrVal)}` : '——'}
            </text>

            <rect x="736" y="96" width="108" height="44" rx="2" className="dp-socket" />
            <text x="744" y="110" className="dp-sublabel">
              DATA
            </text>
            <text
              x="790"
              y="131"
              textAnchor="middle"
              className="dp-value"
              fontSize="15"
              fontWeight="700"
              fill={dataActive ? '#7ee8fa' : '#6c7a8e'}
            >
              {dataVal !== null ? `0x${hex2(dataVal)}` : '——'}
            </text>

            {/* Live window around PC */}
            <text x="620" y="160" className="dp-sublabel">
              VENTANA EN PC
            </text>
            {ramPreview.map((entry, idx) => {
              const cellX = 620 + idx * 57;
              return (
                <g key={entry.addr}>
                  <rect
                    x={cellX}
                    y="168"
                    width="52"
                    height="46"
                    rx="2"
                    className="dp-socket"
                    stroke={idx < 2 ? '#f5a623' : '#283242'}
                  />
                  <text
                    x={cellX + 26}
                    y="182"
                    textAnchor="middle"
                    className="dp-sublabel"
                    fill={idx < 2 ? '#ffcb6b' : '#8d9cb0'}
                  >
                    {hex2(entry.addr)}
                  </text>
                  <text
                    x={cellX + 26}
                    y="204"
                    textAnchor="middle"
                    className="dp-value"
                    fontSize="13"
                    fontWeight="700"
                  >
                    {hex2(entry.val)}
                  </text>
                </g>
              );
            })}

            <text x="620" y="242" className="dp-sublabel">
              0x00..0xFF · Little-endian
            </text>
          </g>

          {/* ===================== BLOCK 5: CONTROL UNIT ===================== */}
          <g
            data-testid="ocuns-datapath-control"
            role="button"
            aria-label={`Unidad de control, señales activas: ${visibleSignals.length > 0 ? visibleSignals.join(', ') : 'ninguna'}`}
            className={ctrlLit ? 'dp-block dp-block--active-ctrl' : 'dp-block'}
            {...bindBlockFocus('CONTROL')}
          >
            <rect x="24" y="314" width="192" height="178" rx="2" className="dp-block__frame" />
            <text x="36" y="332" className="dp-title">
              UNIDAD DE CONTROL
            </text>
            <circle
              cx="202"
              cy="328"
              r="3.5"
              fill={ctrlLit ? '#ec4899' : '#2d3748'}
            />

            <rect x="36" y="344" width="168" height="136" rx="2" className="dp-socket" />
            {visibleSignals.length === 0 ? (
              <text
                x="120"
                y="416"
                textAnchor="middle"
                className="dp-sublabel"
                fill="#7b8a9e"
              >
                SIN SEÑALES ACTIVAS
              </text>
            ) : (
              visibleSignals.map((sig, idx) => {
                const rowY = 354 + idx * 21;
                return (
                  <g key={`${sig}-${idx}`}>
                    <rect
                      x="44"
                      y={rowY}
                      width="152"
                      height="17"
                      rx="1"
                      fill="#2b1323"
                      stroke="#ec4899"
                      strokeWidth="0.9"
                    />
                    <text
                      x="52"
                      y={rowY + 12}
                      className="dp-value"
                      fontSize="10"
                      fontWeight="700"
                      fill="#f77ebc"
                    >
                      {sig}
                    </text>
                  </g>
                );
              })
            )}
          </g>

          {/* ===================== BLOCK 6: REGISTER FILE (R0..RF) ===================== */}
          <g
            data-testid="ocuns-datapath-regs"
            role="button"
            aria-label="Banco de 16 registros R0 a RF; RF está cableado a cero (ZERO-WIRED)"
            className={regsLit ? 'dp-block dp-block--active-data' : 'dp-block'}
            {...bindBlockFocus('REGS')}
          >
            <rect x="236" y="314" width="348" height="178" rx="2" className="dp-block__frame" />
            <text x="248" y="332" className="dp-title">
              BANCO DE REGISTROS (R0–RF)
            </text>
            <circle
              cx="570"
              cy="328"
              r="3.5"
              fill={regsLit ? '#22d3ee' : '#2d3748'}
            />

            {Array.from({ length: 16 }, (_, idx) => {
              const col = idx % 4;
              const row = Math.floor(idx / 4);
              const cellX = 248 + col * 82;
              const cellY = 344 + row * 34;
              const isRf = idx === 15;
              const val = isRf ? 0 : state.regs[idx] ?? 0;
              return (
                <g key={idx}>
                  <rect
                    x={cellX}
                    y={cellY}
                    width="76"
                    height="29"
                    rx="1.5"
                    className="dp-socket"
                    stroke={isRf ? '#5e4112' : '#283242'}
                  />
                  <text
                    x={cellX + 6}
                    y={cellY + 13}
                    className="dp-sublabel"
                    fill={isRf ? '#ffcb6b' : '#8d9cb0'}
                  >
                    {`R${hex1(idx)}`}
                  </text>
                  <text
                    x={cellX + 70}
                    y={cellY + 13}
                    textAnchor="end"
                    className="dp-value"
                    fontSize="11.5"
                    fontWeight="700"
                    fill={isRf ? '#ffcb6b' : val !== 0 ? '#7ee8fa' : '#cbd5e1'}
                  >
                    {hex2(val)}
                  </text>
                  {isRf ? (
                    <text
                      x={cellX + 38}
                      y={cellY + 25}
                      textAnchor="middle"
                      className="dp-value"
                      fontSize="7.8"
                      fontWeight="700"
                      fill="#f5a623"
                    >
                      ZERO-WIRED
                    </text>
                  ) : (
                    <text
                      x={cellX + 6}
                      y={cellY + 25}
                      className="dp-sublabel"
                      fontSize="8"
                      fill="#657386"
                    >
                      {`u${val}`}
                    </text>
                  )}
                </g>
              );
            })}
          </g>

          {/* ===================== BLOCK 7: I/O PORT ===================== */}
          <g
            data-testid="ocuns-datapath-io"
            role="button"
            aria-label={`Puerto de entrada y salida mapeado en ${state.ioPort !== null ? `0x${hex2(state.ioPort)}` : 'desactivado'}`}
            className={ioLit ? 'dp-block dp-block--active-ctrl' : 'dp-block'}
            {...bindBlockFocus('IO')}
          >
            <rect x="608" y="314" width="248" height="178" rx="2" className="dp-block__frame" />
            <text x="620" y="332" className="dp-title">
              PUERTO E/S (TRAP)
            </text>
            <circle
              cx="842"
              cy="328"
              r="3.5"
              fill={ioLit ? '#ec4899' : state.ioPort !== null ? '#34d399' : '#475569'}
            />

            <rect x="620" y="344" width="224" height="52" rx="2" className="dp-socket" />
            <text x="630" y="361" className="dp-sublabel">
              DIRECCIÓN MAPEADA
            </text>
            <text
              x="732"
              y="386"
              textAnchor="middle"
              className="dp-value"
              fontSize="20"
              fontWeight="700"
              fill={state.ioPort !== null ? '#ffcb6b' : '#7b8a9e'}
            >
              {state.ioPort !== null ? `0x${hex2(state.ioPort)}` : 'OFF'}
            </text>

            <rect x="620" y="408" width="224" height="72" rx="2" className="dp-socket" />
            <text x="630" y="425" className="dp-sublabel">
              ESTADO DEL TRAP
            </text>
            <text
              x="630"
              y="447"
              className="dp-value"
              fontSize="13"
              fontWeight="700"
              fill={ioLit ? '#f77ebc' : '#a8b5c7'}
            >
              {ioStateLabel}
            </text>
            <text x="630" y="468" className="dp-sublabel">
              {ioLit && dataVal !== null
                ? `BYTE: 0x${hex2(dataVal)}`
                : 'load / store al puerto'}
            </text>
          </g>
        </svg>
      </div>

      {/* Didactic tooltip & trace bar */}
      <div className="datapath-tooltip-bar">
        <span
          data-testid="ocuns-datapath-tooltip"
          className="datapath-tooltip-text"
          role="status"
          aria-live="polite"
        >
          {activeTooltipText}
        </span>
        <span className="etched-label">
          {animatePulses ? 'PULSO ACTIVO' : 'RESALTADO ESTÁTICO'}
        </span>
      </div>
    </div>
  );
}
