import {
  useCallback, useMemo, useRef, useState,
} from 'preact/hooks';
import BooksApi from '@api/books';
import useAliveRef from '@hooks/use-alive-ref';
import type { Review } from '@typings/review-context';
import { useApp } from '../app';
import { Opening } from './review-context';
import {
  entryOf, partToggled, recordOf, revealSelection, scanShown, selected,
} from './state';
import useBookList from './use-book-list';
import useBookOpening from './use-book-opening';
import useBookSwitch from './use-book-switch';
import useEntering from './use-entering';
import usePosition from './use-position';
import useProgress from './use-progress';
import useReviewStore from './use-review-store';

const useReviewValue = (): Review => {
  const { spec } = useApp().state;
  const { state, now, update } = useReviewStore();
  const aliveRef = useAliveRef();
  const listBooks = useBookList(update, aliveRef);

  const {
    openAt, reopen: reopenBook, takeDocument, bookTurn, openNow, takeValue,
  } = useBookOpening({ now, update, aliveRef });

  const [redrawn, setRedrawn] = useState(0);
  // WHY: the controls are drawn again from the state, so a change refused goes back in them.
  const redraw = useCallback(() => setRedrawn((count) => count + 1), []);
  const reopen = useCallback(async () => await reopenBook() === Opening.Opened, [reopenBook]);

  const { setDone, setStatus } = useProgress({
    now, update, bookTurn, reopen, redraw, aliveRef,
  });

  const entry = entryOf(state);
  const record = recordOf(state);
  const sendPosition = usePosition(entry?.name, record?.id);
  const [locked, setLockedNow] = useState(false);
  const lockedRef = useRef(false);

  const setLocked = useCallback((value: boolean) => {
    lockedRef.current = value;
    setLockedNow(value);
  }, []);

  const isLocked = useCallback(() => lockedRef.current, []);

  const { setBookLeaveCheck, chooseBook } = useBookSwitch({
    isLocked, openAt, sendPosition, redraw,
  });

  useEntering({
    listBooks, openAt, update, aliveRef,
  });

  const { bookId } = state;
  const scanUrl = useCallback((scan: string) => BooksApi.scanUrl(bookId, scan), [bookId]);

  const actions = useMemo(() => ({
    loadList: async () => (await listBooks()) ?? now().books,
    openBook: openAt,
    reopen,
    chooseBook,
    selectRecord: (index: number, reveal = true) => update((s) => selected(s, index, reveal)),
    showRecord: (index: number) => update((s) => revealSelection(selected(s, index))),
    setScan: (index: number) => update((s) => scanShown(s, index)),
    togglePart: (id: string) => update((s) => partToggled(s, id)),
    setDone,
    setStatus,
    takeDocument,
    openNow,
    takeValue,
    redraw,
    setLocked,
    setBookLeaveCheck,
  }), [listBooks, now, openAt, reopen, chooseBook, update, setDone, setStatus, takeDocument,
    openNow, takeValue, redraw, setLocked, setBookLeaveCheck]);

  return useMemo(() => ({
    ...state, spec, entry, record, locked, redrawn, scanUrl, ...actions,
  }), [state, spec, entry, record, locked, redrawn, scanUrl, actions]);
};

export default useReviewValue;
