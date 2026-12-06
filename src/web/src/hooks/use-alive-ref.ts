import { useLayoutEffect, useRef } from 'preact/hooks';

export interface AliveRef {
  current: boolean;
}

const useAliveRef = (): AliveRef => {
  const aliveRef = useRef(true);

  // WHY: tied to the commit, so a component gone before its first paint is not left alive.
  useLayoutEffect(() => {
    aliveRef.current = true;

    return () => {
      aliveRef.current = false;
    };
  }, []);

  return aliveRef;
};

export default useAliveRef;
