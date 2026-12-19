import { useLayoutEffect, useState } from 'preact/hooks';

export interface Timer {
  set(ms: number, run: () => void): void;
  clear(): void;
}

class WindowTimer implements Timer {
  private handle: number | null = null;

  set(ms: number, run: () => void): void {
    this.clear();

    this.handle = window.setTimeout(() => {
      this.handle = null;
      run();
    }, ms);
  }

  clear = (): void => {
    if (this.handle !== null) {
      window.clearTimeout(this.handle);
    }

    this.handle = null;
  };
}

// WHY: for what is made outside a component; its owner clears it when it is done.
export const createTimer = (): Timer => new WindowTimer();

export const useTimer = (): Timer => {
  const [timer] = useState(() => new WindowTimer());
  useLayoutEffect(() => timer.clear, [timer]);

  return timer;
};
