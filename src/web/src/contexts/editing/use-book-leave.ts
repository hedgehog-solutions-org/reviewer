import {
  useCallback, useEffect, useRef, useState,
} from 'preact/hooks';
import useAsk from '@hooks/use-ask';
import type { SaveResult } from '@typings/save-result';
import type { ValueHandle } from '@typings/value-handle';
import { useReview } from '../review';
import PendingEdits from './pending-edits';

export interface BookLeave {
  readonly leaveQuestion: string | null;
  leaving(): boolean;
  mayLeave(): Promise<boolean>;
  answerLeave(discard: boolean): void;
}

interface Needs {
  pending(): ValueHandle[];
  save(handle: ValueHandle, guard?: boolean): Promise<SaveResult>;
  saved(): Promise<unknown>;
}

const useBookLeave = ({ pending, save, saved }: Needs): BookLeave => {
  const { openNow, setBookLeaveCheck } = useReview();
  const leavingRef = useRef(false);
  const { shown, ask, answer } = useAsk(false);
  const [reason, setReason] = useState('');

  const mayLeave = useCallback(async () => {
    if (leavingRef.current) {
      return false;
    }

    if (!openNow().document) {
      return true;
    }

    leavingRef.current = true;

    try {
      return await PendingEdits.mayLeave(
        pending(),
        (handle) => save(handle, true),
        PendingEdits.restore,
        (why) => {
          setReason(why);

          return ask();
        },
        (handles) => handles.forEach((handle) => handle.revert()),
      );
    } finally {
      await saved();
      leavingRef.current = false;
    }
  }, [openNow, pending, save, saved, ask]);

  const leaving = useCallback(() => leavingRef.current, []);

  useEffect(() => {
    setBookLeaveCheck(mayLeave);

    return () => setBookLeaveCheck(null);
  }, [setBookLeaveCheck, mayLeave]);

  return {
    leaveQuestion: shown ? reason : null, leaving, mayLeave, answerLeave: answer,
  };
};

export default useBookLeave;
