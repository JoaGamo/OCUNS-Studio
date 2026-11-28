import { useState } from 'react';
import { assemble } from './assembler/assembler';
import type { AssemblyResult, Diagnostic } from './assembler/assembler';
import { Cpu, PHASE_LABELS } from './core/cpu';
import type { CpuState, MicroStepTrace } from './core/types';
import { PRESETS } from './presets';
import ControlBar from './ui/ControlBar';
import Datapath from './ui/Datapath';
import { useCpuClock } from './hooks/useCpuClock';
import type { ClockRate } from './hooks/useCpuClock';

interface EditorPlaceholderProps {
  source: string;
  onChangeSource: (next: string) => void;
  diagnostics: readonly Diagnostic[];
  currentLine: number | null;
}

function EditorPlaceholder({
  source,
  onChangeSource,
  diagnostics,
  currentLine,
}: EditorPlaceholderProps) {
  const lines = source.split(/\r?\n/);

  return (
    <section
      id="placeholder-editor"
      className="bench-panel"
      aria-label="Editor de ensamblador OCUNS"
    >
      <div className="bench-panel__header brushed-surface">
        <h2 className="bench-panel__title">Editor Ensamblador</h2>
        <span className="etched-label">{`${lines.length} líneas`}</span>
      </div>

      <div className="bench-panel__body flex flex-col">
        <div className="placeholder-editor-wrap">
          <div className="placeholder-gutter" aria-hidden="true">
            {lines.map((_, idx) => {
              const lineNum = idx + 1;
              const isCurrent = currentLine === lineNum;
              return (
                <div
                  key={lineNum}
                  className={
                    isCurrent
                      ? 'placeholder-gutter__line placeholder-gutter__line--active'
                      : 'placeholder-gutter__line'
                  }
                >
                  <span>{lineNum}</span>
                </div>
              );
            })}
          </div>
          <textarea
            aria-label="Código fuente en ensamblador OCUNS"
            className="placeholder-textarea"
            spellCheck={false}
            value={source}
            onChange={(e) => onChangeSource(e.target.value)}
          />
        </div>

        {diagnostics.length > 0 ? (
          <div className="placeholder-diagnostics" role="alert">
            <div className="etched-label mb-1" style={{ color: '#fca5a5' }}>
              Diagnósticos de ensamblado ({diagnostics.length})
            </div>
            <ul className="m-0 list-none p-0 space-y-1">
              {diagnostics.map((diag, idx) => (
                <li key={`${diag.line}-${diag.column}-${idx}`}>
                  {`${diag.line}:${diag.column} — ${diag.message}`}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}

interface InspectorPlaceholderProps {
  state: CpuState;
}

function InspectorPlaceholder({ state }: InspectorPlaceholderProps) {
  const hex2 = (n: number) => (n & 0xff).toString(16).toUpperCase().padStart(2, '0');

  return (
    <section
      id="placeholder-inspector"
      className="bench-panel"
      aria-label="Inspector de registros y memoria RAM"
    >
      <div className="bench-panel__header brushed-surface">
        <h2 className="bench-panel__title">Registros y RAM</h2>
        <span className="etched-label mono-num">{`PC 0x${hex2(state.pc)}`}</span>
      </div>

      <div className="bench-panel__body space-y-3">
        <div>
          <div className="etched-label mb-1.5">Banco de Registros (Módulo T-07)</div>
          <div className="grid grid-cols-4 gap-1">
            {Array.from({ length: 16 }, (_, idx) => {
              const name = `R${idx.toString(16).toUpperCase()}`;
              const val = idx === 15 ? 0 : state.regs[idx] ?? 0;
              return (
                <div
                  key={name}
                  className="socket-readout flex items-center justify-between px-2 py-1 text-xs"
                >
                  <span style={{ color: idx === 15 ? 'var(--bus-addr)' : 'var(--ink-etched)' }}>
                    {name}
                  </span>
                  <span>{hex2(val)}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div>
          <div className="etched-label mb-1.5">Memoria RAM 16×16 (Módulo T-07)</div>
          <div className="socket-readout p-2 text-xs" style={{ color: 'var(--ink-secondary)' }}>
            Espacio reservado para la grilla interactiva de 256 bytes (0x00–0xFF).
          </div>
        </div>
      </div>
    </section>
  );
}

interface ConsolePlaceholderProps {
  state: CpuState;
  outputCount: number;
  warningCount: number;
}

function ConsolePlaceholder({
  state,
  outputCount,
  warningCount,
}: ConsolePlaceholderProps) {
  const portLabel =
    state.ioPort !== null
      ? `0x${(state.ioPort & 0xff).toString(16).toUpperCase().padStart(2, '0')}`
      : 'off';

  return (
    <section
      id="placeholder-console"
      className="bench-console"
      aria-label="Consola de entrada y salida"
    >
      <div className="bench-panel__header brushed-surface">
        <h2 className="bench-panel__title">Consola de E/S (Traps)</h2>
        <div className="flex items-center gap-4 text-xs mono-num" style={{ color: 'var(--ink-secondary)' }}>
          <span>{`PUERTO: ${portLabel}`}</span>
          <span>{`SALIDAS: ${outputCount}`}</span>
          <span>{`AVISOS: ${warningCount}`}</span>
        </div>
      </div>
      <div className="px-3 py-2 text-xs" style={{ color: 'var(--ink-etched)' }}>
        Terminal de E/S mapeada en memoria (Módulo T-07). Estado de máquina: {state.status}.
      </div>
    </section>
  );
}

interface InitialMachine {
  cpu: Cpu;
  assemblyResult: AssemblyResult;
  state: CpuState;
}

function createInitialMachine(): InitialMachine {
  const firstPreset = PRESETS[0];
  const cpu = new Cpu({ ioPort: firstPreset.ioPort });
  const assemblyResult = assemble(firstPreset.source);
  if (assemblyResult.ok) {
    const origin = assemblyResult.symbols.get('ORD') ?? 0;
    cpu.loadImage(assemblyResult.image, origin);
  }
  return {
    cpu,
    assemblyResult,
    state: cpu.getState(),
  };
}

export default function App() {
  const [initial] = useState<InitialMachine>(createInitialMachine);
  const [cpu] = useState<Cpu>(() => initial.cpu);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(PRESETS[0].id);
  const [source, setSource] = useState<string>(PRESETS[0].source);
  const [assemblyResult, setAssemblyResult] = useState<AssemblyResult>(
    initial.assemblyResult,
  );
  const [cpuState, setCpuState] = useState<CpuState>(initial.state);
  const [trace, setTrace] = useState<MicroStepTrace | null>(null);
  const [canStepBack, setCanStepBack] = useState<boolean>(false);
  const [running, setRunning] = useState<boolean>(false);
  const [clockHz, setClockHz] = useState<ClockRate>(5);
  const [stepSeq, setStepSeq] = useState<number>(0);

  const syncFromCpu = (nextTrace: MicroStepTrace | null) => {
    const nextState = cpu.getState();
    setCpuState(nextState);
    setTrace(nextTrace);
    setCanStepBack(cpu.getHistoryLength() > 0);
    setStepSeq((prev) => prev + 1);
    return nextState;
  };

  const handleAssemble = () => {
    cpu.pause();
    setRunning(false);
    const result = assemble(source);
    setAssemblyResult(result);
    if (result.ok) {
      const origin = result.symbols.get('ORD') ?? 0;
      cpu.loadImage(result.image, origin);
      syncFromCpu(null);
    }
  };

  const handleSelectPreset = (presetId: string) => {
    const chosen = PRESETS.find((item) => item.id === presetId);
    if (!chosen) return;
    cpu.pause();
    setRunning(false);
    setSelectedPresetId(chosen.id);
    setSource(chosen.source);
    cpu.setIoPort(chosen.ioPort);
    setCpuState(cpu.getState());
  };

  const handleReset = () => {
    cpu.pause();
    setRunning(false);
    cpu.reset();
    syncFromCpu(null);
  };

  const handleStepMicro = (): boolean => {
    const stepTrace = cpu.stepMicro();
    const nextState = syncFromCpu(stepTrace);
    if (nextState.status !== 'RUNNING') {
      cpu.pause();
      setRunning(false);
      return false;
    }
    return true;
  };

  const handleStepInst = () => {
    const traces = cpu.stepInstruction();
    const lastTrace = traces.length > 0 ? traces[traces.length - 1] : null;
    const nextState = syncFromCpu(lastTrace);
    if (nextState.status !== 'RUNNING') {
      cpu.pause();
      setRunning(false);
    }
  };

  const handleStepBackMicro = () => {
    cpu.pause();
    setRunning(false);
    if (cpu.stepBackMicro()) {
      syncFromCpu(null);
    }
  };

  const handleStepBackInst = () => {
    cpu.pause();
    setRunning(false);
    if (cpu.stepBackInstruction()) {
      syncFromCpu(null);
    }
  };

  const handleToggleRun = () => {
    if (running) {
      cpu.pause();
      setRunning(false);
      return;
    }
    if (cpuState.status === 'HALTED' || cpuState.status === 'ERROR') {
      return;
    }
    if (clockHz === 'instant') {
      cpu.run('instant');
      syncFromCpu(null);
      setRunning(false);
      return;
    }
    cpu.run(clockHz);
    setRunning(true);
  };

  const handleChangeClockHz = (nextHz: ClockRate) => {
    setClockHz(nextHz);
    if (running && nextHz === 'instant') {
      cpu.run('instant');
      syncFromCpu(null);
      setRunning(false);
    }
  };

  const handleChangeIoPort = (port: number | null) => {
    cpu.setIoPort(port);
    setCpuState(cpu.getState());
  };

  useCpuClock(running, clockHz, handleStepMicro);

  const currentLine = assemblyResult.addressToLine.get(cpuState.pc) ?? null;

  return (
    <div data-testid="ocuns-app" className="bench-shell">
      <ControlBar
        presets={PRESETS}
        selectedPresetId={selectedPresetId}
        onSelectPreset={handleSelectPreset}
        onAssemble={handleAssemble}
        onReset={handleReset}
        onStepBackMicro={handleStepBackMicro}
        onStepBackInst={handleStepBackInst}
        onStepMicro={handleStepMicro}
        onStepInst={handleStepInst}
        onToggleRun={handleToggleRun}
        running={running}
        canStepBack={canStepBack}
        clockHz={clockHz}
        onChangeClockHz={handleChangeClockHz}
        phase={cpuState.phase}
        phaseLabel={PHASE_LABELS[cpuState.phase]}
        cycles={cpuState.cycles}
        status={cpuState.status}
        ioPort={cpuState.ioPort}
        onChangeIoPort={handleChangeIoPort}
      />

      <main className="bench-workspace">
        <EditorPlaceholder
          source={source}
          onChangeSource={setSource}
          diagnostics={assemblyResult.diagnostics}
          currentLine={currentLine}
        />

        <section className="bench-panel" aria-label="Camino de datos de la CPU">
          <Datapath
            state={cpuState}
            trace={trace}
            clockHz={clockHz}
            running={running}
            stepSeq={stepSeq}
          />
        </section>

        <InspectorPlaceholder state={cpuState} />
      </main>

      <ConsolePlaceholder
        state={cpuState}
        outputCount={cpu.getOutputs().length}
        warningCount={cpu.getWarnings().length}
      />
    </div>
  );
}
