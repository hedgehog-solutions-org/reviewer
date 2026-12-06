import { useCallback, useRef, useState } from 'preact/hooks';
import type { ReviewState } from '@typings/state';
import { initialState } from './state';

export type Update = (change: (state: ReviewState) => ReviewState) => void;

export interface ReviewStore {
  readonly state: ReviewState;
  now(): ReviewState;
  update: Update;
}

const useReviewStore = (): ReviewStore => {
  const [state, setState] = useState(initialState);
  // WHY: a flow that awaits reads what is open when its answer comes, not when it started.
  const latestRef = useRef(state);
  const now = useCallback(() => latestRef.current, []);

  const update = useCallback<Update>((change) => {
    latestRef.current = change(latestRef.current);
    setState(latestRef.current);
  }, []);

  return { state, now, update };
};

export default useReviewStore;
