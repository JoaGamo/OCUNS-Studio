import { describe, expect, it } from 'vitest';
import { busPulseSegment } from './Datapath';
import type { DatapathTraceView } from './Datapath';

function makeTrace(overrides: Partial<DatapathTraceView>): DatapathTraceView {
  return {
    phase: 'EXECUTE',
    addressBus: null,
    dataBus: null,
    controlSignals: [],
    aluOp: null,
    sourceNode: null,
    targetNode: null,
    value: null,
    pc: 0,
    ir: 0,
    detail: '',
    ...overrides,
  };
}

describe('busPulseSegment', () => {
  it('routes FETCH_LOW and FETCH_HIGH data right-to-left (RAM→IR) and address left-to-right (PC→RAM)', () => {
    const fetchLow = makeTrace({
      phase: 'FETCH_LOW',
      addressBus: 0x00,
      dataBus: 0x10,
      controlSignals: ['MEM_READ', 'PC_OUT'],
      sourceNode: 'RAM',
      targetNode: 'IR',
    });
    const fetchHigh = makeTrace({
      phase: 'FETCH_HIGH',
      addressBus: 0x01,
      dataBus: 0x80,
      controlSignals: ['MEM_READ', 'IR_LOAD', 'PC_INC'],
      sourceNode: 'RAM',
      targetNode: 'IR',
    });

    expect(busPulseSegment('data', fetchLow)).toEqual({
      path: 'M 692 286 L 112 286',
      local: false,
    });
    expect(busPulseSegment('address', fetchLow)).toEqual({
      path: 'M 112 38 L 732 38',
      local: false,
    });
    expect(busPulseSegment('data', fetchHigh)).toEqual({
      path: 'M 692 286 L 112 286',
      local: false,
    });
    expect(busPulseSegment('address', fetchHigh)).toEqual({
      path: 'M 112 38 L 732 38',
      local: false,
    });
  });

  it('routes EXECUTE load from IO or RAM right-to-left (IO/RAM→REGS) and ALU_EA address from ALU→RAM', () => {
    const ioLoad = makeTrace({
      phase: 'EXECUTE',
      addressBus: 0xff,
      dataBus: 0x41,
      controlSignals: ['ALU_EA', 'IO_READ'],
      aluOp: 'ADD',
      sourceNode: 'IO',
      targetNode: 'REGS',
    });
    const ioResume = makeTrace({
      phase: 'EXECUTE',
      addressBus: 0xff,
      dataBus: 0x42,
      controlSignals: ['IO_READ'],
      sourceNode: 'IO',
      targetNode: 'REGS',
    });

    expect(busPulseSegment('data', ioLoad)).toEqual({
      path: 'M 692 286 L 410 286',
      local: false,
    });
    expect(busPulseSegment('address', ioLoad)).toEqual({
      path: 'M 404 38 L 732 38',
      local: false,
    });
    expect(busPulseSegment('data', ioResume)).toEqual({
      path: 'M 692 286 L 410 286',
      local: false,
    });
  });

  it('routes EXECUTE jmp right-to-left on both address and data buses (REGS→PC)', () => {
    const jmpExec = makeTrace({
      phase: 'EXECUTE',
      addressBus: 0x20,
      dataBus: 0x20,
      controlSignals: ['REG_OUT'],
      sourceNode: 'REGS',
      targetNode: 'PC',
    });

    expect(busPulseSegment('address', jmpExec)).toEqual({
      path: 'M 410 38 L 112 38',
      local: false,
    });
    expect(busPulseSegment('data', jmpExec)).toEqual({
      path: 'M 410 286 L 112 286',
      local: false,
    });
  });

  it('routes WRITEBACK jmp right-to-left on both address and data buses (REGS→PC)', () => {
    const jmpWb = makeTrace({
      phase: 'WRITEBACK',
      addressBus: 0x20,
      dataBus: 0x20,
      controlSignals: ['PC_WRITE'],
      sourceNode: 'REGS',
      targetNode: 'PC',
    });

    expect(busPulseSegment('address', jmpWb)).toEqual({
      path: 'M 410 38 L 112 38',
      local: false,
    });
    expect(busPulseSegment('data', jmpWb)).toEqual({
      path: 'M 410 286 L 112 286',
      local: false,
    });
  });

  it('routes WRITEBACK store left-to-right starting at the REGS tap (x=410 → x=692)', () => {
    const storeWb = makeTrace({
      phase: 'WRITEBACK',
      addressBus: 0x40,
      dataBus: 0x55,
      controlSignals: ['MEM_WRITE'],
      sourceNode: 'REGS',
      targetNode: 'RAM',
    });

    expect(busPulseSegment('data', storeWb)).toEqual({
      path: 'M 410 286 L 692 286',
      local: false,
    });
  });

  it('routes ALU execute data as a short right-to-left segment (REGS→ALU)', () => {
    const aluExec = makeTrace({
      phase: 'EXECUTE',
      dataBus: 0x07,
      controlSignals: ['ALU_OP'],
      aluOp: 'ADD',
      sourceNode: 'REGS',
      targetNode: 'ALU',
    });

    expect(busPulseSegment('data', aluExec)).toEqual({
      path: 'M 410 286 L 320 286',
      local: false,
    });
  });

  it('routes DECODE control pulse toward CONTROL (x=120)', () => {
    const decode = makeTrace({
      phase: 'DECODE',
      controlSignals: ['DECODE', 'ALU_EN', 'REG_WRITE'],
      sourceNode: 'IR',
      targetNode: 'CONTROL',
    });

    expect(busPulseSegment('control', decode)).toEqual({
      path: 'M 404 524 L 120 524',
      local: false,
    });
  });

  it('marks hlt/NOP (CONTROL→CONTROL) as a local control pulse', () => {
    const hlt = makeTrace({
      phase: 'EXECUTE',
      controlSignals: ['HALT'],
      sourceNode: 'CONTROL',
      targetNode: 'CONTROL',
    });

    expect(busPulseSegment('control', hlt)).toEqual({
      path: 'M 120 524 L 120 524',
      local: true,
    });
  });

  it('falls back to each bus default full rail on unknown or null node names', () => {
    const unknownTrace = makeTrace({
      phase: 'WRITEBACK',
      controlSignals: ['PC_WRITE'],
      sourceNode: 'UNKNOWN_SRC',
      targetNode: 'UNKNOWN_DST',
    });
    const nullTrace = makeTrace({
      phase: 'EXECUTE',
      controlSignals: ['NOP'],
      sourceNode: null,
      targetNode: null,
    });

    expect(busPulseSegment('address', unknownTrace)).toEqual({
      path: 'M 112 38 L 732 38',
      local: false,
    });
    expect(busPulseSegment('data', unknownTrace)).toEqual({
      path: 'M 112 286 L 732 286',
      local: false,
    });
    expect(busPulseSegment('control', unknownTrace)).toEqual({
      path: 'M 120 524 L 732 524',
      local: false,
    });
    expect(busPulseSegment('control', nullTrace)).toEqual({
      path: 'M 120 524 L 732 524',
      local: false,
    });
  });
});
