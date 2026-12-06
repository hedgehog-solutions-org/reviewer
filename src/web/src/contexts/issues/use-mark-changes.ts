import { type RefObject } from 'preact';
import { useCallback, useLayoutEffect, useRef } from 'preact/hooks';
import { MarkKind } from '@domain/marked-text';
import {
  afterDismiss, dismissed, markAt, marked, slotOf,
} from '@models/issue-slots';
import type {
  Selected, Slot, Slots, ValuePlace,
} from '@typings/issue-slots';
import type { ValueHandle } from '@typings/value-handle';
import { useEditing } from '../editing';
import { useReview } from '../review';
import reportBug from '../services/report-bug';

export interface MarkChanges {
  dismiss(): void;
  mark(kind: MarkKind): void;
}

interface Needs {
  now(): Slot | null;
  set(slot: Slot | null): void;
  slotsNow(): Slots;
  recount(): void;
  selectedRef: RefObject<Selected | null>;
}

const useMarkChanges = ({
  now, set, slotsNow, recount, selectedRef,
}: Needs): MarkChanges => {
  const { locked, handleAt, save } = useEditing();
  const { openNow } = useReview();
  const lockedRef = useRef(locked);
  const dismissingRef = useRef(false);

  useLayoutEffect(() => {
    lockedRef.current = locked;
  }, [locked]);

  const handleOf = useCallback(({ record, key }: ValuePlace) => {
    const { bookId, document } = openNow();
    const recordId = document?.entries[record]?.record.id;

    return recordId === undefined ? undefined : handleAt(bookId, recordId, key);
  }, [openNow, handleAt]);

  const rewrite = useCallback(async (handle: ValueHandle, text: string) => {
    handle.write(text);
    recount();
    await save(handle);
    // WHY: a refused save puts the value back without an input event: count it again.
    recount();
  }, [recount, save]);

  const dismiss = useCallback(() => {
    const mark = markAt(slotsNow(), now());

    if (dismissingRef.current || lockedRef.current) {
      return;
    }

    if (!mark || mark.kind === MarkKind.Unreadable) {
      return;
    }

    const handle = handleOf(mark);

    if (!handle) {
      return;
    }

    dismissingRef.current = true;
    set(afterDismiss(slotOf(mark)));

    rewrite(handle, dismissed(handle.text(), mark.idx))
      .finally(() => {
        dismissingRef.current = false;
      })
      .catch(reportBug);
  }, [slotsNow, now, set, handleOf, rewrite]);

  const mark = useCallback((kind: MarkKind) => {
    const selected = selectedRef.current;

    if (!selected || lockedRef.current) {
      return;
    }

    const handle = handleOf(selected);
    const result = handle && marked(handle.text(), selected, kind);

    if (!handle || !result) {
      return;
    }

    set({
      record: selected.record, key: selected.key, idx: result.idx, vacant: false,
    });

    rewrite(handle, result.text).catch(reportBug);
  }, [selectedRef, set, handleOf, rewrite]);

  return { dismiss, mark };
};

export default useMarkChanges;
