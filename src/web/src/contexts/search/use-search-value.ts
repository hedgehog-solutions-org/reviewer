import {
  useCallback, useEffect, useLayoutEffect, useRef,
} from 'preact/hooks';
import { useTranslator } from '@i18n/provider';
import { SearchMode } from '@models/search/browse-model';
import useAliveRef from '@hooks/use-alive-ref';
import type { Search } from '@typings/search-context';
import reportBug from '../services/report-bug';
import searchStatus from './search-status';
import useDownloads from './use-downloads';
import useRepositoryChoice from './use-repository-choice';
import useSearchModels from './use-search-models';
import useSearchQuery from './use-search-query';

const useSearchValue = (): Search => {
  const i18n = useTranslator();
  const aliveRef = useAliveRef();
  const models = useSearchModels(aliveRef);
  const choice = useRepositoryChoice(aliveRef);
  const downloads = useDownloads(models, choice.chosen, aliveRef);
  const searching = useSearchQuery(models, choice, downloads.busy);
  const { books, records, held } = models;
  const { chosen, read } = choice;
  const { mode, active } = searching;
  const inRecords = mode === SearchMode.Records;
  const startRef = useRef(searching.start);

  useLayoutEffect(() => {
    startRef.current = searching.start;
  });

  const readList = useCallback(() => {
    read().then((first) => {
      if (first) {
        startRef.current(first.address);
      }
    }).catch(reportBug);
  }, [read]);

  useEffect(readList, [readList]);

  const bookRows = inRecords ? [] : books.rows;
  const groups = inRecords ? records.groups : [];

  const shownBooks = inRecords
    ? groups.map((group) => group.book.id)
    : bookRows.map((row) => row.id);

  const shownKey = shownBooks.join('\n');

  useEffect(() => {
    if (chosen) {
      held.look(chosen.address, shownKey ? shownKey.split('\n') : []);
    }
  }, [held, chosen, shownKey]);

  return {
    repositories: choice.repositories,
    repository: chosen?.address ?? null,
    mode,
    query: searching.query,
    books: bookRows,
    groups,
    words: records.words,
    status: searchStatus(i18n, {
      listFailure: choice.failure,
      listed: chosen !== null,
      openFailure: downloads.openFailure,
      active,
    }),
    hasMore: active.hasMore,
    loadingMore: active.loadingMore,
    capped: inRecords ? records.capped : null,
    busy: downloads.busy,
    desktopNeeded: downloads.desktopNeeded,
    isHeld: (book) => held.has(book),
    setRepository: searching.setRepository,
    setMode: searching.setMode,
    setQuery: searching.setQuery,
    submit: searching.submit,
    more: () => active.more(),
    retry: () => (choice.failure !== null ? readList() : active.retry()),
    download: downloads.download,
    downloadHit: downloads.downloadHit,
    openHeld: downloads.openHeld,
  };
};

export default useSearchValue;
