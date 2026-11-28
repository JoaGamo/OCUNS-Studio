export type MicroPhase =
  | 'FETCH_LOW'
  | 'FETCH_HIGH'
  | 'DECODE'
  | 'EXECUTE'
  | 'WRITEBACK';

export type CpuStatus = 'RUNNING' | 'HALTED' | 'WAITING_INPUT' | 'ERROR';

export type InstructionFormat = 'I' | 'II' | 'III';

export type Opcode =
  | 0x0
  | 0x1
  | 0x2
  | 0x3
  | 0x4
  | 0x5
  | 0x6
  | 0x7
  | 0x8
  | 0x9
  | 0xA
  | 0xB
  | 0xC
  | 0xD
  | 0xE
  | 0xF;

export type Mnemonic =
  | 'add'
  | 'sub'
  | 'and'
  | 'xor'
  | 'lsh'
  | 'rsh'
  | 'load'
  | 'store'
  | 'lda'
  | 'jz'
  | 'jg'
  | 'call'
  | 'jmp'
  | 'inc'
  | 'dec'
  | 'hlt';

export interface DecodedInstruction {
  opcode: Opcode;
  d: number;
  s: number;
  t: number;
  addr: number;
  format: InstructionFormat;
  mnemonic: Mnemonic;
}

export interface CpuState {
  pc: number;
  ir: number;
  regs: Uint8Array;
  mem: Uint8Array;
  phase: MicroPhase;
  status: CpuStatus;
  cycles: number;
  ioPort: number | null;
  ioQueue: number[];
}

export interface MicroStepTrace {
  phase: MicroPhase;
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
