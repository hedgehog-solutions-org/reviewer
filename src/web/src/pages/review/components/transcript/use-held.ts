import type { RefObject } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

type Control = HTMLInputElement | HTMLSelectElement;

export interface Held<T extends Control> {
  readonly ref: RefObject<T | null>;
  hold(event: Event): void;
}

const useHeld = <T extends Control>(locked: boolean): Held<T> => {
  const ref = useRef<T>(null);

  useEffect(() => {
    const control = ref.current;

    // WHY: decided as the hold starts or the control is drawn under it, never on a later blur.
    if (control) {
      control.disabled = locked && control !== control.ownerDocument.activeElement;
    }
  }, [locked]);

  const hold = (event: Event) => {
    if (!locked) {
      return;
    }

    if (event instanceof KeyboardEvent && event.key === 'Tab') {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
  };

  return { ref, hold };
};

export default useHeld;
