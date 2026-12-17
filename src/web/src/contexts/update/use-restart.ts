import {
  useCallback, useEffect, useRef, useState,
} from 'preact/hooks';
import { useTimer } from '@hooks/use-timer';
import { useApp } from '../app';
import { useServices } from '../services';
import reportBug from '../services/report-bug';

const RESTART_WAIT_MS = 10_000;

export interface Restart {
  readonly restarting: boolean;
  restart(): void;
}

// WHY: the window closes only once the page agreed to leave; a refusal leaves Restart now to press.
const useRestart = (): Restart => {
  const { desktop } = useServices();
  const { confirmLeave } = useApp();
  const [restarting, setRestarting] = useState(false);
  const timer = useTimer();
  const askingRef = useRef(false);

  const run = useCallback(async () => {
    if (askingRef.current || !await confirmLeave()) {
      return;
    }

    askingRef.current = true;
    setRestarting(true);

    try {
      if (await desktop.restart()) {
        timer.set(RESTART_WAIT_MS, () => setRestarting(false));
      } else {
        setRestarting(false);
      }
    } finally {
      askingRef.current = false;
    }
  }, [confirmLeave, desktop, timer]);

  const restart = useCallback(() => {
    run().catch(reportBug);
  }, [run]);

  useEffect(() => timer.clear, [timer]);

  return { restarting, restart };
};

export default useRestart;
