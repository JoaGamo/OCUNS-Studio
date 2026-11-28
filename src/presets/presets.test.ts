import { describe, expect, it } from 'vitest';
import { assemble } from '../assembler/assembler';
import { relocate } from '../assembler/relocator';
import { Cpu } from '../core/cpu';
import { PRESETS } from './index';

const MAX_STEPS = 2000;

function runHeadless(
  image: Uint8Array,
  opts: {
    ioPort: 0xFF | 0xFE | null;
    origin?: number;
    queuedInputs?: number[];
    interactiveInputs?: number[];
  },
) {
  const origin = opts.origin ?? 0;
  const cpu = new Cpu({ ioPort: opts.ioPort });
  cpu.loadImage(origin === 0 ? image : image.subarray(origin), origin);

  if (opts.queuedInputs) {
    for (const v of opts.queuedInputs) {
      cpu.queueInput(v);
    }
  }

  const interactive = [...(opts.interactiveInputs ?? [])];
  let steps = 0;

  while (steps < MAX_STEPS) {
    const state = cpu.getState();
    if (state.status === 'HALTED' || state.status === 'ERROR') {
      break;
    }
    if (state.status === 'WAITING_INPUT') {
      const next = interactive.shift();
      if (next === undefined) {
        throw new Error(`CPU waiting for input at step ${steps} with no remaining interactive inputs`);
      }
      const accepted = cpu.supplyInput(next);
      expect(accepted, 'supplyInput should succeed while WAITING_INPUT').toBe(true);
    }
    cpu.stepInstruction();
    steps++;
  }

  return {
    cpu,
    state: cpu.getState(),
    outputs: cpu.getOutputs(),
    warnings: cpu.getWarnings(),
    steps,
  };
}

describe('OCUNS Studio Presets', () => {
  it('exports exactly 5 presets in the required order', () => {
    expect(PRESETS.map((p) => p.id)).toEqual([
      'adder',
      'multiply',
      'stack-subroutine',
      'recursive-countdown',
      'relocation-demo',
    ]);
  });

  it('assembles every preset with ok === true and zero diagnostics', () => {
    for (const preset of PRESETS) {
      const result = assemble(preset.source);
      expect(
        result.ok,
        `Preset '${preset.id}' failed to assemble: ${JSON.stringify(result.diagnostics)}`,
      ).toBe(true);
      expect(result.diagnostics, `Preset '${preset.id}' should have no diagnostics`).toEqual([]);
    }
  });

  it('runs adder (Paper Fig. 2) and produces 12 for inputs 5, 7, 0', () => {
    const preset = PRESETS.find((p) => p.id === 'adder')!;
    const assembled = assemble(preset.source);
    expect(assembled.ok).toBe(true);

    // Run using queued inputs
    const queued = runHeadless(assembled.image, {
      ioPort: preset.ioPort,
      queuedInputs: [5, 7, 0],
    });
    expect(queued.state.status).toBe('HALTED');
    expect(queued.steps).toBeLessThan(MAX_STEPS);
    expect(queued.state.regs[0]).toBe(12);
    expect(queued.outputs.map((o) => o.unsigned)).toEqual([12]);
    expect(queued.warnings).toEqual([]);

    // Also verify interactive supplyInput during WAITING_INPUT
    const interactive = runHeadless(assembled.image, {
      ioPort: preset.ioPort,
      interactiveInputs: [5, 7, 0],
    });
    expect(interactive.state.status).toBe('HALTED');
    expect(interactive.outputs.map((o) => o.unsigned)).toEqual([12]);
  });

  it('runs multiply (shift-and-add) and produces 42 for inputs 6, 7', () => {
    const preset = PRESETS.find((p) => p.id === 'multiply')!;
    const assembled = assemble(preset.source);
    expect(assembled.ok).toBe(true);

    const run = runHeadless(assembled.image, {
      ioPort: preset.ioPort,
      queuedInputs: [6, 7],
    });
    expect(run.state.status).toBe('HALTED');
    expect(run.steps).toBeLessThan(MAX_STEPS);
    expect(run.state.regs[0]).toBe(42);
    expect(run.outputs.map((o) => o.unsigned)).toEqual([42]);
    expect(run.warnings).toEqual([]);
  });

  it('runs stack-subroutine with RE stack at 0xFE and outputs doubled result', () => {
    const preset = PRESETS.find((p) => p.id === 'stack-subroutine')!;
    expect(preset.ioPort).toBe(0xFF);
    const assembled = assemble(preset.source);
    expect(assembled.ok).toBe(true);

    const run = runHeadless(assembled.image, {
      ioPort: preset.ioPort,
    });
    expect(run.state.status).toBe('HALTED');
    expect(run.steps).toBeLessThan(MAX_STEPS);
    expect(run.state.regs[0]).toBe(20);
    expect(run.state.regs[0xE]).toBe(0xFE); // stack balanced
    expect(run.outputs.map((o) => o.unsigned)).toEqual([20]);
    expect(run.warnings).toEqual([]);
  });

  it('runs recursive-countdown, hits base marker, unwinds stack, and halts', () => {
    const preset = PRESETS.find((p) => p.id === 'recursive-countdown')!;
    const assembled = assemble(preset.source);
    expect(assembled.ok).toBe(true);

    const run = runHeadless(assembled.image, {
      ioPort: preset.ioPort,
    });
    expect(run.state.status).toBe('HALTED');
    expect(run.steps).toBeLessThan(MAX_STEPS);
    expect(run.state.regs[0]).toBe(0x42);
    expect(run.state.regs[2]).toBe(0);
    expect(run.state.regs[0xE]).toBe(0xFE); // stack unwound completely
    expect(run.outputs.map((o) => o.unsigned)).toEqual([4, 3, 2, 1, 0x42]);
    expect(run.warnings).toEqual([]);
  });

  it('runs relocation-demo identically at base 0x00 and after relocating to base 0x40', () => {
    const preset = PRESETS.find((p) => p.id === 'relocation-demo')!;
    const assembled = assemble(preset.source);
    expect(assembled.ok).toBe(true);

    // Must have call at 0x00 and an lda label relocation
    expect(assembled.relocations.some((r) => r.kind === 'call' && r.address === 0x00)).toBe(true);
    expect(assembled.relocations.some((r) => r.kind === 'lda')).toBe(true);

    const baseRun = runHeadless(assembled.image, {
      ioPort: preset.ioPort,
      origin: 0x00,
    });
    expect(baseRun.state.status).toBe('HALTED');
    expect(baseRun.steps).toBeLessThan(MAX_STEPS);
    expect(baseRun.outputs.length).toBeGreaterThan(0);
    expect(baseRun.warnings).toEqual([]);

    const relocated = relocate(assembled.image, assembled.relocations, 0x40);
    expect(relocated.diff.length).toBe(assembled.relocations.length);

    const relocRun = runHeadless(relocated.image, {
      ioPort: preset.ioPort,
      origin: 0x40,
    });
    expect(relocRun.state.status).toBe('HALTED');
    expect(relocRun.steps).toBeLessThan(MAX_STEPS);
    expect(relocRun.warnings).toEqual([]);
    expect(relocRun.outputs.map((o) => o.unsigned)).toEqual(
      baseRun.outputs.map((o) => o.unsigned),
    );
    expect(relocRun.outputs.map((o) => o.unsigned)).toEqual([42]);
  });
});
