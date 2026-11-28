import type {
  CpuState,
  CpuStatus,
  DecodedInstruction,
  MicroPhase,
  MicroStepTrace,
} from './types';
import {
  DEFAULT_IO_PORT,
  HLT_ENCODING,
  OPCODES,
  RAM_SIZE,
  REG_COUNT,
  ZERO_REG,
  decodeInstruction,
  signExt4,
  toInt8,
  wrap8,
} from './isa';
import { alu, evalBranch } from './alu';

export interface IoOutput {
  value: number;
  hex: string;
  unsigned: number;
  signed: number;
  ascii: string | null;
  address: number;
}

export interface IoEvent {
  kind: 'input-wait' | 'output' | 'warning' | 'halt';
  text: string;
  value?: number;
}

export const PHASE_LABELS: Record<MicroPhase, string> = {
  FETCH_LOW: 'FETCH_L',
  FETCH_HIGH: 'FETCH_H',
  DECODE: 'DECODE',
  EXECUTE: 'EXEC',
  WRITEBACK: 'WB',
};

type NodeName = 'PC' | 'IR' | 'CONTROL' | 'REGS' | 'ALU' | 'RAM' | 'IO';

interface PendingIoRead {
  readonly kind: 'read';
  readonly register: number;
  readonly address: number;
}

type ExecResult =
  | {
      readonly kind: 'reg';
      readonly reg: number;
      readonly value: number;
      readonly ea: number | null;
      readonly sourceNode: NodeName;
    }
  | {
      readonly kind: 'mem';
      readonly ea: number;
      readonly value: number;
    }
  | {
      readonly kind: 'branch';
      readonly taken: boolean;
      readonly targetPc: number;
    }
  | {
      readonly kind: 'call';
      readonly reg: number;
      readonly retAddr: number;
      readonly targetPc: number;
    }
  | {
      readonly kind: 'jump';
      readonly targetPc: number;
    }
  | {
      readonly kind: 'halt';
    };

interface HistorySnapshot {
  readonly pc: number;
  readonly ir: number;
  readonly regs: Uint8Array;
  readonly mem: Uint8Array;
  readonly phase: MicroPhase;
  readonly status: CpuStatus;
  readonly cycles: number;
  readonly ioPort: number | null;
  readonly ioQueue: readonly number[];
  readonly fetchedLow: number;
  readonly decoded: DecodedInstruction | null;
  readonly execResult: ExecResult | null;
  readonly pendingIo: PendingIoRead | null;
  readonly outputs: readonly IoOutput[];
  readonly warnings: readonly string[];
  readonly events: readonly IoEvent[];
}

const MAX_HISTORY = 2000;
const STEP_INSTRUCTION_GUARD = 64;
const INSTANT_RUN_GUARD = 100_000;

function hex8(n: number): string {
  return `0x${wrap8(n).toString(16).toUpperCase().padStart(2, '0')}`;
}

function hex16(n: number): string {
  return `0x${(n & 0xFFFF).toString(16).toUpperCase().padStart(4, '0')}`;
}

function regName(idx: number): string {
  return `R${(idx & 0xF).toString(16).toUpperCase()}`;
}

function decodeControlSignals(dec: DecodedInstruction): string[] {
  switch (dec.opcode) {
    case OPCODES.add:
    case OPCODES.sub:
    case OPCODES.and:
    case OPCODES.xor:
    case OPCODES.lsh:
    case OPCODES.rsh:
    case OPCODES.inc:
    case OPCODES.dec:
      return ['DECODE', 'ALU_EN', 'REG_WRITE'];
    case OPCODES.load:
      return ['DECODE', 'ALU_EA', 'MEM_READ', 'REG_WRITE'];
    case OPCODES.store:
      return ['DECODE', 'ALU_EA', 'MEM_WRITE'];
    case OPCODES.lda:
      return ['DECODE', 'IMM_OUT', 'REG_WRITE'];
    case OPCODES.jz:
    case OPCODES.jg:
      return ['DECODE', 'ALU_CMP', 'BRANCH'];
    case OPCODES.call:
      return ['DECODE', 'REG_WRITE', 'PC_WRITE'];
    case OPCODES.jmp:
      return ['DECODE', 'PC_WRITE'];
    case OPCODES.hlt:
      return ['DECODE', 'HALT'];
  }
}

function decodeAluOp(dec: DecodedInstruction): string | null {
  switch (dec.opcode) {
    case OPCODES.add:
    case OPCODES.sub:
    case OPCODES.and:
    case OPCODES.xor:
    case OPCODES.lsh:
    case OPCODES.rsh:
    case OPCODES.inc:
    case OPCODES.dec:
      return dec.mnemonic.toUpperCase();
    default:
      return null;
  }
}

export class Cpu {
  private pc = 0;
  private ir = 0;
  private regs = new Uint8Array(REG_COUNT);
  private mem = new Uint8Array(RAM_SIZE);
  private phase: MicroPhase = 'FETCH_LOW';
  private status: CpuStatus = 'RUNNING';
  private cycles = 0;
  private ioPort: number | null;
  private ioQueue: number[] = [];

  private fetchedLow = 0;
  private decoded: DecodedInstruction | null = null;
  private execResult: ExecResult | null = null;
  private pendingIo: PendingIoRead | null = null;

  private lastImage = new Uint8Array(RAM_SIZE);
  private lastOrigin = 0;

  private outputs: IoOutput[] = [];
  private events: IoEvent[] = [];
  private warnings: string[] = [];
  private running = false;

  private readonly historyBuf: Array<HistorySnapshot | undefined> = new Array(MAX_HISTORY);
  private historyHead = 0;
  private historyLen = 0;

  constructor(opts?: { ioPort?: number | null }) {
    if (opts && opts.ioPort !== undefined) {
      this.ioPort = opts.ioPort === null ? null : wrap8(opts.ioPort);
    } else {
      this.ioPort = DEFAULT_IO_PORT;
    }
  }

  getState(): CpuState {
    return {
      pc: this.pc,
      ir: this.ir,
      regs: new Uint8Array(this.regs),
      mem: new Uint8Array(this.mem),
      phase: this.phase,
      status: this.status,
      cycles: this.cycles,
      ioPort: this.ioPort,
      ioQueue: [...this.ioQueue],
    };
  }

  loadImage(bytes: Uint8Array | number[], origin = 0): void {
    const start = wrap8(origin);
    const image = new Uint8Array(RAM_SIZE);
    const count = Math.min(bytes.length, RAM_SIZE - start);
    for (let i = 0; i < count; i++) {
      image[start + i] = wrap8(bytes[i] ?? 0);
    }
    this.lastImage = image;
    this.lastOrigin = start;
    this.reset();
  }

  reset(): void {
    this.mem.set(this.lastImage);
    this.regs.fill(0);
    this.pc = this.lastOrigin;
    this.ir = 0;
    this.cycles = 0;
    this.phase = 'FETCH_LOW';
    this.status = 'RUNNING';
    this.fetchedLow = 0;
    this.decoded = null;
    this.execResult = null;
    this.pendingIo = null;
    this.ioQueue = [];
    this.outputs = [];
    this.events = [];
    this.warnings = [];
    this.running = false;
    this.clearHistory();
  }

  stepMicro(): MicroStepTrace {
    if (this.status === 'HALTED' || this.status === 'ERROR') {
      return this.noopTrace(this.status === 'HALTED' ? 'CPU detenida' : 'Error de CPU');
    }

    if (this.status === 'WAITING_INPUT') {
      if (this.pendingIo === null || this.ioQueue.length === 0) {
        return this.noopTrace('Esperando entrada');
      }
      this.pushHistory(this.captureSnapshot());
      const value = wrap8(this.ioQueue.shift() ?? 0);
      const pending = this.pendingIo;
      this.execResult = {
        kind: 'reg',
        reg: pending.register,
        value,
        ea: pending.address,
        sourceNode: 'IO',
      };
      this.pendingIo = null;
      this.status = 'RUNNING';
      this.phase = 'WRITEBACK';
      return {
        phase: 'EXECUTE',
        addressBus: pending.address,
        dataBus: value,
        controlSignals: ['IO_READ'],
        aluOp: null,
        sourceNode: 'IO',
        targetNode: 'REGS',
        value,
        pc: this.pc,
        ir: this.ir,
        detail: `Lectura de E/S ${hex8(value)} desde ${hex8(pending.address)} -> ${regName(pending.register)}`,
      };
    }

    this.pushHistory(this.captureSnapshot());

    switch (this.phase) {
      case 'FETCH_LOW':
        return this.execFetchLow();
      case 'FETCH_HIGH':
        return this.execFetchHigh();
      case 'DECODE':
        return this.execDecode();
      case 'EXECUTE':
        return this.execExecute();
      case 'WRITEBACK':
        return this.execWriteback();
    }
  }

  stepInstruction(): MicroStepTrace[] {
    const traces: MicroStepTrace[] = [];
    for (let i = 0; i < STEP_INSTRUCTION_GUARD; i++) {
      const trace = this.stepMicro();
      traces.push(trace);
      if (this.phase === 'FETCH_LOW' || this.status !== 'RUNNING') {
        break;
      }
    }
    return traces;
  }

  stepBackMicro(): boolean {
    const snap = this.popHistory();
    if (!snap) return false;
    this.restoreSnapshot(snap);
    return true;
  }

  stepBackInstruction(): boolean {
    if (this.historyLen === 0) return false;
    let target: HistorySnapshot | null = null;
    while (this.historyLen > 0) {
      const snap = this.popHistory();
      if (!snap) break;
      target = snap;
      if (snap.phase === 'FETCH_LOW') break;
    }
    if (!target) return false;
    this.restoreSnapshot(target);
    return true;
  }

  supplyInput(value: number): boolean {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < -128 || value > 255) {
      return false;
    }
    if (this.status !== 'WAITING_INPUT' || this.pendingIo === null) {
      return false;
    }
    this.pushHistory(this.captureSnapshot());
    const byte = wrap8(value);
    const pending = this.pendingIo;
    this.execResult = {
      kind: 'reg',
      reg: pending.register,
      value: byte,
      ea: pending.address,
      sourceNode: 'IO',
    };
    this.pendingIo = null;
    this.phase = 'WRITEBACK';
    this.status = 'RUNNING';
    return true;
  }

  setIoPort(port: number | null): void {
    this.ioPort = port === null ? null : wrap8(port);
  }

  queueInput(value: number): void {
    this.ioQueue.push(wrap8(value));
  }

  clearQueue(): void {
    this.ioQueue = [];
  }

  setQueue(values: readonly number[]): void {
    this.ioQueue = values.map((value) => wrap8(value));
  }

  setRegister(reg: number, value: number): void {
    this.pushHistory(this.captureSnapshot());
    this.writeReg(reg, value);
    this.regs[ZERO_REG] = 0;
  }

  setMemoryByte(address: number, value: number): void {
    this.pushHistory(this.captureSnapshot());
    this.mem[wrap8(address)] = wrap8(value);
  }

  getOutputs(): IoOutput[] {
    return this.outputs.map((item) => ({ ...item }));
  }

  drainEvents(): IoEvent[] {
    const drained = this.events;
    this.events = [];
    return drained;
  }

  getWarnings(): string[] {
    return [...this.warnings];
  }

  getHistoryLength(): number {
    return this.historyLen;
  }

  run(hz?: number | 'instant'): void {
    this.running = true;
    if (hz === 'instant' || (typeof hz === 'number' && hz <= 0)) {
      let instructions = 0;
      while (this.running && this.status === 'RUNNING' && instructions < INSTANT_RUN_GUARD) {
        this.stepInstruction();
        instructions++;
      }
      this.running = false;
    }
  }

  pause(): void {
    this.running = false;
  }

  isRunning(): boolean {
    return this.running;
  }

  private execFetchLow(): MicroStepTrace {
    const addr = this.pc;
    const low = this.readMemByte(addr);
    this.fetchedLow = low;
    this.phase = 'FETCH_HIGH';
    return {
      phase: 'FETCH_LOW',
      addressBus: addr,
      dataBus: low,
      controlSignals: ['MEM_READ', 'PC_OUT'],
      aluOp: null,
      sourceNode: 'RAM',
      targetNode: 'IR',
      value: low,
      pc: this.pc,
      ir: this.ir,
      detail: `Capturar byte bajo ${hex8(low)} desde ${hex8(addr)}`,
    };
  }

  private execFetchHigh(): MicroStepTrace {
    const addr = wrap8(this.pc + 1);
    const high = this.readMemByte(addr);
    this.ir = (this.fetchedLow | (high << 8)) & 0xFFFF;
    this.pc = wrap8(this.pc + 2);
    this.phase = 'DECODE';
    return {
      phase: 'FETCH_HIGH',
      addressBus: addr,
      dataBus: high,
      controlSignals: ['MEM_READ', 'IR_LOAD', 'PC_INC'],
      aluOp: null,
      sourceNode: 'RAM',
      targetNode: 'IR',
      value: this.ir,
      pc: this.pc,
      ir: this.ir,
      detail: `Capturar byte alto ${hex8(high)} desde ${hex8(addr)} -> IR=${hex16(this.ir)}, PC=${hex8(this.pc)}`,
    };
  }

  private execDecode(): MicroStepTrace {
    const dec = decodeInstruction(this.ir);
    this.decoded = dec;
    this.phase = 'EXECUTE';
    return {
      phase: 'DECODE',
      addressBus: null,
      dataBus: null,
      controlSignals: decodeControlSignals(dec),
      aluOp: decodeAluOp(dec),
      sourceNode: 'IR',
      targetNode: 'CONTROL',
      value: dec.opcode,
      pc: this.pc,
      ir: this.ir,
      detail: `Decodificar ${dec.mnemonic} (IR=${hex16(this.ir)}, d=${regName(dec.d)}, s=${regName(dec.s)}, t=${dec.t}, addr=${hex8(dec.addr)})`,
    };
  }

  private execExecute(): MicroStepTrace {
    const dec = this.decoded ?? decodeInstruction(this.ir);
    this.decoded = dec;

    switch (dec.opcode) {
      case OPCODES.add:
      case OPCODES.sub:
      case OPCODES.and:
      case OPCODES.xor:
      case OPCODES.lsh:
      case OPCODES.rsh: {
        const a = this.readReg(dec.s);
        const b = this.readReg(dec.t);
        const res = alu(dec.opcode, a, b);
        this.execResult = { kind: 'reg', reg: dec.d, value: res, ea: null, sourceNode: 'ALU' };
        this.phase = 'WRITEBACK';
        return {
          phase: 'EXECUTE',
          addressBus: null,
          dataBus: res,
          controlSignals: ['ALU_OP'],
          aluOp: dec.mnemonic.toUpperCase(),
          sourceNode: 'REGS',
          targetNode: 'ALU',
          value: res,
          pc: this.pc,
          ir: this.ir,
          detail: `${dec.mnemonic} ${regName(dec.d)}, ${regName(dec.s)}(${hex8(a)}), ${regName(dec.t)}(${hex8(b)}) = ${hex8(res)}`,
        };
      }

      case OPCODES.inc:
      case OPCODES.dec: {
        const a = this.readReg(dec.d);
        const res = alu(dec.opcode, a);
        this.execResult = { kind: 'reg', reg: dec.d, value: res, ea: null, sourceNode: 'ALU' };
        this.phase = 'WRITEBACK';
        return {
          phase: 'EXECUTE',
          addressBus: null,
          dataBus: res,
          controlSignals: ['ALU_OP'],
          aluOp: dec.mnemonic.toUpperCase(),
          sourceNode: 'REGS',
          targetNode: 'ALU',
          value: res,
          pc: this.pc,
          ir: this.ir,
          detail: `${dec.mnemonic} ${regName(dec.d)}(${hex8(a)}) = ${hex8(res)}`,
        };
      }

      case OPCODES.load: {
        const base = this.readReg(dec.s);
        const offset = signExt4(dec.t);
        const ea = wrap8(base + offset);
        if (this.ioPort !== null && ea === this.ioPort) {
          if (this.ioQueue.length > 0) {
            const val = wrap8(this.ioQueue.shift() ?? 0);
            this.execResult = { kind: 'reg', reg: dec.d, value: val, ea, sourceNode: 'IO' };
            this.phase = 'WRITEBACK';
            return {
              phase: 'EXECUTE',
              addressBus: ea,
              dataBus: val,
              controlSignals: ['ALU_EA', 'IO_READ'],
              aluOp: 'ADD',
              sourceNode: 'IO',
              targetNode: 'REGS',
              value: val,
              pc: this.pc,
              ir: this.ir,
              detail: `load ${regName(dec.d)} <- IO[${hex8(ea)}] = ${hex8(val)}`,
            };
          }
          this.status = 'WAITING_INPUT';
          this.pendingIo = { kind: 'read', register: dec.d, address: ea };
          this.execResult = null;
          const waitText = `Esperando entrada en el puerto ${hex8(ea)} -> ${regName(dec.d)}`;
          this.events.push({ kind: 'input-wait', text: waitText });
          return {
            phase: 'EXECUTE',
            addressBus: ea,
            dataBus: null,
            controlSignals: ['ALU_EA', 'IO_WAIT'],
            aluOp: 'ADD',
            sourceNode: 'IO',
            targetNode: 'CONTROL',
            value: null,
            pc: this.pc,
            ir: this.ir,
            detail: waitText,
          };
        }
        const val = this.readMemByte(ea);
        this.execResult = { kind: 'reg', reg: dec.d, value: val, ea, sourceNode: 'RAM' };
        this.phase = 'WRITEBACK';
        return {
          phase: 'EXECUTE',
          addressBus: ea,
          dataBus: val,
          controlSignals: ['ALU_EA', 'MEM_READ'],
          aluOp: 'ADD',
          sourceNode: 'RAM',
          targetNode: 'REGS',
          value: val,
          pc: this.pc,
          ir: this.ir,
          detail: `load ${regName(dec.d)} <- MEM[${hex8(ea)}] = ${hex8(val)}`,
        };
      }

      case OPCODES.store: {
        const base = this.readReg(dec.d);
        const val = this.readReg(dec.s);
        const offset = signExt4(dec.t);
        const ea = wrap8(base + offset);
        this.execResult = { kind: 'mem', ea, value: val };
        this.phase = 'WRITEBACK';
        return {
          phase: 'EXECUTE',
          addressBus: ea,
          dataBus: val,
          controlSignals: ['ALU_EA'],
          aluOp: 'ADD',
          sourceNode: 'REGS',
          targetNode: 'ALU',
          value: val,
          pc: this.pc,
          ir: this.ir,
          detail: `store EA=${hex8(ea)} (${regName(dec.d)}+${offset}), val=${hex8(val)} (${regName(dec.s)})`,
        };
      }

      case OPCODES.lda: {
        const val = wrap8(dec.addr);
        this.execResult = { kind: 'reg', reg: dec.d, value: val, ea: null, sourceNode: 'IR' };
        this.phase = 'WRITEBACK';
        return {
          phase: 'EXECUTE',
          addressBus: null,
          dataBus: val,
          controlSignals: ['IMM_OUT'],
          aluOp: null,
          sourceNode: 'IR',
          targetNode: 'REGS',
          value: val,
          pc: this.pc,
          ir: this.ir,
          detail: `lda ${regName(dec.d)}, ${hex8(val)}`,
        };
      }

      case OPCODES.jz:
      case OPCODES.jg: {
        const regVal = this.readReg(dec.d);
        const taken = evalBranch(dec.opcode, regVal);
        const targetPc = wrap8(this.pc + toInt8(dec.addr));
        this.execResult = { kind: 'branch', taken, targetPc };
        this.phase = 'WRITEBACK';
        return {
          phase: 'EXECUTE',
          addressBus: taken ? targetPc : null,
          dataBus: regVal,
          controlSignals: taken ? ['ALU_CMP', 'BRANCH_TAKEN'] : ['ALU_CMP'],
          aluOp: dec.mnemonic.toUpperCase(),
          sourceNode: 'REGS',
          targetNode: 'ALU',
          value: taken ? targetPc : regVal,
          pc: this.pc,
          ir: this.ir,
          detail: `${dec.mnemonic} ${regName(dec.d)}(${hex8(regVal)}) -> ${taken ? `tomado ${hex8(targetPc)}` : 'no tomado'}`,
        };
      }

      case OPCODES.call: {
        const retAddr = this.pc;
        const targetPc = wrap8(dec.addr);
        this.execResult = { kind: 'call', reg: dec.d, retAddr, targetPc };
        this.phase = 'WRITEBACK';
        return {
          phase: 'EXECUTE',
          addressBus: targetPc,
          dataBus: retAddr,
          controlSignals: ['PC_OUT', 'ADDR_OUT'],
          aluOp: null,
          sourceNode: 'PC',
          targetNode: 'REGS',
          value: targetPc,
          pc: this.pc,
          ir: this.ir,
          detail: `call ${regName(dec.d)} <- ${hex8(retAddr)}, destino=${hex8(targetPc)}`,
        };
      }

      case OPCODES.jmp: {
        const targetPc = this.readReg(dec.d);
        this.execResult = { kind: 'jump', targetPc };
        this.phase = 'WRITEBACK';
        return {
          phase: 'EXECUTE',
          addressBus: targetPc,
          dataBus: targetPc,
          controlSignals: ['REG_OUT'],
          aluOp: null,
          sourceNode: 'REGS',
          targetNode: 'PC',
          value: targetPc,
          pc: this.pc,
          ir: this.ir,
          detail: `jmp ${regName(dec.d)} -> ${hex8(targetPc)}`,
        };
      }

      case OPCODES.hlt: {
        this.execResult = { kind: 'halt' };
        this.phase = 'WRITEBACK';
        return {
          phase: 'EXECUTE',
          addressBus: null,
          dataBus: null,
          controlSignals: ['HALT'],
          aluOp: null,
          sourceNode: 'CONTROL',
          targetNode: 'CONTROL',
          value: null,
          pc: this.pc,
          ir: this.ir,
          detail: this.ir === HLT_ENCODING ? 'hlt (0xF000)' : `hlt (${hex16(this.ir)})`,
        };
      }
    }
  }

  private execWriteback(): MicroStepTrace {
    const res = this.execResult;
    let trace: MicroStepTrace;

    if (!res) {
      trace = {
        phase: 'WRITEBACK',
        addressBus: null,
        dataBus: null,
        controlSignals: ['NOP'],
        aluOp: null,
        sourceNode: 'CONTROL',
        targetNode: 'CONTROL',
        value: null,
        pc: this.pc,
        ir: this.ir,
        detail: 'Escritura de resultados sin operación',
      };
    } else {
      switch (res.kind) {
        case 'reg': {
          this.writeReg(res.reg, res.value);
          trace = {
            phase: 'WRITEBACK',
            addressBus: res.ea,
            dataBus: res.value,
            controlSignals: ['REG_WRITE'],
            aluOp: null,
            sourceNode: res.sourceNode,
            targetNode: 'REGS',
            value: res.value,
            pc: this.pc,
            ir: this.ir,
            detail: `Escribir ${regName(res.reg)} = ${hex8(this.readReg(res.reg))}`,
          };
          break;
        }

        case 'mem': {
          if (this.ioPort !== null && res.ea === this.ioPort) {
            const unsigned = wrap8(res.value);
            const signed = toInt8(unsigned);
            const hex = hex8(unsigned);
            const ascii =
              unsigned >= 0x20 && unsigned <= 0x7E ? String.fromCharCode(unsigned) : null;
            const out: IoOutput = {
              value: unsigned,
              hex,
              unsigned,
              signed,
              ascii,
              address: res.ea,
            };
            this.outputs.push(out);
            const detail = `Escritura de E/S ${hex}${ascii !== null ? ` ('${ascii}')` : ''} -> puerto ${hex8(res.ea)}`;
            this.events.push({ kind: 'output', text: detail, value: unsigned });
            trace = {
              phase: 'WRITEBACK',
              addressBus: res.ea,
              dataBus: unsigned,
              controlSignals: ['MEM_WRITE', 'IO_WRITE'],
              aluOp: null,
              sourceNode: 'REGS',
              targetNode: 'IO',
              value: unsigned,
              pc: this.pc,
              ir: this.ir,
              detail,
            };
          } else {
            const val = wrap8(res.value);
            this.mem[res.ea] = val;
            trace = {
              phase: 'WRITEBACK',
              addressBus: res.ea,
              dataBus: val,
              controlSignals: ['MEM_WRITE'],
              aluOp: null,
              sourceNode: 'REGS',
              targetNode: 'RAM',
              value: val,
              pc: this.pc,
              ir: this.ir,
              detail: `Escribir MEM[${hex8(res.ea)}] = ${hex8(val)}`,
            };
          }
          break;
        }

        case 'branch': {
          if (res.taken) {
            this.pc = res.targetPc;
            trace = {
              phase: 'WRITEBACK',
              addressBus: res.targetPc,
              dataBus: null,
              controlSignals: ['PC_WRITE'],
              aluOp: null,
              sourceNode: 'ALU',
              targetNode: 'PC',
              value: res.targetPc,
              pc: this.pc,
              ir: this.ir,
              detail: `Salto tomado -> PC=${hex8(this.pc)}`,
            };
          } else {
            trace = {
              phase: 'WRITEBACK',
              addressBus: null,
              dataBus: null,
              controlSignals: ['NOP'],
              aluOp: null,
              sourceNode: 'CONTROL',
              targetNode: 'PC',
              value: this.pc,
              pc: this.pc,
              ir: this.ir,
              detail: `Salto no tomado -> PC=${hex8(this.pc)}`,
            };
          }
          break;
        }

        case 'call': {
          this.writeReg(res.reg, res.retAddr);
          this.pc = res.targetPc;
          trace = {
            phase: 'WRITEBACK',
            addressBus: res.targetPc,
            dataBus: res.retAddr,
            controlSignals: ['REG_WRITE', 'PC_WRITE'],
            aluOp: null,
            sourceNode: 'PC',
            targetNode: 'PC',
            value: res.targetPc,
            pc: this.pc,
            ir: this.ir,
            detail: `Llamada -> ${regName(res.reg)}=${hex8(this.readReg(res.reg))}, PC=${hex8(this.pc)}`,
          };
          break;
        }

        case 'jump': {
          this.pc = res.targetPc;
          trace = {
            phase: 'WRITEBACK',
            addressBus: res.targetPc,
            dataBus: res.targetPc,
            controlSignals: ['PC_WRITE'],
            aluOp: null,
            sourceNode: 'REGS',
            targetNode: 'PC',
            value: res.targetPc,
            pc: this.pc,
            ir: this.ir,
            detail: `Salto -> PC=${hex8(this.pc)}`,
          };
          break;
        }

        case 'halt': {
          this.status = 'HALTED';
          this.running = false;
          const text =
            this.ir === HLT_ENCODING
              ? 'CPU detenida (HLT 0xF000)'
              : `CPU detenida (HLT ${hex16(this.ir)})`;
          this.events.push({ kind: 'halt', text });
          trace = {
            phase: 'WRITEBACK',
            addressBus: null,
            dataBus: null,
            controlSignals: ['HALT'],
            aluOp: null,
            sourceNode: 'CONTROL',
            targetNode: 'CONTROL',
            value: null,
            pc: this.pc,
            ir: this.ir,
            detail: text,
          };
          break;
        }
      }
    }

    this.regs[ZERO_REG] = 0;
    this.cycles++;
    this.phase = 'FETCH_LOW';
    this.decoded = null;
    this.execResult = null;
    return trace;
  }

  private readReg(index: number): number {
    const idx = index & 0xF;
    if (idx === ZERO_REG) return 0;
    return this.regs[idx] ?? 0;
  }

  private writeReg(index: number, value: number): void {
    const idx = index & 0xF;
    const byte = wrap8(value);
    if (idx === ZERO_REG) {
      const msg = `Intento de escritura de ${hex8(byte)} en R15 ignorado (cableado a cero)`;
      this.warnings.push(msg);
      this.events.push({ kind: 'warning', text: msg, value: byte });
      this.regs[ZERO_REG] = 0;
      return;
    }
    this.regs[idx] = byte;
  }

  private readMemByte(addr: number): number {
    return this.mem[wrap8(addr)] ?? 0;
  }

  private noopTrace(detail: string): MicroStepTrace {
    return {
      phase: this.phase,
      addressBus: null,
      dataBus: null,
      controlSignals: [],
      aluOp: null,
      sourceNode: null,
      targetNode: null,
      value: null,
      pc: this.pc,
      ir: this.ir,
      detail,
    };
  }

  private captureSnapshot(): HistorySnapshot {
    return {
      pc: this.pc,
      ir: this.ir,
      regs: new Uint8Array(this.regs),
      mem: new Uint8Array(this.mem),
      phase: this.phase,
      status: this.status,
      cycles: this.cycles,
      ioPort: this.ioPort,
      ioQueue: [...this.ioQueue],
      fetchedLow: this.fetchedLow,
      decoded: this.decoded ? { ...this.decoded } : null,
      execResult: this.execResult ? { ...this.execResult } : null,
      pendingIo: this.pendingIo ? { ...this.pendingIo } : null,
      outputs: this.outputs.map((item) => ({ ...item })),
      warnings: [...this.warnings],
      events: this.events.map((ev) => ({ ...ev })),
    };
  }

  private restoreSnapshot(snap: HistorySnapshot): void {
    this.pc = snap.pc;
    this.ir = snap.ir;
    this.regs = new Uint8Array(snap.regs);
    this.regs[ZERO_REG] = 0;
    this.mem = new Uint8Array(snap.mem);
    this.phase = snap.phase;
    this.status = snap.status;
    this.cycles = snap.cycles;
    this.ioPort = snap.ioPort;
    this.ioQueue = [...snap.ioQueue];
    this.fetchedLow = snap.fetchedLow;
    this.decoded = snap.decoded ? { ...snap.decoded } : null;
    this.execResult = snap.execResult ? { ...snap.execResult } : null;
    this.pendingIo = snap.pendingIo ? { ...snap.pendingIo } : null;
    this.outputs = snap.outputs.map((item) => ({ ...item }));
    this.warnings = [...snap.warnings];
    this.events = snap.events.map((ev) => ({ ...ev }));
  }

  private pushHistory(snap: HistorySnapshot): void {
    if (this.historyLen < MAX_HISTORY) {
      const idx = (this.historyHead + this.historyLen) % MAX_HISTORY;
      this.historyBuf[idx] = snap;
      this.historyLen++;
    } else {
      this.historyBuf[this.historyHead] = snap;
      this.historyHead = (this.historyHead + 1) % MAX_HISTORY;
    }
  }

  private popHistory(): HistorySnapshot | null {
    if (this.historyLen === 0) return null;
    this.historyLen--;
    const idx = (this.historyHead + this.historyLen) % MAX_HISTORY;
    const snap = this.historyBuf[idx] ?? null;
    this.historyBuf[idx] = undefined;
    return snap;
  }

  private clearHistory(): void {
    this.historyBuf.fill(undefined);
    this.historyHead = 0;
    this.historyLen = 0;
  }
}
