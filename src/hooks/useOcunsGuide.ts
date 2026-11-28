import { useCallback, useEffect, useRef } from 'react';
import type { Driver } from 'driver.js';
import { createOcunsGuide } from '../ui/tour';

export interface UseOcunsGuideResult {
  startGuide: () => void;
}

export function useOcunsGuide(): UseOcunsGuideResult {
  const driverRef = useRef<Driver | null>(null);

  const startGuide = useCallback(() => {
    const previous = driverRef.current;
    if (previous) {
      driverRef.current = null;
      previous.destroy();
    }

    const instance = createOcunsGuide({
      onDestroyed: () => {
        if (driverRef.current === instance) {
          driverRef.current = null;
        }
      },
    });
    driverRef.current = instance;
    instance.drive();
  }, []);

  useEffect(() => {
    return () => {
      const active = driverRef.current;
      driverRef.current = null;
      active?.destroy();
    };
  }, []);

  return { startGuide };
}
