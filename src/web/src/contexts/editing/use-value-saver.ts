import { useCallback, useRef } from 'preact/hooks';
import type { ValueChange } from '@typings/book';
import { useTranslator } from '@i18n/provider';
import Messages from '@models/messages';
import type { OpenBook } from '@typings/review-context';
import type { SaveResult } from '@typings/save-result';
import type { ValueHandle } from '@typings/value-handle';
import { useNotice } from '../notice';
import { useReview } from '../review';
import { useServices } from '../services';
import useRequest from '../services/use-request';

const SAVED: SaveResult = { ok: true };

export interface ValueSaver {
  save(handle: ValueHandle, guard?: boolean): Promise<SaveResult>;
  saved(): Promise<unknown>;
  sendOnLeaving(handle: ValueHandle): void;
}

interface Asked {
  readonly handle: ValueHandle;
  readonly bookId: string;
  readonly record: string;
  readonly key: string;
  readonly text: string;
}

interface Waiting {
  readonly text: string;
  readonly job: Promise<SaveResult>;
}

const askedOf = (handle: ValueHandle): Asked => ({
  handle, bookId: handle.bookId, record: handle.recordId, key: handle.key, text: handle.text(),
});

const placeIn = (book: OpenBook, asked: Asked): number => (
  book.bookId === asked.bookId && book.document ? book.document.indexOf(asked.record) : -1
);

const changeOf = (asked: Asked, version: string): ValueChange => ({
  version, record: asked.record, key: asked.key, value: asked.text,
});

const tidy = (handle: ValueHandle): void => {
  if (!handle.focused && !handle.changed) {
    handle.revert();
  }
};

const useValueSaver = (): ValueSaver => {
  const { openNow, takeValue, reopen } = useReview();
  const { books } = useServices();

  const { run: send } = useRequest((id: string, change: ValueChange) => (
    books.updateValue(id, change)
  ));

  const { show } = useNotice();
  const i18n = useTranslator();
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const waitingRef = useRef(new Map<ValueHandle, Waiting>());

  const saveNow = useCallback(async (asked: Asked, guard: boolean): Promise<SaveResult> => {
    const { handle, text, key } = asked;
    const book = openNow();
    const recordIndex = placeIn(book, asked);

    // WHY: a value is saved only to the book and record it was drawn for, never to another.
    if (recordIndex === -1) {
      return SAVED;
    }

    if (text === handle.savedText()) {
      tidy(handle);

      return SAVED;
    }

    const answer = await send(asked.bookId, changeOf(asked, book.version));

    if (!answer) {
      if (!guard) {
        show(i18n.t('notSavedRetry'), true);
      }

      return { ok: false, reason: `${i18n.t('notRespondingShort')}.` };
    }

    // WHY: an answer still holds for its book read again meanwhile, never for another book.
    const fresh = book.isOpen() ? book : openNow();

    if (!fresh.isOpen() || fresh.bookId !== asked.bookId) {
      return SAVED;
    }

    if (answer.ok) {
      handle.markSaved(text);
      const at = fresh === book ? recordIndex : placeIn(fresh, asked);

      if (at !== -1) {
        takeValue(fresh, { recordIndex: at, key, text }, answer.data.version);
      }

      tidy(handle);

      return SAVED;
    }

    if (answer.conflict) {
      if (!guard) {
        show(i18n.t('conflictEdit'), true);
        await reopen();
      }

      return { ok: false, reason: i18n.t('conflictReason') };
    }

    const reason = new Messages(i18n).refusal(answer.refusal, answer.status);

    if (!guard) {
      show(i18n.t('notSaved', { reason }), true);

      // WHY: what was typed after the refused text is kept, for the next save to send.
      if (handle.text() === text) {
        handle.revert();
      }
    }

    return { ok: false, reason: Messages.asSentence(reason) };
  }, [openNow, takeValue, reopen, send, show, i18n]);

  const save = useCallback((handle: ValueHandle, guard = false) => {
    // WHY: what is sent is decided as the save is asked for: the value may be gone by its turn.
    const asked = askedOf(handle);
    const waiting = waitingRef.current.get(handle);

    if (waiting?.text === asked.text) {
      return waiting.job;
    }

    const job = queueRef.current.then(() => saveNow(asked, guard));
    // WHY: a failed save is its caller's to handle; the saves after it still run.
    queueRef.current = job.then(() => undefined, () => undefined);
    waitingRef.current.set(handle, { text: asked.text, job });

    const over = () => {
      if (waitingRef.current.get(handle)?.job === job) {
        waitingRef.current.delete(handle);
      }
    };

    job.then(over, over);

    return job;
  }, [saveNow]);

  const saved = useCallback(() => queueRef.current, []);

  const sendOnLeaving = useCallback((handle: ValueHandle) => {
    const book = openNow();
    const asked = askedOf(handle);

    if (placeIn(book, asked) !== -1 && handle.changed) {
      books.sendValue(asked.bookId, changeOf(asked, book.version));
    }
  }, [openNow, books]);

  return { save, saved, sendOnLeaving };
};

export default useValueSaver;
