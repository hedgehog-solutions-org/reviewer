import { useCallback, useMemo, useRef } from 'preact/hooks';
import type { Answer } from '@api/answer';
import { type Pulled, RefusalCode, type SyncView } from '@domain/sync';
import { useTranslator } from '@i18n/provider';
import Messages from '@models/messages';
import SyncReport from '@models/sync/sync-report';
import WaitWords from '@models/sync/wait-words';
import { useNotice } from '../notice';
import { useReview } from '../review';
import { useServices } from '../services';
import useRequest from '../services/use-request';
import { useSignIn } from '../sign-in';
import { type Publisher, SyncAction } from './sync-context';
import type { ActionGuard } from './use-action-guard';
import SyncPauses from './sync-pauses';
import type { RepositoryViewState } from './use-repository-view';

export interface SyncActions {
  pull(): Promise<void>;
  push(only?: readonly string[]): Promise<void>;
  keepLocal(): Promise<void>;
  publish(): Promise<void>;
  signInFirst(): Promise<boolean>;
  setPublisher(run: Publisher | null): void;
}

interface Needs {
  viewNow: RepositoryViewState['viewNow'];
  showView: RepositoryViewState['show'];
  closed: RepositoryViewState['closed'];
  answered: RepositoryViewState['answered'];
  refresh: RepositoryViewState['refresh'];
  listed: RepositoryViewState['listed'];
  guarded: ActionGuard['guarded'];
  still: ActionGuard['still'];
  takeFreshBook: ActionGuard['takeFreshBook'];
  reread: ActionGuard['reread'];
  unanswered: ActionGuard['unanswered'];
}

const useSyncActions = ({
  viewNow, showView, closed, answered, refresh, listed,
  guarded, still, takeFreshBook, reread, unanswered,
}: Needs): SyncActions => {
  const { openNow, loadList } = useReview();
  const { sync, repositories } = useServices();
  const { ask } = useSignIn();
  const { show } = useNotice();
  const i18n = useTranslator();
  const report = useMemo(() => new SyncReport(i18n), [i18n]);
  const { run: sendPull } = useRequest((id: string) => sync.pull(id));

  const { run: sendPush } = useRequest((id: string, only?: readonly string[]) => (
    sync.push(id, only)
  ));

  const { run: sendUnlink } = useRequest((id: string) => sync.unlink(id));
  const { run: readList } = useRequest(() => repositories.getAll());
  const publisherRef = useRef<Publisher | null>(null);

  const title = useCallback((id: string) => openNow().document?.part(id)?.title ?? '', [openNow]);

  const fail = useCallback((key: string, answer: Answer<unknown>, first: Pulled | null = null) => {
    const say = (line: string) => show(report.afterPulledFirst(line, first, title), true);

    if (answer.code !== RefusalCode.Unavailable) {
      say(i18n.t(key, { reason: new Messages(i18n).refusal(answer.refusal, answer.status) }));

      return;
    }

    const minutes = SyncPauses.waitOf(answer);
    closed(minutes);

    const reason = minutes === null ? i18n.t('closedReason')
      : i18n.t('closedReasonFor', { wait: WaitWords.say(minutes, i18n) });

    say(i18n.t(key, { reason }));
  }, [show, report, title, i18n, closed]);

  const viewAnswered = useCallback((view: SyncView) => {
    answered();
    showView(view);
  }, [answered, showView]);

  const pull = useCallback(() => guarded(SyncAction.Pull, async (bookId: string) => {
    const repository = viewNow()?.repository;
    let answer = await sendPull(bookId);

    if (answer?.code === RefusalCode.SignInNeeded && repository) {
      if (!still(bookId) || !await ask(repository)) {
        return;
      }

      answer = await sendPull(bookId);
    }

    if (!answer) {
      unanswered();

      return;
    }

    if (!still(bookId)) {
      return;
    }

    if (!answer.ok) {
      fail('pullFailed', answer);

      return;
    }

    viewAnswered(answer.data);
    await takeFreshBook(bookId);
    const { pulled } = answer.data;

    if (pulled) {
      show(report.pulled(pulled, title), SyncReport.pulledTroubled(pulled));
    }
  }).then(() => undefined), [guarded, viewNow, sendPull, ask, unanswered, still, fail, viewAnswered,
    takeFreshBook, show, report, title]);

  const push = useCallback((only?: readonly string[]) => guarded(SyncAction.Push, async (
    bookId: string,
  ) => {
    const repository = viewNow()?.repository;
    let answer = await sendPush(bookId, only);
    let first = answer?.refusal?.pulledFirst ?? null;
    const wrote = answer?.refusal?.reread ?? false;

    if (answer?.code === RefusalCode.SignInNeeded && repository) {
      if (!still(bookId)) {
        return;
      }

      if (!await ask(repository)) {
        if (wrote) {
          await reread(bookId);
        }

        return;
      }

      answer = await sendPush(bookId, only);
      first = (answer?.ok ? answer.data.pulledFirst : answer?.refusal?.pulledFirst) ?? first;
    }

    if (!answer) {
      unanswered();

      return;
    }

    if (!still(bookId)) {
      return;
    }

    if (!answer.ok) {
      // WHY: whatever went wrong, the page holds the book as on disk, for the next value typed.
      await reread(bookId);
      fail('pushFailed', answer, first);

      return;
    }

    viewAnswered(answer.data);
    const { pushed, pulled = null } = answer.data;

    if (!pushed) {
      return;
    }

    if ((pushed.applied ?? 0) > 0 || pushed.reread || wrote) {
      await takeFreshBook(bookId);
    }

    show(report.pushed(pushed, pulled, title, first), SyncReport.troubled(pushed, pulled, first));
  }).then(() => undefined), [guarded, viewNow, sendPush, ask, reread, unanswered, still, fail,
    viewAnswered, takeFreshBook, show, report, title]);

  const keepLocal = useCallback(async () => {
    if (!viewNow()?.bookRemoved) {
      return;
    }

    await guarded(SyncAction.KeepLocal, async (bookId) => {
      const answer = await sendUnlink(bookId);

      if (!answer) {
        unanswered();

        return;
      }

      if (!still(bookId)) {
        return;
      }

      if (!answer.ok) {
        fail('keepLocalFailed', answer);

        return;
      }

      await loadList();
      await takeFreshBook(bookId);
      show(i18n.t('keptLocal'));
    });
  }, [viewNow, guarded, sendUnlink, unanswered, still, fail, loadList, takeFreshBook, show, i18n]);

  const publish = useCallback(async () => {
    const publisher = publisherRef.current;

    if (viewNow()?.repository !== null || !publisher) {
      return;
    }

    await guarded(SyncAction.Publish, async (bookId) => {
      const list = await readList();

      if (!list) {
        unanswered();

        return;
      }

      if (!list.ok) {
        fail('publishFailed', list);

        return;
      }

      listed(list.data.repositories);
      const view = await publisher(bookId, list.data.repositories);

      if (!view || !still(bookId)) {
        return;
      }

      await loadList();
      await takeFreshBook(bookId);

      if (view.published) {
        show(report.published(view.published, view.repository?.name ?? ''));
      }
    });
  }, [viewNow, guarded, readList, unanswered, fail, listed, still, loadList, takeFreshBook, show,
    report]);

  const signInFirst = useCallback(async () => {
    const view = viewNow();
    const repository = view?.repository;

    if (!view || !repository || view.signedIn) {
      return true;
    }

    if (!await ask(repository)) {
      return false;
    }

    await refresh(false);

    return true;
  }, [viewNow, ask, refresh]);

  const setPublisher = useCallback((run: Publisher | null) => {
    publisherRef.current = run;
  }, []);

  return {
    pull, push, keepLocal, publish, signInFirst, setPublisher,
  };
};

export default useSyncActions;
