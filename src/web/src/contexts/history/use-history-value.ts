import {
  useCallback, useLayoutEffect, useMemo, useRef, useState,
} from 'preact/hooks';
import type { Answer } from '@api/answer';
import type HistoryApi from '@api/history';
import { HistoryItem } from '@domain/history';
import type { ItemHistory } from '@typings/history';
import { useTranslator } from '@i18n/provider';
import hiddenDiffs from '@models/history/hidden-diffs';
import historyFailure from '@models/history/history-failure';
import ItemLines, { type HistoryTarget } from '@models/history/item-lines';
import { useReview } from '../review';
import { useServices } from '../services';
import reportBug from '../services/report-bug';
import useRequest from '../services/use-request';
import { useSyncView } from '../sync';
import { type History, type HistorySheet, HistoryStatus } from './history-context';

interface Shown {
  readonly bookId: string;
  readonly target: HistoryTarget;
}

const ask = (
  api: HistoryApi,
  bookId: string,
  target: HistoryTarget,
): Promise<Answer<ItemHistory>> => {
  switch (target.item) {
    case HistoryItem.Status:
      return api.getPart(bookId, target.id ?? '');
    case HistoryItem.Description:
      return api.getDescription(bookId);
    default:
      return api.getRecord(bookId, target.id ?? '');
  }
};

const useHistoryValue = (): History => {
  const { history: api } = useServices();
  const i18n = useTranslator();
  const view = useSyncView();
  const { recordIndex, landed, openNow } = useReview();
  const { run } = useRequest((bookId: string, target: HistoryTarget) => ask(api, bookId, target));
  const [sheet, setSheet] = useState<HistorySheet | null>(null);
  const shownRef = useRef<Shown | null>(null);
  const ticketRef = useRef(0);
  const viewRef = useRef(view);

  const close = useCallback(() => {
    ticketRef.current += 1;
    shownRef.current = null;
    setSheet(null);
  }, []);

  const load = useCallback(async (shown: Shown, again: boolean) => {
    ticketRef.current += 1;
    const ticket = ticketRef.current;
    const diffsHidden = hiddenDiffs(viewRef.current, shown.target);

    setSheet((was) => (again && was ? { ...was, diffsHidden } : {
      ...shown, status: HistoryStatus.Loading, entries: [], failure: null, diffsHidden,
    }));

    const answer = await run(shown.bookId, shown.target);

    if (ticket !== ticketRef.current) {
      return;
    }

    setSheet((was) => was && (answer?.ok ? {
      ...was, status: HistoryStatus.Shown, entries: answer.data.entries, failure: null,
    } : {
      ...was,
      status: HistoryStatus.Failed,
      entries: [],
      failure: historyFailure(answer, 'historyBookRemoved', i18n),
    }));
  }, [run, i18n]);

  const open = useCallback((target: HistoryTarget) => {
    const shown = { bookId: openNow().bookId, target };
    shownRef.current = shown;
    load(shown, false).catch(reportBug);
  }, [openNow, load]);

  const tick = landed?.tick ?? 0;
  const placeRef = useRef({ recordIndex, tick });

  useLayoutEffect(() => {
    const was = placeRef.current;
    placeRef.current = { recordIndex, tick };

    if (was.recordIndex !== recordIndex || was.tick !== tick) {
      close();
    }
  }, [recordIndex, tick, close]);

  useLayoutEffect(() => {
    const before = viewRef.current;
    viewRef.current = view;
    const shown = shownRef.current;

    if (!shown || openNow().bookId !== shown.bookId) {
      return;
    }

    if (ItemLines.lastOf(before, shown.target) === ItemLines.lastOf(view, shown.target)) {
      return;
    }

    load(shown, true).catch(reportBug);
  }, [view, openNow, load]);

  return useMemo(() => ({ sheet, open, close }), [sheet, open, close]);
};

export default useHistoryValue;
