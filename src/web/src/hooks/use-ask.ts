import {
  useCallback, useEffect, useRef, useState,
} from 'preact/hooks';

export interface Ask<T> {
  shown: boolean;
  ask(): Promise<T>;
  answer(value: T): void;
}

const useAsk = <T>(cancelled: T): Ask<T> => {
  const [shown, setShown] = useState(false);
  const settleRef = useRef<((value: T) => void) | null>(null);
  const fallbackRef = useRef(cancelled);

  useEffect(() => {
    fallbackRef.current = cancelled;
  });

  const ask = useCallback((): Promise<T> => {
    if (settleRef.current) {
      throw new Error('the dialog is already open');
    }

    setShown(true);

    return new Promise<T>((resolve) => {
      settleRef.current = resolve;
    });
  }, []);

  const answer = useCallback((value: T): void => {
    const resolve = settleRef.current;

    if (!resolve) {
      return;
    }

    settleRef.current = null;
    setShown(false);
    resolve(value);
  }, []);

  useEffect(() => () => {
    const resolve = settleRef.current;
    settleRef.current = null;
    resolve?.(fallbackRef.current);
  }, []);

  return { shown, ask, answer };
};

export default useAsk;
