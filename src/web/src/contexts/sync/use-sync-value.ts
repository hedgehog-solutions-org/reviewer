import {
  useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState,
} from 'preact/hooks';
import dialogStack from '@hooks/dialog-stack';
import type { Sync } from '@typings/sync-context';
import { useEditing } from '../editing';
import { useReview } from '../review';
import reportBug from '../services/report-bug';
import useActionGuard from './use-action-guard';
import useSyncActions from './use-sync-actions';
import useRepositoryView from './use-repository-view';
import useWatch from './use-watch';

const useSyncValue = (): Sync => {
  const {
    bookId, document, version, landed, locked,
  } = useReview();

  const lockedRef = useRef(locked);

  useLayoutEffect(() => {
    lockedRef.current = locked;
  });

  const busy = useCallback(() => lockedRef.current, []);
  const { leaving, onTyped } = useEditing();
  const viewState = useRepositoryView(busy);

  const {
    refresh, recheck, opened, written, supersede, viewNow, show: showView, closed, answered, listed,
  } = viewState;

  const {
    acting, guarded, still, takeFreshBook, reread, unanswered,
  } = useActionGuard(supersede);

  const actions = useSyncActions({
    viewNow,
    showView,
    closed,
    answered,
    refresh,
    listed,
    guarded,
    still,
    takeFreshBook,
    reread,
    unanswered,
  });

  const { signInFirst, setPublisher } = actions;
  const [requestPush, setRequestPush] = useState(0);
  const [offline, setOffline] = useState(() => !navigator.onLine);

  const landing = landed?.tick ?? 0;
  const seenRef = useRef({ landing: 0, version: '' });

  useEffect(() => {
    const seen = seenRef.current;
    seenRef.current = { landing, version };

    if (!document) {
      return;
    }

    if (landing !== seen.landing) {
      opened(bookId);
      refresh().catch(reportBug);
    } else if (version !== seen.version) {
      written();

      // WHY: an edit is a change to push, counted without asking the repository.
      if (!busy()) {
        refresh(false).catch(reportBug);
      }
    }
  }, [landing, version, bookId, document, opened, written, refresh, busy]);

  useLayoutEffect(() => {
    const away = () => setOffline(!navigator.onLine);

    const back = () => {
      setOffline(!navigator.onLine);
      recheck().catch(reportBug);
    };

    window.addEventListener('offline', away);
    window.addEventListener('online', back);

    return () => {
      window.removeEventListener('offline', away);
      window.removeEventListener('online', back);
    };
  }, [recheck]);

  const actingRef = useRef(acting);

  useLayoutEffect(() => {
    actingRef.current = acting;
  });

  const watchBusy = useCallback(() => (
    busy() || actingRef.current !== null || dialogStack.anyShown || leaving()
  ), [busy, leaving]);

  useWatch({
    view: viewState.view, opened: landing, ask: recheck, busy: watchBusy,
  });

  const {
    pull, push, keepLocal, publish,
  } = actions;

  const { typed, take } = viewState;
  // WHY: a value typed and not saved yet offers Push already, which saves it first.
  useEffect(() => onTyped(typed), [onTyped, typed]);

  const commands = useMemo(() => ({
    recheck: () => {
      recheck().catch(reportBug);
    },
    pull: () => {
      pull().catch(reportBug);
    },
    push: (only?: readonly string[], message?: string) => push(only, message).catch((error) => {
      reportBug(error);

      return false;
    }),
    askPush: () => {
      signInFirst()
        .then((signed) => {
          if (signed) {
            setRequestPush((count) => count + 1);
          }
        })
        .catch(reportBug);
    },
    keepLocal: () => {
      keepLocal().catch(reportBug);
    },
    publish: () => {
      publish().catch(reportBug);
    },
    signInFirst,
    reread,
    guarded,
    take,
    setPublisher,
  }), [recheck, pull, push, signInFirst, keepLocal, publish, reread, guarded, take,
    setPublisher]);

  const {
    view, repositories, pause, unsaved,
  } = viewState;

  return useMemo(() => ({
    ...commands,
    view,
    repositories,
    pause,
    offline,
    unsaved,
    acting,
    busy: acting !== null,
    requestPush,
  }), [commands, view, repositories, pause, offline, unsaved, acting, requestPush]);
};

export default useSyncValue;
