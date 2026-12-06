import { useCallback, useLayoutEffect, useRef } from 'preact/hooks';
import Direction from '@domain/direction';
import { useTranslator } from '@i18n/provider';
import { countedBooks, next } from '@models/issue-slots';
import type { IssueMark, Slot, Slots } from '@typings/issue-slots';
import type { OpenBook } from '@typings/review-context';
import { useEditing } from '../editing';
import { useNotice } from '../notice';
import { Opening, useReview } from '../review';
import reportBug from '../services/report-bug';

export interface IssueMoves {
  goto(direction: Direction): void;
}

interface Needs {
  now(): Slot | null;
  slotsNow(): Slots;
  focusOn(mark: IssueMark): void;
  claimLanding(bookId: string | null): void;
}

interface Landing {
  readonly book: OpenBook | null;
  readonly dropped: boolean;
}

const NOT_LANDED: Landing = { book: null, dropped: false };

const useIssueMoves = ({
  now, slotsNow, focusOn, claimLanding,
}: Needs): IssueMoves => {
  const review = useReview();
  const { openBook, openNow } = review;
  const { flush, mayLeave, leaving } = useEditing();
  const { show } = useNotice();
  const i18n = useTranslator();
  const latestRef = useRef(review);

  useLayoutEffect(() => {
    latestRef.current = review;
  });

  const maySwitchBook = useCallback(() => !latestRef.current.locked && !leaving(), [leaving]);

  const saveHere = useCallback(async () => {
    const saved = await flush();

    if (saved.ok) {
      return true;
    }

    show(i18n.t('notSaved', { reason: saved.reason ?? i18n.t('notRespondingShort') }), true);

    return false;
  }, [flush, show, i18n]);

  const landIn = useCallback(async (index: number, bookId: string): Promise<Landing> => {
    if (openNow().bookId === bookId) {
      return { book: openNow(), dropped: false };
    }

    claimLanding(bookId);
    const opening = await openBook(index);
    const book = openNow();

    if (opening !== Opening.Opened || book.bookId !== bookId) {
      claimLanding(null);

      return { book: null, dropped: opening === Opening.Dropped };
    }

    return { book, dropped: false };
  }, [claimLanding, openBook, openNow]);

  const gotoBookWithIssues = useCallback(async (direction: Direction, from: OpenBook) => {
    const { books, bookIndex } = latestRef.current;
    const listed = countedBooks(books, bookIndex, slotsNow().marks.length);
    const count = listed.length;

    const tryStep = async (step: number, held: OpenBook): Promise<void> => {
      // WHY: a book the person opened meanwhile ends the walk: it is theirs now.
      if (step > count || !held.isOpen()) {
        return;
      }

      const index = (((bookIndex + direction * step) % count) + count) % count;
      const entry = listed[index];
      const usable = entry !== undefined && !entry.error && entry.issues > 0;
      const landing = usable ? await landIn(index, entry.id) : NOT_LANDED;

      // WHY: an opening dropped for one the person asked for meanwhile ends the walk.
      if (landing.dropped) {
        return;
      }

      const { book } = landing;
      const { marks } = book?.isOpen() ? slotsNow() : { marks: [] };
      const target = direction === Direction.Forward ? marks[0] : marks[marks.length - 1];

      if (target) {
        focusOn(target);
      } else {
        await tryStep(step + 1, book ?? held);
      }
    };

    await tryStep(1, from);
  }, [slotsNow, landIn, focusOn]);

  const gotoNow = useCallback(async (direction: Direction) => {
    const book = openNow();

    if (!book.document) {
      return;
    }

    if (next(slotsNow(), now(), direction)) {
      if (!await saveHere() || !book.isOpen()) {
        return;
      }

      const target = next(slotsNow(), now(), direction);

      if (target) {
        focusOn(target);
      }

      return;
    }

    if (!maySwitchBook() || !await mayLeave() || !book.isOpen()) {
      return;
    }

    await gotoBookWithIssues(direction, book);
  }, [openNow, slotsNow, now, saveHere, focusOn, maySwitchBook, mayLeave, gotoBookWithIssues]);

  const goto = useCallback((direction: Direction) => {
    gotoNow(direction).catch(reportBug);
  }, [gotoNow]);

  return { goto };
};

export default useIssueMoves;
