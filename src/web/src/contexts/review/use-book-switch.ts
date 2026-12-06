import { useCallback, useLayoutEffect, useRef } from 'preact/hooks';
import dialogStack from '@hooks/dialog-stack';
import { type LeaveCheck, useApp } from '../app';
import reportBug from '../services/report-bug';
import { Opening } from './review-context';
import type { SendPosition } from './use-position';

export interface BookSwitch {
  setBookLeaveCheck(check: LeaveCheck | null): void;
  chooseBook(index: number): void;
}

interface Needs {
  isLocked(): boolean;
  openAt(index: number): Promise<Opening>;
  sendPosition: SendPosition;
  redraw(): void;
}

const useBookSwitch = ({
  isLocked, openAt, sendPosition, redraw,
}: Needs): BookSwitch => {
  const { setLeaveCheck } = useApp();
  const leavingRef = useRef(false);
  const checkRef = useRef<LeaveCheck | null>(null);

  const whileLeaving = useCallback(async (then: () => Promise<boolean>) => {
    if (leavingRef.current) {
      return false;
    }

    leavingRef.current = true;

    try {
      if (!await (checkRef.current?.() ?? Promise.resolve(true))) {
        return false;
      }

      return await then();
    } finally {
      leavingRef.current = false;
    }
  }, []);

  const leave = useCallback(() => whileLeaving(async () => {
    await sendPosition();
    // WHY: the window may close now, and nothing typed in a dialog outlives the page.
    dialogStack.cancelAll();

    return true;
  }), [whileLeaving, sendPosition]);

  useLayoutEffect(() => {
    setLeaveCheck(leave);

    return () => setLeaveCheck(null);
  }, [setLeaveCheck, leave]);

  const chooseBook = useCallback((index: number) => {
    if (isLocked()) {
      redraw();

      return;
    }

    whileLeaving(async () => true)
      .then(async (may) => may && await openAt(index) === Opening.Opened)
      .then((opened) => {
        // WHY: the list the person changed goes back to the open book when it is not left.
        if (!opened) {
          redraw();
        }
      })
      .catch(reportBug);
  }, [isLocked, whileLeaving, openAt, redraw]);

  const setBookLeaveCheck = useCallback((check: LeaveCheck | null) => {
    checkRef.current = check;
  }, []);

  return { setBookLeaveCheck, chooseBook };
};

export default useBookSwitch;
