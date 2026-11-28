import { useEffect } from 'react';
import type { RefObject } from 'react';

export function useDismissablePopover<
  B extends HTMLElement = HTMLButtonElement,
  P extends HTMLElement = HTMLElement,
>(
  open: boolean,
  onClose: () => void,
  buttonRef: RefObject<B | null>,
  popoverRef: RefObject<P | null>,
): void {
  useEffect(() => {
    if (!open) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
        buttonRef.current?.focus();
      }
    };

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) {
        return;
      }
      if (
        buttonRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      onClose();
      window.setTimeout(() => {
        buttonRef.current?.focus();
      }, 0);
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [open, onClose, buttonRef, popoverRef]);
}
