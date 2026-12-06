import {
  useCallback, useLayoutEffect, useRef, useState,
} from 'preact/hooks';
import useAliveRef from '@hooks/use-alive-ref';
import { useTranslator } from '@i18n/provider';
import Messages from '@models/messages';
import type { OpenBook } from '@typings/review-context';
import { GuardOutcome, useEditing } from '../editing';
import { useNotice } from '../notice';
import { useReview } from '../review';
import { useServices } from '../services';
import reportBug from '../services/report-bug';
import useRequest from '../services/use-request';
import type { SyncAction } from './sync-context';

export interface ActionGuard {
  readonly acting: SyncAction | null;
  guarded(action: SyncAction, run: (bookId: string) => Promise<void>): Promise<boolean>;
  still(bookId: string): boolean;
  takeFreshBook(bookId: string): Promise<boolean>;
  reread(bookId: string): Promise<boolean>;
  unanswered(): void;
}

const useActionGuard = (supersede: () => void): ActionGuard => {
  const review = useReview();
  const { openNow, takeDocument } = review;
  const { guarded: guard, leaving } = useEditing();
  const { books } = useServices();
  const { run: readBook } = useRequest((id: string) => books.getById(id));
  const { show } = useNotice();
  const i18n = useTranslator();
  const aliveRef = useAliveRef();
  const [acting, setActing] = useState<SyncAction | null>(null);
  const runningRef = useRef(false);
  // WHY: the book an action was started on: its answer is shown only while that one is open.
  const actingRef = useRef<OpenBook | null>(null);
  const booksRef = useRef(review.books);

  useLayoutEffect(() => {
    booksRef.current = review.books;
  });

  const unanswered = useCallback(() => show(i18n.t('notRespondingShort'), true), [show, i18n]);

  const still = useCallback((bookId: string) => {
    const book = actingRef.current;

    // WHY: a page left applies no answer: the transcript is only released.
    return aliveRef.current && book !== null && book.bookId === bookId && book.isOpen();
  }, [aliveRef]);

  const takeFreshBook = useCallback(async (bookId: string) => {
    const running = actingRef.current !== null;
    const answer = await readBook(bookId);
    let opened = false;

    if (!answer) {
      unanswered();
    } else if (!answer.ok) {
      const name = booksRef.current.find((book) => book.id === bookId)?.name ?? bookId;
      const reason = new Messages(i18n).refusal(answer.refusal, answer.status);
      show(i18n.t('cannotOpen', { name, reason }), true);
    } else if (aliveRef.current && openNow().bookId === bookId && openNow().document) {
      takeDocument(bookId, answer.data.book, answer.data.version);
      opened = true;
    }

    if (running) {
      actingRef.current = opened ? openNow() : null;
    }

    return opened;
  }, [readBook, unanswered, i18n, show, aliveRef, openNow, takeDocument]);

  const reread = useCallback(async (bookId: string) => {
    const book = openNow();

    if (leaving() || book.bookId !== bookId || !book.document) {
      return false;
    }

    return takeFreshBook(bookId);
  }, [openNow, leaving, takeFreshBook]);

  const guarded = useCallback(async (
    action: SyncAction,
    run: (bookId: string) => Promise<void>,
  ) => {
    const { bookId, document } = openNow();

    if (runningRef.current || !document) {
      return false;
    }

    runningRef.current = true;
    supersede();
    setActing(action);

    try {
      const result = await guard(() => {
        actingRef.current = openNow();

        return run(bookId);
      });

      if (result.outcome === GuardOutcome.Refused) {
        show(i18n.t('notSaved', { reason: result.reason ?? i18n.t('notRespondingShort') }), true);
      }

      return result.outcome === GuardOutcome.Done;
    } catch (error) {
      reportBug(error);
      unanswered();

      return false;
    } finally {
      actingRef.current = null;
      runningRef.current = false;

      if (aliveRef.current) {
        setActing(null);
      }
    }
  }, [openNow, supersede, guard, show, i18n, unanswered, aliveRef]);

  return {
    acting, guarded, still, takeFreshBook, reread, unanswered,
  };
};

export default useActionGuard;
