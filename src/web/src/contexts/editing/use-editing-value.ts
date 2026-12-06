import {
  useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState,
} from 'preact/hooks';
import type { PartStatus } from '@domain/book';
import { useTranslator } from '@i18n/provider';
import type { Editing } from '@typings/editing-context';
import type { SaveResult } from '@typings/save-result';
import type { ValueHandle } from '@typings/value-handle';
import { useNotice } from '../notice';
import { useReview } from '../review';
import reportBug from '../services/report-bug';
import EditGuard from './edit-guard';
import PendingEdits, { type FocusTarget } from './pending-edits';
import useBookLeave from './use-book-leave';
import useValueSaver from './use-value-saver';

const inOrder = (handles: ReadonlySet<ValueHandle>): ValueHandle[] => (
  [...handles].sort((a, b) => a.recordIndex - b.recordIndex)
);

const useEditingValue = (): Editing => {
  const {
    locked, setLocked, setStatus: sendStatus, redraw,
  } = useReview();

  const { show } = useNotice();
  const i18n = useTranslator();
  const handlesRef = useRef(new Set<ValueHandle>());
  const typingRef = useRef(new Set<() => void>());
  const lockedRef = useRef(locked);

  useLayoutEffect(() => {
    lockedRef.current = locked;
  }, [locked]);

  const { save, saved, sendOnLeaving } = useValueSaver();
  const saveRef = useRef(save);
  const flushRef = useRef<() => Promise<SaveResult>>(async () => ({ ok: true }));
  const setLockedRef = useRef(setLocked);

  useLayoutEffect(() => {
    saveRef.current = save;
    setLockedRef.current = setLocked;
  });

  const register = useCallback((handle: ValueHandle) => {
    handlesRef.current.add(handle);

    return () => {
      handlesRef.current.delete(handle);

      // WHY: a value taken off the page (its part folded) with text not saved is saved from it.
      if (handle.changed) {
        saveRef.current(handle).catch(reportBug);
      }
    };
  }, []);

  const pending = useCallback(() => PendingEdits.pending(inOrder(handlesRef.current)), []);

  const handleAt = useCallback((bookId: string, recordId: string, key: string) => (
    [...handlesRef.current].find((handle) => (
      handle.bookId === bookId && handle.recordId === recordId && handle.key === key
    ))
  ), []);

  const edited = useCallback(() => (
    inOrder(handlesRef.current).find((handle) => handle.focused) ?? pending()[0]
  ), [pending]);

  const flush = useCallback(async () => {
    const guardedSave = (handle: ValueHandle) => save(handle, true);
    const result = PendingEdits.saveAll(pending(), guardedSave, PendingEdits.restore);
    await saved();

    return result;
  }, [pending, save, saved]);

  useLayoutEffect(() => {
    flushRef.current = flush;
  });

  const [guard] = useState(() => new EditGuard(() => flushRef.current(), {
    hold: () => setLockedRef.current(true),
    release: () => setLockedRef.current(false),
  }));

  useEffect(() => () => {
    if (guard.busy) {
      setLockedRef.current(false);
    }
  }, [guard]);

  const {
    leaveQuestion, leaving, mayLeave, answerLeave,
  } = useBookLeave({ pending, save, saved });

  const typed = useCallback(() => typingRef.current.forEach((listener) => listener()), []);

  const onTyped = useCallback((listener: () => void) => {
    typingRef.current.add(listener);

    return () => {
      typingRef.current.delete(listener);
    };
  }, []);

  const saveAway = useCallback((handle: ValueHandle) => {
    save(handle).catch(reportBug);
  }, [save]);

  const actions = useMemo(() => ({
    register,
    save,
    flush,
    saved,
    pending,
    handleAt,
    leaving,
    guarded: (action: () => Promise<void>) => guard.run(action),
    mayLeave,
    answerLeave,
    saveOnLeaving: () => {
      const handle = edited();

      if (handle) {
        sendOnLeaving(handle);
      }
    },
    left: (handle: ValueHandle, to: FocusTarget | null) => {
      if (!leaving() && PendingEdits.savesOnLeaving(to)) {
        saveAway(handle);
      }
    },
    focusArrived: (at: FocusTarget) => {
      if (!PendingEdits.savesOnLeaving(at) || leaving() || lockedRef.current) {
        return;
      }

      pending().filter((handle) => !handle.focused).forEach(saveAway);
    },
    pageHidden: () => {
      const handle = edited();

      if (!leaving() && handle) {
        saveAway(handle);
      }
    },
    typed,
    onTyped,
    setStatus: (partId: string, status: PartStatus) => {
      flush().then((result) => {
        if (result.ok) {
          sendStatus(partId, status);

          return;
        }

        const reason = result.reason ?? i18n.t('notRespondingShort');
        show(i18n.t('notSaved', { reason }), true);
        redraw();
      }).catch(reportBug);
    },
  }), [register, save, flush, saved, pending, handleAt, guard, leaving, mayLeave, answerLeave,
    edited, sendOnLeaving, saveAway, sendStatus, i18n, show, redraw, typed, onTyped]);

  return useMemo(() => ({ ...actions, locked, leaveQuestion }), [actions, locked, leaveQuestion]);
};

export default useEditingValue;
