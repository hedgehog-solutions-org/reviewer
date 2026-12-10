import { useLayoutEffect, useState } from 'preact/hooks';
import { useTimer } from './use-timer';

export const SHOW_DELAY_MS = 180;

// WHY: a wait over sooner than the eye can follow shows nothing, so nothing flashes.
const useDelay = (ms: number = SHOW_DELAY_MS): boolean => {
  const timer = useTimer();
  const [passed, setPassed] = useState(false);

  useLayoutEffect(() => {
    timer.set(ms, () => setPassed(true));
  }, [timer, ms]);

  return passed;
};

export default useDelay;
