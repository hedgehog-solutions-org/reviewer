import {
  useCallback, useLayoutEffect, useMemo, useRef, useState,
} from 'preact/hooks';
import { RefusalCode } from '@domain/sync';
import { useTranslator } from '@i18n/provider';
import BookLogModel, { type ScrollBox } from '@models/history/book-log-model';
import historyFailure from '@models/history/history-failure';
import { useReview } from '../review';
import { useServices } from '../services';
import reportBug from '../services/report-bug';
import useRequest from '../services/use-request';
import type { BookLog, BookLogSheet } from './book-log-context';
import LogSession, { LogStage } from './log-session';

const useBookLogValue = (): BookLog => {
  const { history: api } = useServices();
  const i18n = useTranslator();

  const {
    landed, locked, openNow, showRecord,
  } = useReview();

  const { run: readLog } = useRequest((bookId: string, before: string | null) => (
    api.getLog(bookId, before)
  ));

  const { run: readCommits } = useRequest((bookId: string, before: string | null) => (
    api.getCommits(bookId, before)
  ));

  const { run: readCommit } = useRequest((
    bookId: string,
    commit: string,
    cursor: string | null,
  ) => api.getCommit(bookId, commit, cursor));

  const sessionRef = useRef<LogSession | null>(null);
  const [sheet, setSheet] = useState<BookLogSheet | null>(null);
  const lockedRef = useRef(locked);

  useLayoutEffect(() => {
    lockedRef.current = locked;
  });

  const draw = useCallback((session: LogSession) => {
    if (sessionRef.current === session) {
      setSheet(session.sheet());
    }
  }, []);

  const close = useCallback(() => {
    sessionRef.current = null;
    setSheet(null);
  }, []);

  const pageLog = useCallback(async (session: LogSession) => {
    const asked = session.log.ask();
    draw(session);
    const answer = await readLog(session.bookId, asked);

    if (sessionRef.current !== session) {
      return;
    }

    if (answer?.ok) {
      session.log.add(answer.data.entries, answer.data.next, asked);
    } else {
      session.log.fail(historyFailure(answer, 'logBookRemoved', i18n));
    }

    draw(session);
  }, [readLog, draw, i18n]);

  const pageCommits = useCallback(async (session: LogSession) => {
    const asked = session.commits.ask();
    const first = session.stage === LogStage.Asking;
    draw(session);
    const answer = await readCommits(session.bookId, asked);

    if (sessionRef.current !== session) {
      return;
    }

    if (answer?.ok) {
      session.commits.add(answer.data.commits, answer.data.next, asked);
    } else if (first && answer?.code === RefusalCode.NotFound) {
      // WHY: a repository of protocol 1.0 has no commits: its log of single changes is shown.
      session.fallBack();
      await pageLog(session);

      return;
    } else {
      session.commits.fail(historyFailure(answer, 'logBookRemoved', i18n));
    }

    draw(session);
  }, [readCommits, pageLog, draw, i18n]);

  const pageCommit = useCallback(async (session: LogSession) => {
    const { opened } = session;

    if (!opened) {
      return;
    }

    const asked = opened.entries.ask();
    draw(session);
    const answer = await readCommit(session.bookId, opened.commit.id, asked);

    // WHY: the person may have gone back, and opened another commit, while this one was read.
    if (sessionRef.current !== session || session.opened !== opened) {
      return;
    }

    if (answer?.ok) {
      opened.entries.add(answer.data.entries, answer.data.next, asked);
    } else {
      opened.entries.fail(historyFailure(answer, 'logBookRemoved', i18n));
    }

    draw(session);
  }, [readCommit, draw, i18n]);

  const page = useCallback(async (session: LogSession) => {
    if (sessionRef.current !== session || !session.listing.wanted) {
      return;
    }

    switch (session.stage) {
      case LogStage.Entries:
        await pageLog(session);
        break;

      case LogStage.CommitEntries:
        await pageCommit(session);
        break;

      default:
        await pageCommits(session);
    }
  }, [pageLog, pageCommit, pageCommits]);

  const open = useCallback(() => {
    const session = new LogSession(openNow().bookId);
    sessionRef.current = session;
    page(session).catch(reportBug);
  }, [openNow, page]);

  const loadMore = useCallback((box: ScrollBox) => {
    const session = sessionRef.current;

    if (!session || !BookLogModel.wantsMore(box, session.listing.cursor)) {
      return;
    }

    page(session).catch(reportBug);
  }, [page]);

  const retry = useCallback(() => {
    const session = sessionRef.current;

    if (!session) {
      return;
    }

    session.listing.retry();
    page(session).catch(reportBug);
  }, [page]);

  const select = useCallback((index: number) => {
    const session = sessionRef.current;

    if (!session) {
      return;
    }

    session.listing.select(index);
    draw(session);
  }, [draw]);

  const openCommit = useCallback(() => {
    const session = sessionRef.current;

    if (!session || !session.openSelected()) {
      return;
    }

    draw(session);
    page(session).catch(reportBug);
  }, [draw, page]);

  const closeCommit = useCallback(() => {
    const session = sessionRef.current;

    if (!session) {
      return;
    }

    session.closeCommit();
    draw(session);
  }, [draw]);

  const show = useCallback(() => {
    const record = sessionRef.current?.selectedEntry?.record;

    if (lockedRef.current || record === undefined) {
      return;
    }

    const index = openNow().document?.indexOf(record) ?? -1;

    if (index < 0) {
      return;
    }

    close();
    showRecord(index);
  }, [openNow, close, showRecord]);

  const tick = landed?.tick ?? 0;
  const tickRef = useRef(tick);

  useLayoutEffect(() => {
    if (tickRef.current === tick) {
      return;
    }

    tickRef.current = tick;
    close();
  }, [tick, close]);

  return useMemo(() => ({
    sheet, open, close, loadMore, retry, select, show, openCommit, closeCommit,
  }), [sheet, open, close, loadMore, retry, select, show, openCommit, closeCommit]);
};

export default useBookLogValue;
