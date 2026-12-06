import {
  useCallback, useLayoutEffect, useMemo, useRef, useState,
} from 'preact/hooks';
import {
  markAt, markable, position, retyped, slotOf, slotsOf, textAt, valuesOf,
} from '@models/issue-slots';
import type {
  IssueMark, Selected, Slot, Slots, ValuePlace,
} from '@typings/issue-slots';
import type { FocusRequest, Issues } from '@typings/issues-context';
import { useEditing } from '../editing';
import { useReview } from '../review';
import useIssueMoves from './use-issue-moves';
import useMarkChanges from './use-mark-changes';

const NO_SLOTS: Slots = { values: [], marks: [] };

const sameSlot = (a: Slot | null, b: Slot | null): boolean => (
  a === b || (a !== null && b !== null && a.record === b.record && a.key === b.key
    && a.idx === b.idx && a.vacant === b.vacant)
);

const sameSelected = (a: Selected | null, b: Selected | null): boolean => (
  a === b || (a !== null && b !== null && a.record === b.record && a.key === b.key
    && a.start === b.start && a.end === b.end)
);

const sameSlots = (a: Slots, b: Slots): boolean => a.values.length === b.values.length
  && a.values.every((value, i) => {
    const other = b.values[i];

    return other !== undefined && value.record === other.record && value.key === other.key
      && value.text === other.text;
  });

const useIssuesValue = (): Issues => {
  const {
    document, landed, openNow, selectRecord,
  } = useReview();

  const { pending } = useEditing();
  const [current, setCurrentState] = useState<Slot | null>(null);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [request, setRequest] = useState<FocusRequest | null>(null);
  const [slots, setSlots] = useState<Slots>(NO_SLOTS);
  const currentRef = useRef<Slot | null>(null);
  const selectedRef = useRef<Selected | null>(null);
  const claimedRef = useRef<string | null>(null);
  const landedRef = useRef(landed?.tick ?? 0);

  const set = useCallback((slot: Slot | null) => {
    if (sameSlot(currentRef.current, slot)) {
      return;
    }

    currentRef.current = slot;
    setCurrentState(slot);
  }, []);

  const now = useCallback(() => currentRef.current, []);

  const slotsNow = useCallback((): Slots => {
    const book = openNow();

    if (!book.document) {
      return NO_SLOTS;
    }

    const texts = new Map(pending()
      .filter((handle) => handle.bookId === book.bookId)
      .map((handle) => [`${handle.recordId} ${handle.key}`, handle.text()]));

    const { entries } = book.document;

    return slotsOf(valuesOf(book.document, ({ record, key }) => (
      texts.get(`${entries[record]?.record.id ?? ''} ${key}`)
    )));
  }, [openNow, pending]);

  const recount = useCallback(() => {
    const counted = slotsNow();
    setSlots((before) => (sameSlots(before, counted) ? before : counted));
  }, [slotsNow]);

  // WHY: typing changes one value: counting the whole book on each key is too slow for a long one.
  const recountValue = useCallback((place: ValuePlace, text: string) => {
    setSlots((before) => retyped(before, place, text));
  }, []);

  const ask = useCallback((slot: Slot, caret: boolean) => {
    setRequest((before) => ({ slot, caret, tick: (before?.tick ?? 0) + 1 }));
  }, []);

  const focusOn = useCallback((mark: IssueMark) => {
    const slot = slotOf(mark);
    set(slot);
    selectRecord(slot.record);
    ask(slot, true);
  }, [set, selectRecord, ask]);

  const claimLanding = useCallback((bookId: string | null) => {
    claimedRef.current = bookId;
  }, []);

  useLayoutEffect(() => {
    if (document) {
      recount();
    } else {
      setSlots(NO_SLOTS);
    }
  }, [document, recount]);

  // WHY: a book opened afresh lands before its first issue, as the old page's opening did.
  useLayoutEffect(() => {
    const tick = landed?.tick ?? 0;

    if (!landed || tick === landedRef.current) {
      return;
    }

    landedRef.current = tick;
    const claimed = claimedRef.current;
    claimedRef.current = null;

    if (claimed !== null && claimed === openNow().bookId) {
      return;
    }

    set(null);
    const [first] = slotsNow().marks;

    if (landed.placed || !first) {
      return;
    }

    const slot = slotOf(first, true);
    set(slot);

    if ((openNow().document?.parts.length ?? 0) > 1) {
      return;
    }

    selectRecord(slot.record);
    ask(slot, false);
  }, [landed, set, slotsNow, openNow, selectRecord, ask]);

  const follow = useCallback((slot: Slot | null, chosen: Selected | null) => {
    if (slot) {
      set(slot);
    }

    if (sameSelected(selectedRef.current, chosen)) {
      return;
    }

    selectedRef.current = chosen;
    setSelected(chosen);
  }, [set]);

  const { goto } = useIssueMoves({
    now, slotsNow, focusOn, claimLanding,
  });

  const { dismiss, mark } = useMarkChanges({
    now, set, slotsNow, recount, selectedRef,
  });

  return useMemo(() => {
    const canMark = selected !== null && markable(selected, textAt(slots, selected));

    return {
      position: position(slots, current),
      total: slots.marks.length,
      current,
      currentMark: markAt(slots, current),
      canMark,
      canWrap: canMark && selected !== null && selected.start < selected.end,
      request,
      goto,
      dismiss,
      mark,
      follow,
      recount,
      recountValue,
    };
  }, [slots, current, selected, request, goto, dismiss, mark, follow, recount, recountValue]);
};

export default useIssuesValue;
