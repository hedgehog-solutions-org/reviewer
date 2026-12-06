import { type RefObject } from 'preact';
import { useCallback, useLayoutEffect, useRef } from 'preact/hooks';
import type { Answer } from '@api/answer';
import { KeptSide } from '@domain/sync';
import type { SyncView, UndoTarget } from '@typings/sync';
import { useTranslator } from '@i18n/provider';
import Messages from '@models/messages';
import { useNotice } from '../notice';
import { useReview } from '../review';
import { useServices } from '../services';
import reportBug from '../services/report-bug';
import useRequest from '../services/use-request';
import { SyncAction, useSync } from '../sync';
import { CommitFocus } from './commit-context';
import type CommitChoices from './commit-choices';
import type LateRefusals from './late-refusals';
import { changeOf, isConflict, isRejected } from './commit-choices';
import useLocalChanges from './use-local-changes';

type Request = (bookId: string) => Promise<Answer<SyncView> | null>;

export interface ChangeActions {
  undo(key: string): void;
  resolve(key: string, keep: KeptSide): void;
  sendAgain(key: string): void;
  remove(key: string): void;
}

interface Needs {
  readonly choicesRef: RefObject<CommitChoices | null>;
  readonly late: LateRefusals;
  draw(choices: CommitChoices): void;
}

const useChangeActions = ({ choicesRef, late, draw }: Needs): ChangeActions => {
  const { sync } = useServices();

  const {
    guarded, take, reread, busy,
  } = useSync();

  const { openNow } = useReview();
  const { show } = useNotice();
  const i18n = useTranslator();
  const readChanges = useLocalChanges();
  const { run: sendUndo } = useRequest((id: string, target: UndoTarget) => sync.undo(id, target));

  const { run: sendResolve } = useRequest((id: string, record: string, keep: KeptSide) => (
    sync.resolve(id, record, keep)
  ));

  const { run: sendAgainOf } = useRequest((id: string, target: UndoTarget) => (
    sync.sendAgain(id, target)
  ));

  const { run: sendRemove } = useRequest((id: string, record: string) => sync.remove(id, record));
  const busyRef = useRef(busy);

  useLayoutEffect(() => {
    busyRef.current = busy;
  });

  const act = useCallback(async (choices: CommitChoices, key: string, request: Request) => {
    if (!openNow().document || !choices.cards.begin(key, busyRef.current)) {
      return;
    }

    choices.focusOn(CommitFocus.Home);
    draw(choices);

    // WHY: a closed dialog's card cannot say it, so it is said now and kept for the next opening.
    const say = (message: string) => {
      const shown = choicesRef.current;

      if (shown === choices) {
        choices.cards.fail(key, message);

        return;
      }

      show(message, true);

      if (shown?.bookId !== choices.bookId) {
        late.keep(choices.bookId, key, message);

        return;
      }

      // WHY: the dialog was opened again meanwhile: its own card says it.
      shown.cards.fail(key, message);
      draw(shown);
    };

    try {
      await guarded(SyncAction.Change, async (bookId) => {
        const book = openNow();
        const answer = await request(bookId);

        if (!book.isOpen()) {
          return;
        }

        if (!answer) {
          say(`${i18n.t('notRespondingShort')}.`);
        }

        if (answer?.ok) {
          take(bookId, answer.data);
          await reread(bookId);

          return;
        }

        if (answer) {
          say(Messages.asSentence(new Messages(i18n).refusal(answer.refusal, answer.status)));
        }

        // WHY: the file may have changed underneath, so the changes are read again.
        const fresh = await readChanges(bookId);

        if (fresh) {
          take(bookId, fresh);
        }
      });
    } finally {
      choices.cards.end();
      draw(choices);
    }
  }, [openNow, draw, choicesRef, show, late, guarded, i18n, take, reread, readChanges]);

  const run = useCallback((key: string, request: (choices: CommitChoices) => Request | null) => {
    const choices = choicesRef.current;
    const asked = choices && request(choices);

    if (choices && asked) {
      act(choices, key, asked).catch(reportBug);
    }
  }, [choicesRef, act]);

  return {
    undo: useCallback((key: string) => run(key, (choices) => {
      const item = choices.item(key);
      const change = item ? changeOf(item) : null;

      return change?.undoable ? (id) => sendUndo(id, change.undo) : null;
    }), [run, sendUndo]),
    resolve: useCallback((key: string, keep: KeptSide) => run(key, (choices) => {
      const item = choices.item(key);

      return item && isConflict(item) ? (id) => sendResolve(id, item.record, keep) : null;
    }), [run, sendResolve]),
    sendAgain: useCallback((key: string) => run(key, (choices) => {
      const item = choices.item(key);
      const target = item && 'sendAgain' in item ? item.sendAgain : null;

      return target ? (id) => sendAgainOf(id, target) : null;
    }), [run, sendAgainOf]),
    remove: useCallback((key: string) => run(key, (choices) => {
      const item = choices.item(key);
      const removable = item && isRejected(item) && item.removable;

      return removable ? (id) => sendRemove(id, item.record) : null;
    }), [run, sendRemove]),
  };
};

export default useChangeActions;
