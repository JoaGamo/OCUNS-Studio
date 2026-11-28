import { useState } from 'react';
import { assemble } from './assembler/assembler';
import type { AssemblyResult } from './assembler/assembler';
import { MAX_RELOCATION_BASE, relocate } from './assembler/relocator';
import type { RelocationDiff } from './assembler/relocator';
import { Cpu, PHASE_LABELS } from './core/cpu';
import { RAM_SIZE, ZERO_REG, formatHex8, wrap8 } from './core/isa';
import type { CpuState, MicroStepTrace } from './core/types';
import { useCpuClock } from './hooks/useCpuClock';
import type { ClockRate } from './hooks/useCpuClock';
import { useOcunsGuide } from './hooks/useOcunsGuide';
import { PRESETS } from './presets';
import ControlBar from './ui/ControlBar';
import Datapath from './ui/Datapath';
import Editor from './ui/Editor';
import Footer from './ui/Footer';
import IoConsole from './ui/IoConsole';
import type { IoFormatFlags } from './ui/IoConsole';
import ObjectCode from './ui/ObjectCode';
import RamGrid from './ui/RamGrid';
import Registers from './ui/Registers';
import Relocation from './ui/Relocation';
import Symbols from './ui/Symbols';

function parseUserByte(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;

  const hexPrefixed = /^([+-]?)0[xX]([0-9a-fA-F]+)$/.exec(trimmed);
  if (hexPrefixed) {
    const val = Number.parseInt(hexPrefixed[2], 16);
    if (!Number.isFinite(val)) return null;
    return hexPrefixed[1] === '-' ? -val : val;
  }

  const binPrefixed = /^([+-]?)0[bB]([01]+)$/.exec(trimmed);
  if (binPrefixed) {
    const val = Number.parseInt(binPrefixed[2], 2);
    if (!Number.isFinite(val)) return null;
    return binPrefixed[1] === '-' ? -val : val;
  }

  const decMatch = /^([+-]?)([0-9]+)$/.exec(trimmed);
  if (decMatch) {
    const val = Number.parseInt(decMatch[2], 10);
    if (!Number.isFinite(val)) return null;
    return decMatch[1] === '-' ? -val : val;
  }

  if (/^[0-9a-fA-F]{1,2}$/.test(trimmed) && /[a-fA-F]/.test(trimmed)) {
    const val = Number.parseInt(trimmed, 16);
    if (!Number.isFinite(val)) return null;
    return val;
  }

  return null;
}

function computeProgramOrigin(result: AssemblyResult): number {
  const ordSymbol = result.symbols.get('ORD');
  if (ordSymbol !== undefined) return wrap8(ordSymbol);
  if (result.addressToLine.size === 0) return 0;
  let minAddr = RAM_SIZE;
  for (const addr of result.addressToLine.keys()) {
    if (addr < minAddr) minAddr = addr;
  }
  return minAddr < RAM_SIZE ? wrap8(minAddr) : 0;
}

function computeCodeAddresses(
  source: string,
  result: AssemblyResult,
  loadedBase: number,
): { addresses: Set<number>; maxRawAddress: number } {
  const lines = source.split(/\r?\n/);
  const addresses = new Set<number>();
  let maxRawAddress = -1;

  for (const [addr, lineNum] of result.addressToLine) {
    const rawLine = lines[lineNum - 1] ?? '';
    const codePart = rawLine.split(';')[0] ?? '';
    const afterLabel = codePart.replace(/^\s*(?:[A-Za-z_]\w*\s*:\s*)*/, '').trim();
    const lower = afterLabel.toLowerCase();

    let byteLen = 2;
    if (lower.startsWith('.byte')) {
      const rest = afterLabel.slice(5).trim();
      byteLen = rest.length > 0 ? rest.split(',').length : 1;
    } else if (lower.startsWith('.word')) {
      const rest = afterLabel.slice(5).trim();
      byteLen = (rest.length > 0 ? rest.split(',').length : 1) * 2;
    }

    for (let offset = 0; offset < byteLen; offset++) {
      const rawAddr = addr + offset;
      if (rawAddr > maxRawAddress) maxRawAddress = rawAddr;
      const shifted = rawAddr + loadedBase;
      if (shifted >= 0 && shifted < RAM_SIZE) {
        addresses.add(shifted);
      }
    }
  }

  return { addresses, maxRawAddress };
}

interface InitialMachine {
  cpu: Cpu;
  assemblyResult: AssemblyResult;
  assembledSource: string;
  origin: number;
  state: CpuState;
}

function createInitialMachine(): InitialMachine {
  const firstPreset = PRESETS[0];
  const cpu = new Cpu({ ioPort: firstPreset.ioPort });
  const assemblyResult = assemble(firstPreset.source);
  const origin = assemblyResult.ok ? computeProgramOrigin(assemblyResult) : 0;
  if (assemblyResult.ok) {
    cpu.loadImage(
      origin === 0 ? assemblyResult.image : assemblyResult.image.subarray(origin),
      origin,
    );
  }
  return {
    cpu,
    assemblyResult,
    assembledSource: firstPreset.source,
    origin,
    state: cpu.getState(),
  };
}

const INSTANT_STEP_GUARD = 100_000;

export default function App() {
  const [initial] = useState<InitialMachine>(createInitialMachine);
  const [cpu] = useState<Cpu>(() => initial.cpu);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(PRESETS[0].id);
  const [source, setSource] = useState<string>(PRESETS[0].source);
  const [assembledSource, setAssembledSource] = useState<string>(initial.assembledSource);
  const [assemblyResult, setAssemblyResult] = useState<AssemblyResult>(
    initial.assemblyResult,
  );
  const [programOrigin, setProgramOrigin] = useState<number>(initial.origin);
  const [loadedBase, setLoadedBase] = useState<number>(0);
  const [cpuState, setCpuState] = useState<CpuState>(initial.state);
  const [trace, setTrace] = useState<MicroStepTrace | null>(null);
  const [canStepBack, setCanStepBack] = useState<boolean>(false);
  const [running, setRunning] = useState<boolean>(false);
  const [resumeAfterInput, setResumeAfterInput] = useState<boolean>(false);
  const [clockHz, setClockHz] = useState<ClockRate>(5);
  const [stepSeq, setStepSeq] = useState<number>(0);

  // Editor & inspection state
  const [breakpoints, setBreakpoints] = useState<Set<number>>(() => new Set());
  const [leftTab, setLeftTab] = useState<'object' | 'symbols'>('object');
  const [relocationBase, setRelocationBase] = useState<number>(0);
  const [stackOverlayEnabled, setStackOverlayEnabled] = useState<boolean>(false);
  const [stackReg, setStackReg] = useState<number>(0xe);
  const [rfWarning, setRfWarning] = useState<string | null>(null);

  // I/O Console state
  const [ioInputText, setIoInputText] = useState<string>('');
  const [ioInputError, setIoInputError] = useState<string | null>(null);
  const [ioQueueText, setIoQueueText] = useState<string>('');
  const [ioFormats, setIoFormats] = useState<IoFormatFlags>({
    hex: true,
    unsigned: true,
    signed: true,
    ascii: true,
  });

  const lineForPc = (pcValue: number, baseOffset = loadedBase): number | null => {
    const rawAddr = pcValue - baseOffset;
    if (rawAddr < 0 || rawAddr >= RAM_SIZE) return null;
    return assemblyResult.addressToLine.get(rawAddr) ?? null;
  };

  const syncFromCpu = (nextTrace: MicroStepTrace | null): CpuState => {
    const nextState = cpu.getState();
    setCpuState(nextState);
    setTrace(nextTrace);
    setCanStepBack(cpu.getHistoryLength() > 0);
    setStepSeq((prev) => prev + 1);
    return nextState;
  };

  const runInstantLoop = (baseOffset = loadedBase): CpuState => {
    let lastTrace: MicroStepTrace | null = null;
    for (let i = 0; i < INSTANT_STEP_GUARD; i++) {
      const current = cpu.getState();
      if (
        current.status !== 'RUNNING' &&
        !(current.status === 'WAITING_INPUT' && current.ioQueue.length > 0)
      ) {
        break;
      }
      const traces = cpu.stepInstruction();
      if (traces.length > 0) {
        lastTrace = traces[traces.length - 1];
      }
      const after = cpu.getState();
      if (after.status !== 'RUNNING') break;
      if (after.phase === 'FETCH_LOW') {
        const nextLine = lineForPc(after.pc, baseOffset);
        if (nextLine !== null && breakpoints.has(nextLine)) {
          break;
        }
      }
    }
    cpu.pause();
    const finalState = syncFromCpu(lastTrace);
    setRunning(false);
    setResumeAfterInput(finalState.status === 'WAITING_INPUT');
    return finalState;
  };

  const handleAssemble = () => {
    cpu.pause();
    setRunning(false);
    setResumeAfterInput(false);
    setRfWarning(null);
    const result = assemble(source);
    setAssemblyResult(result);
    if (result.ok) {
      const origin = computeProgramOrigin(result);
      setAssembledSource(source);
      setProgramOrigin(origin);
      setLoadedBase(0);
      setRelocationBase(0);
      cpu.loadImage(
        origin === 0 ? result.image : result.image.subarray(origin),
        origin,
      );
      syncFromCpu(null);
    }
  };

  const handleSelectPreset = (presetId: string) => {
    const chosen = PRESETS.find((item) => item.id === presetId);
    if (!chosen) return;
    cpu.pause();
    setRunning(false);
    setResumeAfterInput(false);
    setSelectedPresetId(chosen.id);
    setSource(chosen.source);
    setBreakpoints(new Set());
    setRelocationBase(0);
    setRfWarning(null);
    cpu.setIoPort(chosen.ioPort);
    cpu.clearQueue();
    setIoQueueText('');
    setCpuState(cpu.getState());
  };

  const handleReset = () => {
    cpu.pause();
    setRunning(false);
    setResumeAfterInput(false);
    setRfWarning(null);
    cpu.reset();
    cpu.clearQueue();
    setIoQueueText('');
    syncFromCpu(null);
  };

  const handleStepMicro = (): boolean => {
    const stepTrace = cpu.stepMicro();
    const nextState = syncFromCpu(stepTrace);
    if (nextState.status !== 'RUNNING') {
      cpu.pause();
      setRunning(false);
      if (nextState.status === 'WAITING_INPUT' && running) {
        setResumeAfterInput(true);
      }
      return false;
    }
    if (nextState.phase === 'FETCH_LOW') {
      const nextLine = lineForPc(nextState.pc);
      if (nextLine !== null && breakpoints.has(nextLine)) {
        cpu.pause();
        setRunning(false);
        return false;
      }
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
      return;
    }
    if (nextState.phase === 'FETCH_LOW') {
      const nextLine = lineForPc(nextState.pc);
      if (nextLine !== null && breakpoints.has(nextLine)) {
        cpu.pause();
        setRunning(false);
      }
    }
  };

  const handleStepBackMicro = () => {
    cpu.pause();
    setRunning(false);
    setResumeAfterInput(false);
    if (cpu.stepBackMicro()) {
      syncFromCpu(null);
    }
  };

  const handleStepBackInst = () => {
    cpu.pause();
    setRunning(false);
    setResumeAfterInput(false);
    if (cpu.stepBackInstruction()) {
      syncFromCpu(null);
    }
  };

  const handleToggleRun = () => {
    if (running) {
      cpu.pause();
      setRunning(false);
      setResumeAfterInput(false);
      return;
    }
    if (cpuState.status === 'HALTED' || cpuState.status === 'ERROR') {
      return;
    }
    if (cpuState.status === 'WAITING_INPUT' && cpuState.ioQueue.length === 0) {
      setResumeAfterInput(true);
      return;
    }
    if (clockHz === 'instant') {
      runInstantLoop();
      return;
    }
    setResumeAfterInput(false);
    cpu.run(clockHz);
    setRunning(true);
  };

  const handleChangeClockHz = (nextHz: ClockRate) => {
    setClockHz(nextHz);
    if (running && nextHz === 'instant') {
      runInstantLoop();
    }
  };

  const handleChangeIoPort = (port: number | null) => {
    cpu.setIoPort(port);
    setCpuState(cpu.getState());
  };

  const handleToggleBreakpoint = (line: number) => {
    setBreakpoints((prev) => {
      const next = new Set(prev);
      if (next.has(line)) {
        next.delete(line);
      } else {
        next.add(line);
      }
      return next;
    });
  };

  const handleEditRegister = (regIndex: number, value: number) => {
    const idx = regIndex & 0xf;
    if (idx === ZERO_REG) {
      setRfWarning(
        `Escritura de ${formatHex8(value, true)} en RF ignorada (ZERO-WIRED).`,
      );
      return;
    }
    setRfWarning(null);
    cpu.setRegister(idx, value);
    setCpuState(cpu.getState());
    setCanStepBack(cpu.getHistoryLength() > 0);
  };

  const handleAttemptRfEdit = (attemptedRaw: string) => {
    const label = attemptedRaw.trim() || '0x00';
    setRfWarning(
      `Escritura en RF (${label}) ignorada: RF está cableado a cero (ZERO-WIRED).`,
    );
  };

  const handleEditRamByte = (address: number, value: number) => {
    cpu.setMemoryByte(address, value);
    setCpuState(cpu.getState());
    setCanStepBack(cpu.getHistoryLength() > 0);
  };

  const handleSubmitIoInput = () => {
    const parsed = parseUserByte(ioInputText);
    if (parsed === null || parsed < -128 || parsed > 255) {
      setIoInputError('Valor inválido. Ingresá 0xHH, 0..255 o -128..127.');
      return;
    }
    setIoInputError(null);

    if (cpuState.status === 'WAITING_INPUT') {
      const accepted = cpu.supplyInput(parsed);
      if (!accepted) {
        setIoInputError('No se pudo entregar el valor a la CPU.');
        return;
      }
      setIoInputText('');

      if (resumeAfterInput) {
        if (clockHz === 'instant') {
          runInstantLoop();
          return;
        }
        syncFromCpu(null);
        setResumeAfterInput(false);
        cpu.run(clockHz);
        setRunning(true);
        return;
      }

      syncFromCpu(null);
    } else {
      cpu.queueInput(wrap8(parsed));
      setIoInputText('');
      setCpuState(cpu.getState());
    }
  };

  const handleChangeIoQueueText = (nextText: string) => {
    setIoQueueText(nextText);
    const parsedValues: number[] = [];

    const parts = nextText
      .split(',')
      .map((token) => token.trim())
      .filter((token) => token.length > 0);

    for (const part of parts) {
      const parsed = parseUserByte(part);
      if (parsed !== null) {
        parsedValues.push(wrap8(parsed));
      }
    }
    cpu.setQueue(parsedValues);
    setCpuState(cpu.getState());
  };

  const handleToggleIoFormat = (key: keyof IoFormatFlags) => {
    setIoFormats((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleApplyRelocation = () => {
    if (!assemblyResult.ok || relocationBase < 0 || relocationBase > MAX_RELOCATION_BASE) {
      return;
    }
    cpu.pause();
    setRunning(false);
    setResumeAfterInput(false);

    const relocated = relocate(
      assemblyResult.image,
      assemblyResult.relocations,
      relocationBase,
    );
    const startOrigin = wrap8(relocationBase + computeProgramOrigin(assemblyResult));
    cpu.loadImage(
      startOrigin === 0 ? relocated.image : relocated.image.subarray(startOrigin),
      startOrigin,
    );
    setLoadedBase(relocationBase);
    setProgramOrigin(startOrigin);
    syncFromCpu(null);
  };

  useCpuClock(running, clockHz, handleStepMicro);
  const { startGuide } = useOcunsGuide();

  // Derived view models (pure, no effects)
  const currentLine = lineForPc(cpuState.pc);
  const { addresses: codeAddresses, maxRawAddress } = computeCodeAddresses(
    assembledSource,
    assemblyResult,
    loadedBase,
  );

  // Relocation preview & overflow check
  let relocationDiff: RelocationDiff[] = [];
  let relocationOverflow: string | null = null;

  if (relocationBase > MAX_RELOCATION_BASE || relocationBase < 0) {
    relocationOverflow = `Base ${formatHex8(relocationBase, true)} fuera de rango permitido [0x00, 0xE0].`;
  } else if (assemblyResult.ok) {
    const preview = relocate(
      assemblyResult.image,
      assemblyResult.relocations,
      relocationBase,
    );
    relocationDiff = preview.diff;

    const refOverflow = preview.diff.find(
      (entry) => entry.address >= RAM_SIZE || entry.from + relocationBase >= RAM_SIZE,
    );
    if (refOverflow) {
      relocationOverflow = `Desbordamiento > 0xFF en referencia '${refOverflow.label}' al relocalizar a ${formatHex8(relocationBase, true)}.`;
    } else if (maxRawAddress >= 0 && maxRawAddress + relocationBase >= RAM_SIZE) {
      relocationOverflow = `Desbordamiento > 0xFF: el programa alcanza ${formatHex8(maxRawAddress, true)} y excede la RAM con base ${formatHex8(relocationBase, true)}.`;
    }
  }

  const assembledInstructionAddresses = [...assemblyResult.addressToLine.keys()];
  const outputs = cpu.getOutputs();
  const warnings = cpu.getWarnings();

  return (
    <div data-testid="ocuns-app" className="bench-shell">
      <ControlBar
        presets={PRESETS}
        selectedPresetId={selectedPresetId}
        onSelectPreset={handleSelectPreset}
        onAssemble={handleAssemble}
        onReset={handleReset}
        onOpenGuide={startGuide}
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
        {/* Left column: Assembly Editor + Object Code / Symbols Tabs */}
        <section className="bench-panel" aria-label="Editor de ensamblador y código objeto">
          <Editor
            source={source}
            onChangeSource={setSource}
            diagnostics={assemblyResult.diagnostics}
            currentLine={currentLine}
            breakpoints={breakpoints}
            onToggleBreakpoint={handleToggleBreakpoint}
          />

          <div
            className="border-t flex flex-col min-h-0"
            style={{ borderColor: 'var(--line-strong)' }}
          >
            <div
              className="flex items-center gap-1 px-2.5 py-1.5 border-b brushed-surface"
              style={{ borderColor: 'var(--line-hairline)' }}
              role="tablist"
              aria-label="Vistas de ensamblado"
            >
              <button
                type="button"
                role="tab"
                data-testid="ocuns-tab-object"
                aria-selected={leftTab === 'object'}
                aria-label="Ver código objeto y desensamblado"
                onClick={() => setLeftTab('object')}
                className="inst-btn"
                style={{
                  minHeight: '26px',
                  padding: '0 10px',
                  borderColor: leftTab === 'object' ? 'var(--bus-addr)' : 'var(--line-hairline)',
                  backgroundColor:
                    leftTab === 'object' ? 'var(--bus-addr-tint)' : 'var(--control-face)',
                  color:
                    leftTab === 'object' ? 'var(--bus-addr-bright)' : 'var(--ink-secondary)',
                }}
              >
                Código Objeto
              </button>

              <button
                type="button"
                role="tab"
                data-testid="ocuns-tab-symbols"
                aria-selected={leftTab === 'symbols'}
                aria-label="Ver tabla de símbolos"
                onClick={() => setLeftTab('symbols')}
                className="inst-btn"
                style={{
                  minHeight: '26px',
                  padding: '0 10px',
                  borderColor: leftTab === 'symbols' ? 'var(--bus-addr)' : 'var(--line-hairline)',
                  backgroundColor:
                    leftTab === 'symbols' ? 'var(--bus-addr-tint)' : 'var(--control-face)',
                  color:
                    leftTab === 'symbols' ? 'var(--bus-addr-bright)' : 'var(--ink-secondary)',
                }}
              >
                {`Símbolos (${assemblyResult.symbols.size})`}
              </button>
            </div>

            <div role="tabpanel">
              {leftTab === 'object' ? (
                <ObjectCode
                  image={cpuState.mem}
                  origin={programOrigin}
                  symbols={assemblyResult.symbols}
                  pc={cpuState.pc}
                  assembledAddresses={assembledInstructionAddresses}
                  loadedBase={loadedBase}
                />
              ) : (
                <Symbols
                  symbols={assemblyResult.symbols}
                  loadedBase={loadedBase}
                />
              )}
            </div>
          </div>
        </section>

        {/* Center column: Datapath Board + Relocation Lab */}
        <section className="bench-panel" aria-label="Camino de datos y laboratorio de relocalización">
          <div className="flex-1 min-h-0">
            <Datapath
              state={cpuState}
              trace={trace}
              clockHz={clockHz}
              running={running}
              stepSeq={stepSeq}
            />
          </div>

          <Relocation
            base={relocationBase}
            onChangeBase={setRelocationBase}
            refs={assemblyResult.relocations}
            diff={relocationDiff}
            overflowWarning={relocationOverflow}
            onApply={handleApplyRelocation}
            canApply={assemblyResult.ok}
          />
        </section>

        {/* Right column: Registers & 16x16 RAM Grid */}
        <section className="bench-panel" aria-label="Inspector de registros y memoria RAM">
          <div className="bench-panel__header brushed-surface">
            <h2 className="bench-panel__title">Registros y RAM</h2>
            <span className="etched-label mono-num">{`PC ${formatHex8(cpuState.pc, true)}`}</span>
          </div>

          <div className="bench-panel__body space-y-4">
            <Registers
              regs={cpuState.regs}
              trace={trace}
              onEditRegister={handleEditRegister}
              rfWarning={rfWarning}
              onAttemptRfEdit={handleAttemptRfEdit}
            />

            <RamGrid
              mem={cpuState.mem}
              pc={cpuState.pc}
              ioPort={cpuState.ioPort}
              codeAddresses={codeAddresses}
              regs={cpuState.regs}
              stackOverlayEnabled={stackOverlayEnabled}
              onToggleStackOverlay={() => setStackOverlayEnabled((prev) => !prev)}
              stackReg={stackReg}
              onChangeStackReg={setStackReg}
              onEditByte={handleEditRamByte}
              lastAccessAddr={trace?.addressBus ?? null}
            />
          </div>
        </section>
      </main>

      <IoConsole
        outputs={outputs}
        status={cpuState.status}
        ioPort={cpuState.ioPort}
        ioQueue={cpuState.ioQueue}
        warnings={warnings}
        inputText={ioInputText}
        onChangeInputText={(next) => {
          setIoInputText(next);
          if (ioInputError !== null) setIoInputError(null);
        }}
        onSubmitInput={handleSubmitIoInput}
        inputError={ioInputError}
        queueText={ioQueueText}
        onChangeQueueText={handleChangeIoQueueText}
        formats={ioFormats}
        onToggleFormat={handleToggleIoFormat}
      />

      <Footer />
    </div>
  );
}
