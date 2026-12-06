import type { RefObject } from 'preact';
import {
  useCallback, useEffect, useLayoutEffect, useRef,
} from 'preact/hooks';
import useAliveRef from '@hooks/use-alive-ref';
import { useTranslator } from '@i18n/provider';
import type { ChangeTarget } from '@models/commit/local-changes-model';
import { useEditing } from '../editing';
import { useNotice } from '../notice';
import { useReview } from '../review';
import reportBug from '../services/report-bug';
import { useSync } from '../sync';
import { CommitFocus } from './commit-context';
import CommitChoices from './commit-choices';
import type LateRefusals from './late-refusals';
import useLocalChanges from './use-local-changes';

interface Needs {
  readonly choicesRef: RefObject<CommitChoices | null>;
  readonly late: LateRefusals;
  hold(choices: CommitChoices): void;
  draw(choices: CommitChoices): void;
  close(): void;
}

type Open = (at?: ChangeTarget) => void;

const useCommitOpening = ({
  choicesRef, late, hold, draw, close,
}: Needs): Open => {
  const {
    view, busy, requestPush, take,
  } = useSync();

  const { bookId, document, openNow } = useReview();
  const { flush } = useEditing();
  const { show } = useNotice();
  const i18n = useTranslator();
  const readChanges = useLocalChanges();
  const aliveRef = useAliveRef();
  const viewRef = useRef(view);

  useLayoutEffect(() => {
    viewRef.current = view;
  });

  const start = useCallback(async (
    shownBook: string,
    parts: CommitChoices['parts'],
    at: ChangeTarget | undefined,
  ) => {
    const choices = new CommitChoices(shownBook);
    hold(choices);
    late.handTo(choices);
    choices.see(viewRef.current, parts);
    choices.focusOn(CommitFocus.Home);
    draw(choices);
    const read = await readChanges(shownBook);

    if (choicesRef.current !== choices || openNow().bookId !== shownBook) {
      return;
    }

    choices.loaded = true;

    if (read) {
      take(shownBook, read);
      choices.see(read, openNow().document?.parts ?? parts);
    }

    if (at) {
      choices.reveal(at);
    }

    draw(choices);
  }, [hold, late, choicesRef, draw, readChanges, openNow, take]);

  const opening = useCallback(async (at?: ChangeTarget) => {
    if (!openNow().document) {
      return;
    }

    if (!choicesRef.current) {
      const saved = await flush();

      if (!aliveRef.current) {
        return;
      }

      if (!saved.ok) {
        show(i18n.t('notSaved', { reason: saved.reason ?? i18n.t('notRespondingShort') }), true);

        return;
      }

      const book = openNow();

      if (!book.document || choicesRef.current) {
        return;
      }

      await start(book.bookId, book.document.parts, at);

      return;
    }

    const choices = choicesRef.current;

    if (!at || !choices) {
      return;
    }

    choices.reveal(at);
    draw(choices);
  }, [openNow, choicesRef, flush, aliveRef, show, i18n, start, draw]);

  const openingRef = useRef(opening);

  useLayoutEffect(() => {
    openingRef.current = opening;
  });

  // WHY: one function for the page's life, so what holds it is not drawn again.
  const open = useCallback((at?: ChangeTarget) => {
    openingRef.current(at).catch(reportBug);
  }, []);

  useLayoutEffect(() => {
    late.keepOnly(bookId);
  }, [late, bookId]);

  useLayoutEffect(() => {
    const choices = choicesRef.current;

    if (!choices) {
      return;
    }

    if (!document || bookId !== choices.bookId) {
      close();

      return;
    }

    choices.see(view, document.parts);
    draw(choices);
  }, [choicesRef, view, document, bookId, close, draw]);

  useLayoutEffect(() => {
    const choices = choicesRef.current;

    if (choices) {
      draw(choices);
    }
  }, [choicesRef, busy, draw]);

  const pushedRef = useRef(requestPush);

  useEffect(() => {
    if (requestPush === pushedRef.current) {
      return;
    }

    pushedRef.current = requestPush;
    open();
  }, [requestPush, open]);

  return open;
};

export default useCommitOpening;
