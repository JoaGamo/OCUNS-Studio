import { useEffect, useRef } from 'react';

export type ClockRate = 1 | 2 | 5 | 10 | 50 | 100 | 500 | 1000 | 'instant';

export const CLOCK_RATES: readonly ClockRate[] = [
  1,
  2,
  5,
  10,
  50,
  100,
  500,
  1000,
  'instant',
];

/**
 * Drives continuous micro-phase execution with a single setInterval keyed on
 * running and hz. Invokes stepMicro through a callback ref and always clears
 * the timer on pause, frequency change, or unmount.
 */
export function useCpuClock(
  running: boolean,
  hz: ClockRate,
  onStepMicro: () => boolean | void,
): void {
  const stepRef = useRef(onStepMicro);
  stepRef.current = onStepMicro;

  useEffect(() => {
    if (!running || hz === 'instant') {
      return;
    }

    const rawIntervalMs = 1000 / hz;
    const intervalMs = rawIntervalMs < 10 ? 16 : Math.round(rawIntervalMs);
    const stepsPerTick =
      rawIntervalMs < 10 ? Math.max(1, Math.round((hz * intervalMs) / 1000)) : 1;

    const timerId = window.setInterval(() => {
      for (let i = 0; i < stepsPerTick; i++) {
        const shouldContinue = stepRef.current();
        if (shouldContinue === false) {
          break;
        }
      }
    }, intervalMs);

    return () => {
      window.clearInterval(timerId);
    };
  }, [running, hz]);
}
