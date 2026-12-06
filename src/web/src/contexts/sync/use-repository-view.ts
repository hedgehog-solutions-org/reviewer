import { useCallback, useRef, useState } from 'preact/hooks';
import type { Repository } from '@domain/repository';
import { RefusalCode, type SyncView } from '@domain/sync';
import useAliveRef from '@hooks/use-alive-ref';
import { useReview } from '../review';
import { useServices } from '../services';
import useRequest from '../services/use-request';
import type { SyncPause } from './sync-context';
import SyncPauses from './sync-pauses';

interface Shown {
  readonly bookId: string;
  readonly view: SyncView | null;
}

const NOTHING: Shown = { bookId: '', view: null };

export interface RepositoryViewState {
  readonly view: SyncView | null;
  readonly repositories: number;
  readonly pause: SyncPause;
  readonly unsaved: boolean;
  viewNow(): SyncView | null;
  show(view: SyncView | null): void;
  take(bookId: string, view: SyncView): void;
  closed(minutes: number | null): void;
  answered(): void;
  supersede(): void;
  listed(repositories: readonly Repository[]): void;
  refresh(check?: boolean): Promise<void>;
  recheck(): Promise<void>;
  opened(bookId: string): void;
  written(): void;
  typed(): void;
}

const useRepositoryView = (busy: () => boolean): RepositoryViewState => {
  const { bookId: openBookId, openNow } = useReview();
  const { sync, repositories: repositoriesApi } = useServices();
  const { run: readView } = useRequest((id: string) => sync.get(id));
  const { run: readList } = useRequest(() => repositoriesApi.getAll());
  const { run: askCheck } = useRequest((id: string) => sync.check(id));
  const aliveRef = useAliveRef();
  const [shown, setShown] = useState<Shown>(NOTHING);
  const [repositories, setRepositories] = useState(0);
  const [pause, setPause] = useState<SyncPause>({ closed: false, minutes: null });
  const [unsaved, setUnsaved] = useState(false);
  const viewRef = useRef<Shown>(NOTHING);
  const [pauses] = useState(() => new SyncPauses());
  const pausedRef = useRef('');
  // WHY: raised by every request whose answer is shown, so an older answer is not drawn over it.
  const ticketRef = useRef(0);
  // WHY: raised by every change written: a check made before one has only what is new there.
  const writesRef = useRef(0);

  const viewNow = useCallback(() => {
    const { bookId: of, view } = viewRef.current;

    return of === openNow().bookId ? view : null;
  }, [openNow]);

  const show = useCallback((given: SyncView | null) => {
    const next = { bookId: openNow().bookId, view: given ? pauses.view(given) : null };
    viewRef.current = next;
    setShown(next);
    setPause({ closed: pauses.closed, minutes: pauses.closedMinutes });
  }, [pauses, openNow]);

  const take = useCallback((bookId: string, given: SyncView) => {
    if (bookId !== openNow().bookId) {
      return;
    }

    ticketRef.current += 1;
    show(given);
  }, [openNow, show]);

  const closed = useCallback((minutes: number | null) => {
    pauses.close(minutes);
    const now = viewNow();

    if (now) {
      show(now);
    }
  }, [pauses, show, viewNow]);

  const check = useCallback(async (bookId: string, current: () => boolean) => {
    const writes = writesRef.current;
    const checked = await askCheck(bookId);

    if (!checked || !current()) {
      return;
    }

    if (checked.code === RefusalCode.Unavailable) {
      closed(SyncPauses.waitOf(checked));
    }

    if (!checked.ok || checked.data.unreachable) {
      return;
    }

    const now = viewNow();

    if (writes !== writesRef.current && now) {
      show({ ...now, incoming: checked.data.incoming });
    } else {
      show(checked.data);
    }
  }, [askCheck, closed, show, viewNow]);

  const currentFor = useCallback((bookId: string) => {
    const ticket = ticketRef.current;

    return () => aliveRef.current && ticket === ticketRef.current && bookId === openNow().bookId;
  }, [aliveRef, openNow]);

  const refresh = useCallback(async (asking = true) => {
    const { bookId } = openNow();

    // WHY: only a refresh that asks the repository supersedes one under way, not a recount.
    if (asking) {
      ticketRef.current += 1;
    }

    const current = currentFor(bookId);
    const [asked, list] = await Promise.all([readView(bookId), readList()]);

    if (!asked || !current()) {
      return;
    }

    setRepositories(list?.ok ? list.data.repositories.length : 0);

    if (!asked.ok) {
      show(null);

      return;
    }

    show(asked.data);

    if (asking && SyncPauses.askable(asked.data)) {
      await check(bookId, current);
    }
  }, [openNow, currentFor, readView, readList, show, check]);

  const recheck = useCallback(async () => {
    const { bookId, document } = openNow();
    const now = viewNow();

    if (busy() || !document || !now || !SyncPauses.askable(now)) {
      return;
    }

    ticketRef.current += 1;
    await check(bookId, currentFor(bookId));
  }, [openNow, busy, check, currentFor, viewNow]);

  const opened = useCallback((bookId: string) => {
    setUnsaved(false);

    if (pausedRef.current !== bookId) {
      pauses.clear();
      // WHY: another book's view waits for its own: the one before is neither drawn nor asked.
      ticketRef.current += 1;
      show(null);
    }

    pausedRef.current = bookId;
  }, [pauses, show]);

  const written = useCallback(() => {
    setUnsaved(false);
    writesRef.current += 1;
  }, []);

  const typed = useCallback(() => {
    if (viewNow()?.repository) {
      setUnsaved(true);
    }
  }, [viewNow]);

  const listed = useCallback((list: readonly Repository[]) => setRepositories(list.length), []);

  return {
    // WHY: a view is the open book's own: another book's is not drawn even for one render.
    view: shown.bookId === openBookId ? shown.view : null,
    repositories,
    pause,
    unsaved,
    viewNow,
    show,
    take,
    closed,
    answered: useCallback(() => pauses.answered(), [pauses]),
    supersede: useCallback(() => {
      ticketRef.current += 1;
    }, []),
    listed,
    refresh,
    recheck,
    opened,
    written,
    typed,
  };
};

export default useRepositoryView;
