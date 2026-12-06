import { useCallback } from 'preact/hooks';
import type { Refusal } from '@typings/app';
import type { PartStatus } from '@domain/book';
import type { DoneChange, StatusChange } from '@typings/book';
import type { AliveRef } from '@hooks/use-alive-ref';
import { useTranslator } from '@i18n/provider';
import Messages from '@models/messages';
import type { ReviewState } from '@typings/state';
import { useNotice } from '../notice';
import { useServices } from '../services';
import reportBug from '../services/report-bug';
import useRequest from '../services/use-request';
import { statusTaken, ticked } from './state';
import type { Update } from './use-review-store';

export interface Progress {
  setDone(recordIndex: number, done: boolean): void;
  setStatus(partId: string, status: PartStatus): void;
}

interface Needs {
  now(): ReviewState;
  update: Update;
  bookTurn(): number;
  reopen(): Promise<boolean>;
  redraw(): void;
  aliveRef: AliveRef;
}

const useProgress = ({
  now, update, bookTurn, reopen, redraw, aliveRef,
}: Needs): Progress => {
  const { books } = useServices();

  const { run: sendDone } = useRequest((id: string, change: DoneChange) => (
    books.updateDone(id, change)
  ));

  const { run: sendStatus } = useRequest((id: string, change: StatusChange) => (
    books.updateStatus(id, change)
  ));

  const { show } = useNotice();
  const i18n = useTranslator();

  const stillOpen = useCallback((book: number) => (
    aliveRef.current && book === bookTurn()
  ), [aliveRef, bookTurn]);

  const refused = useCallback((refusal: Refusal | null) => {
    show(new Messages(i18n).notSaved(refusal), true);
    redraw();
  }, [show, i18n, redraw]);

  const setDone = useCallback((recordIndex: number, done: boolean) => {
    const { document, bookId } = now();
    const record = document?.entries[recordIndex]?.record;

    if (!record) {
      return;
    }

    sendDone(bookId, { record: record.id, done }).then((answer) => {
      // WHY: the server's list of records done holds for the book even after it was read again.
      if (!aliveRef.current || now().bookId !== bookId) {
        return;
      }

      if (answer?.ok) {
        update((state) => ticked(state, record.id, done, answer.data.done));
      } else {
        refused(answer?.refusal ?? null);
      }
    }).catch(reportBug);
  }, [now, update, aliveRef, sendDone, refused]);

  const setStatus = useCallback((partId: string, status: PartStatus) => {
    const { document, bookId, version } = now();

    if (!document) {
      return;
    }

    const book = bookTurn();

    sendStatus(bookId, { version, part: partId, status }).then(async (answer) => {
      if (!stillOpen(book)) {
        return;
      }

      if (answer?.ok) {
        update((state) => statusTaken(state, partId, status, answer.data.version));
      } else if (answer?.conflict) {
        show(i18n.t('conflictStatus'), true);
        await reopen();
        // WHY: the choice refused goes back to what the book read again holds.
        redraw();
      } else {
        refused(answer?.refusal ?? null);
      }
    }).catch(reportBug);
  }, [now, update, bookTurn, sendStatus, stillOpen, refused, show, i18n, reopen, redraw]);

  return { setDone, setStatus };
};

export default useProgress;
