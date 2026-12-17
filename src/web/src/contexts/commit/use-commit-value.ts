import {
  useCallback, useLayoutEffect, useMemo, useRef, useState,
} from 'preact/hooks';
import { KeptSide } from '@domain/sync';
import PushMessage from '@models/commit/push-message';
import type {
  Commit, CommitSheet, SaidMessage, ShownInBook,
} from '@typings/commit-context';
import { useDetails } from '../details';
import { useReview } from '../review';
import reportBug from '../services/report-bug';
import { useSync } from '../sync';
import { CardAction, CommitFocus } from './commit-context';
import type CommitChoices from './commit-choices';
import commitSheet from './commit-sheet';
import LateRefusals from './late-refusals';
import useChangeActions from './use-change-actions';
import useCommitOpening from './use-commit-opening';

const useCommitValue = (): Commit => {
  const { busy, push: sendPush } = useSync();

  const {
    bookId, locked, openParts, openNow, showRecord, togglePart,
  } = useReview();

  const { edit: editDetails } = useDetails();
  const choicesRef = useRef<CommitChoices | null>(null);
  const [late] = useState(() => new LateRefusals());
  // WHY: kept beside the dialog, so a message typed and not sent is there when it opens again.
  const messageRef = useRef<SaidMessage | null>(null);
  const [sheet, setSheet] = useState<CommitSheet | null>(null);
  const [shownInBook, setShownInBook] = useState<ShownInBook | null>(null);
  const latestRef = useRef({ busy, locked, openParts });

  useLayoutEffect(() => {
    latestRef.current = { busy, locked, openParts };
  });

  const draw = useCallback((choices: CommitChoices) => {
    if (choicesRef.current === choices) {
      setSheet(commitSheet(choices, latestRef.current.busy));
    }
  }, []);

  const close = useCallback(() => {
    const choices = choicesRef.current;

    if (!choices) {
      return;
    }

    choicesRef.current = null;
    choices.cards.closed();
    setSheet(null);
  }, []);

  const hold = useCallback((choices: CommitChoices) => {
    choicesRef.current = choices;
  }, []);

  const open = useCommitOpening({
    choicesRef, late, hold, draw, close,
  });

  const {
    undo, resolve, sendAgain, remove,
  } = useChangeActions({ choicesRef, late, draw });

  const change = useCallback((apply: (choices: CommitChoices) => void) => {
    const choices = choicesRef.current;

    if (!choices) {
      return;
    }

    apply(choices);
    draw(choices);
  }, [draw]);

  const showInBook = useCallback((key: string, editing: boolean) => {
    const item = choicesRef.current?.item(key);

    if (!item || latestRef.current.locked) {
      return;
    }

    const record = 'record' in item ? item.record : item.change.record;
    const part = 'record' in item ? undefined : item.change.part;
    close();

    const next = (shown: Omit<ShownInBook, 'tick'>) => setShownInBook((was) => (
      { ...shown, tick: (was?.tick ?? 0) + 1 }
    ));

    if (record === undefined) {
      if (part === undefined) {
        return;
      }

      if (!latestRef.current.openParts.has(part)) {
        togglePart(part);
      }

      next({ record: null, part, editing: false });

      return;
    }

    const index = openNow().document?.indexOf(record) ?? -1;

    if (index === -1) {
      return;
    }

    showRecord(index);
    next({ record: index, part: null, editing });
  }, [close, togglePart, openNow, showRecord]);

  const message = useCallback(() => (
    messageRef.current?.bookId === openNow().bookId ? messageRef.current.text : ''
  ), [openNow]);

  const setMessage = useCallback((text: string) => {
    messageRef.current = { bookId: openNow().bookId, text };
  }, [openNow]);

  useLayoutEffect(() => {
    messageRef.current = null;
  }, [bookId]);

  const push = useCallback(() => {
    const choices = choicesRef.current;
    const selection = choices?.selection;

    if (!choices || !selection || !commitSheet(choices, latestRef.current.busy).pushable) {
      return;
    }

    const keys = [...selection.keys];
    const said = messageRef.current;
    close();

    sendPush(keys, PushMessage.sent(said?.text ?? '')).then((taken) => {
      // WHY: what was said is gone once the repository took the push; a push that failed keeps it.
      if (taken && messageRef.current === said) {
        messageRef.current = null;
      }
    }).catch(reportBug);
  }, [close, sendPush]);

  const actions = useMemo(() => ({
    open,
    close,
    select: (id: string) => change((choices) => choices.select(id)),
    tick: (id: string) => change((choices) => choices.tick(id)),
    foldRejected: () => change((choices) => choices.foldRejected()),
    toggleFields: (key: string) => change((choices) => choices.cards.toggle(key)),
    askSendAgain: (key: string) => change((choices) => {
      choices.cards.confirm(key);
      choices.focusOn(CommitFocus.Action, key, CardAction.ConfirmSendAgain);
    }),
    cancelSendAgain: (key: string) => change((choices) => {
      choices.cards.cancel(key);
      choices.focusOn(CommitFocus.Action, key, CardAction.SendAgain);
    }),
    sendAgain,
    askRemove: (key: string) => change((choices) => {
      choices.cards.confirm(key, true);
      choices.focusOn(CommitFocus.Action, key, CardAction.ConfirmRemove);
    }),
    cancelRemove: (key: string) => change((choices) => {
      choices.cards.cancel(key);
      choices.focusOn(CommitFocus.Action, key, CardAction.Remove);
    }),
    remove,
    undo,
    keepMine: (key: string) => resolve(key, KeptSide.Mine),
    takeTheirs: (key: string) => resolve(key, KeptSide.Theirs),
    show: (key: string) => showInBook(key, false),
    edit: (key: string) => showInBook(key, true),
    editDetails,
    message,
    setMessage,
    push,
  }), [open, close, change, sendAgain, remove, undo, resolve, showInBook, editDetails, message,
    setMessage, push]);

  return useMemo(() => ({
    ...actions, sheet, shown: sheet !== null, shownInBook,
  }), [actions, sheet, shownInBook]);
};

export default useCommitValue;
