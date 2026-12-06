import {
  useCallback, useLayoutEffect, useRef, useState,
} from 'preact/hooks';
import type { Answer } from '@api/answer';
import MalformedAnswer from '@api/malformed-answer';
import NoAnswer from '@api/no-answer';

export interface Request<A extends unknown[], T> {
  run(...args: A): Promise<Answer<T> | null>;
  readonly loading: boolean;
}

const useRequest = <A extends unknown[], T>(
  call: (...args: A) => Promise<Answer<T>>,
): Request<A, T> => {
  const callRef = useRef(call);

  useLayoutEffect(() => {
    callRef.current = call;
  });

  const [pending, setPending] = useState(0);

  const run = useCallback(async (...args: A): Promise<Answer<T> | null> => {
    setPending((count) => count + 1);

    try {
      return await callRef.current(...args);
    } catch (error) {
      if (error instanceof NoAnswer || error instanceof MalformedAnswer) {
        return null;
      }

      throw error;
    } finally {
      setPending((count) => count - 1);
    }
  }, []);

  return { run, loading: pending > 0 };
};

export default useRequest;
