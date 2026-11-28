import { RAM_SIZE, wrap8 } from '../core/isa';
import type { RelocationRef } from './assembler';

export interface RelocationDiff {
  address: number;
  from: number;
  to: number;
  label: string;
}

export interface RelocatedImage {
  image: Uint8Array;
  diff: RelocationDiff[];
  base: number;
}

export const MAX_RELOCATION_BASE = 0xE0;

export function relocate(
  image: Uint8Array,
  refs: RelocationRef[],
  base: number,
): RelocatedImage {
  if (!Number.isInteger(base) || base < 0 || base > MAX_RELOCATION_BASE) {
    throw new RangeError(
      `Relocation base must be an integer in [0x00, 0xE0] (got ${base})`,
    );
  }

  const out = new Uint8Array(RAM_SIZE);
  const copyLen = Math.min(image.length, RAM_SIZE - base);
  for (let i = 0; i < copyLen; i++) {
    out[base + i] = image[i] & 0xFF;
  }

  const diff: RelocationDiff[] = [];
  for (const ref of refs) {
    const targetAddr = ref.address + base;
    if (targetAddr < 0 || targetAddr >= RAM_SIZE) {
      const from = ref.address >= 0 && ref.address < image.length ? image[ref.address] & 0xFF : 0;
      diff.push({
        address: targetAddr,
        from,
        to: 0xFF,
        label: ref.label,
      });
      continue;
    }

    const from = out[targetAddr];
    const to = wrap8(from + base);
    out[targetAddr] = to;
    diff.push({
      address: targetAddr,
      from,
      to,
      label: ref.label,
    });
  }

  return {
    image: out,
    diff,
    base,
  };
}
