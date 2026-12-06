import {
  useCallback, useLayoutEffect, useMemo, useRef, useState,
} from 'preact/hooks';
import { useTranslator } from '@i18n/provider';
import BookLogModel, { type ScrollBox } from '@models/history/book-log-model';
import historyFailure from '@models/history/history-failure';
import { useReview } from '../review';
import { useServices } from '../services';
import reportBug from '../services/report-bug';
import useRequest from '../services/use-request';
import type { BookLog, BookLogSheet } from './book-log-context';
import LogListing from './log-listing';

const useBookLogValue = (): BookLog => {
  const { history: api } = useServices();
  const i18n = useTranslator();

  const {
    landed, locked, openNow, showRecord,
  } = useReview();

  const { run } = useRequest((bookId: string, before: string | null) => api.getLog(bookId, before));
  const listingRef = useRef<LogListing | null>(null);
  const [sheet, setSheet] = useState<BookLogSheet | null>(null);
  const lockedRef = useRef(locked);

  useLayoutEffect(() => {
    lockedRef.current = locked;
  });

  const draw = useCallback((listing: LogListing) => {
    if (listingRef.current === listing) {
      setSheet(listing.sheet());
    }
  }, []);

  const close = useCallback(() => {
    listingRef.current = null;
    setSheet(null);
  }, []);

  const page = useCallback(async (listing: LogListing) => {
    if (listingRef.current !== listing || !listing.wanted) {
      return;
    }

    const asked = listing.ask();
    draw(listing);
    const answer = await run(listing.bookId, asked);

    if (listingRef.current !== listing) {
      return;
    }

    if (answer?.ok) {
      listing.add(answer.data, asked);
    } else {
      listing.fail(historyFailure(answer, 'logBookRemoved', i18n));
    }

    draw(listing);
  }, [run, draw, i18n]);

  const open = useCallback(() => {
    const listing = new LogListing(openNow().bookId);
    listingRef.current = listing;
    page(listing).catch(reportBug);
  }, [openNow, page]);

  const loadMore = useCallback((box: ScrollBox) => {
    const listing = listingRef.current;

    if (!listing || !BookLogModel.wantsMore(box, listing.cursor)) {
      return;
    }

    page(listing).catch(reportBug);
  }, [page]);

  const retry = useCallback(() => {
    const listing = listingRef.current;

    if (!listing) {
      return;
    }

    listing.retry();
    page(listing).catch(reportBug);
  }, [page]);

  const select = useCallback((index: number) => {
    const listing = listingRef.current;

    if (!listing) {
      return;
    }

    listing.select(index);
    draw(listing);
  }, [draw]);

  const show = useCallback(() => {
    const record = listingRef.current?.selectedEntry?.record;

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
    sheet, open, close, loadMore, retry, select, show,
  }), [sheet, open, close, loadMore, retry, select, show]);
};

export default useBookLogValue;
