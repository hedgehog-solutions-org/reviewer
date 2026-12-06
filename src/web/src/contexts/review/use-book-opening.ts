import { useCallback, useRef } from 'preact/hooks';
import type { Book } from '@typings/book';
import type { AliveRef } from '@hooks/use-alive-ref';
import { useTranslator } from '@i18n/provider';
import Messages from '@models/messages';
import type { OpenBook } from '@typings/review-context';
import type { ReviewState, TakenValue } from '@typings/state';
import { useNotice } from '../notice';
import { useServices } from '../services';
import useRequest from '../services/use-request';
import { Opening } from './review-context';
import { documentTaken, opened, valueTaken } from './state';
import type { Update } from './use-review-store';

export interface BookOpening {
  openAt(index: number, record?: number | string): Promise<Opening>;
  reopen(): Promise<Opening>;
  takeDocument(bookId: string, book: Book, version: string): void;
  openNow(): OpenBook;
  takeValue(book: OpenBook, value: TakenValue, version: string): void;
  bookTurn(): number;
}

interface Opened {
  readonly id: string;
  readonly name: string;
}

interface Needs {
  now(): ReviewState;
  update: Update;
  aliveRef: AliveRef;
}

const useBookOpening = ({ now, update, aliveRef }: Needs): BookOpening => {
  const { books } = useServices();
  const { run: read } = useRequest((id: string) => books.getById(id));
  const { show } = useNotice();
  const i18n = useTranslator();
  const requestRef = useRef(0);
  // WHY: counts each book put on screen, so an answer meant for an earlier one is known.
  const bookRef = useRef(0);
  const takenRef = useRef(0);

  const openEntry = useCallback(async (entry: Opened, record?: number | string) => {
    requestRef.current += 1;
    const request = requestRef.current;
    const taken = takenRef.current;
    const answer = await read(entry.id);

    if (!aliveRef.current || request !== requestRef.current) {
      return Opening.Dropped;
    }

    // WHY: a document handed in while this one was read is newer than it.
    if (entry.id === now().bookId && taken !== takenRef.current) {
      return Opening.Dropped;
    }

    if (!answer) {
      return Opening.NoAnswer;
    }

    if (!answer.ok) {
      const reason = new Messages(i18n).refusal(answer.refusal, answer.status);
      show(i18n.t('cannotOpen', { name: entry.name, reason }), true);

      return Opening.Refused;
    }

    bookRef.current += 1;
    update((state) => opened(state, entry.id, answer.data, record));

    return Opening.Opened;
  }, [now, update, aliveRef, read, show, i18n]);

  const openAt = useCallback((index: number, record?: number | string) => {
    const entry = now().books[index];

    if (!entry || entry.error) {
      return Promise.resolve(Opening.Refused);
    }

    return openEntry(entry, record);
  }, [now, openEntry]);

  const reopen = useCallback(async () => {
    const { bookId, document, recordIndex } = now();

    if (document === null) {
      return Opening.Refused;
    }

    // WHY: the open book is read again by its id: a list read again may have moved or dropped it.
    const entry = now().books.find((book) => book.id === bookId) ?? { id: bookId, name: bookId };

    return openEntry(entry, recordIndex);
  }, [now, openEntry]);

  const takeDocument = useCallback((bookId: string, book: Book, version: string) => {
    if (now().document === null || now().bookId !== bookId) {
      return;
    }

    bookRef.current += 1;
    takenRef.current += 1;
    update((state) => documentTaken(state, bookId, book, version));
  }, [now, update]);

  const bookTurn = useCallback(() => bookRef.current, []);

  const openNow = useCallback((): OpenBook => {
    const { bookId, version, document } = now();
    const shown = bookRef.current;

    return {
      bookId, version, document, isOpen: () => aliveRef.current && shown === bookRef.current,
    };
  }, [now, aliveRef]);

  const takeValue = useCallback((book: OpenBook, value: TakenValue, version: string) => {
    if (book.isOpen()) {
      update((state) => valueTaken(state, value, version));
    }
  }, [update]);

  return {
    openAt, reopen, takeDocument, bookTurn, openNow, takeValue,
  };
};

export default useBookOpening;
