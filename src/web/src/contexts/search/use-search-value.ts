import {
  useCallback, useEffect, useRef, useState,
} from 'preact/hooks';
import SearchAsk, { NO_FILTERS } from '@domain/search';
import useAliveRef from '@hooks/use-alive-ref';
import { useTranslator } from '@i18n/provider';
import SearchSummary from '@models/search/search-summary';
import type { Search, SearchStatus } from '@typings/search-context';
import type { SearchFilters } from '@typings/search-filters';
import {
  LOCAL_PLACE, foundIn, localPlace, localResults, promptOf, repositoryPlace, repositoryResults,
  wanted,
} from './place-results';
import useChoices from './use-choices';
import useDownloads from './use-downloads';
import usePlaces, { type CurrentSearch } from './use-places';

const say = (text: string, retry = false): SearchStatus => ({
  text, retry, error: true, loading: false,
});

// WHY: this computer and a repository are searched alike: each place is one of these.
interface Searched {
  open(text: string, filters: SearchFilters): void;
  type(text: string): void;
  submit(text: string): void;
  filter(filters: SearchFilters): void;
  filterSoon(filters: SearchFilters): void;
  close(): void;
}

const useSearchValue = (): Search => {
  const i18n = useTranslator();
  const aliveRef = useAliveRef();
  const [, setDrawn] = useState(0);
  const [query, setQueryState] = useState('');
  const [filters, setFilters] = useState<SearchFilters>(NO_FILTERS);
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const askRef = useRef<CurrentSearch>({ text: '', filters: NO_FILTERS, chosen: [] });

  const changed = useCallback(() => {
    if (aliveRef.current) {
      setDrawn((count) => count + 1);
    }
  }, [aliveRef]);

  const places = usePlaces(aliveRef, askRef, changed);
  const { local, repositories } = places;
  const downloads = useDownloads(repositories, aliveRef);

  const choices = useChoices(() => ({
    local: wanted(askRef.current.chosen, LOCAL_PLACE),
    repositories: repositories.map((place) => place.address)
      .filter((address) => wanted(askRef.current.chosen, address)),
  }), changed);

  const shownRepositories = repositories.filter((place) => wanted(chosen, place.address));

  // WHY: every render may bring new books into view; each is asked about once (HeldBooks).
  useEffect(() => {
    shownRepositories.forEach((place) => place.lookForHeld());
  });

  const every = (): [string, Searched][] => [
    [LOCAL_PLACE, local],
    ...repositories.map((place): [string, Searched] => [place.address, place]),
  ];

  const asked = (run: (place: Searched) => void) => every()
    .filter(([id]) => wanted(askRef.current.chosen, id)).forEach(([, place]) => run(place));

  const refilter = (changes: Partial<SearchFilters>, soon: boolean) => {
    const next = SearchAsk.trimmed({ ...askRef.current.filters, ...changes });

    if (SearchAsk.same(next, askRef.current.filters)) {
      return;
    }

    askRef.current.filters = next;
    setFilters(next);
    asked((place) => (soon ? place.filterSoon(next) : place.filter(next)));
  };

  // WHY: a place no longer chosen stops being asked; one chosen again is asked what is searched.
  const rescope = (next: readonly string[], filtersNow: SearchFilters) => {
    const ask = askRef.current;
    const before = ask.chosen;
    const same = SearchAsk.same(ask.filters, filtersNow);
    ask.chosen = next;
    ask.filters = filtersNow;
    setChosen(next);
    setFilters(filtersNow);

    every().forEach(([id, place]) => {
      if (wanted(before, id) && !wanted(next, id)) {
        place.close();
      } else if (!wanted(before, id) && wanted(next, id)) {
        place.open(ask.text, filtersNow);
      } else if (wanted(next, id) && !same) {
        place.filter(filtersNow);
      }
    });
  };

  const asks = { query, filtered: SearchAsk.filtered(filters) };

  const results = [
    ...(wanted(chosen, LOCAL_PLACE) ? [localResults(local, asks, downloads, i18n)] : []),
    ...shownRepositories.map((place) => repositoryResults(place, asks, downloads, i18n)),
  ];

  const found = new Map(results.map((place) => [place.place.id, foundIn(place)]));
  const prompt = results.length > 0 && results.every((place) => place.unasked);

  const nothing = (query.trim() !== '' || asks.filtered) && results.length > 0
    && results.every((place) => !place.loading && !place.failure && !place.unasked
      && foundIn(place) === 0 && !place.moreBooks && !place.moreRecords);

  const summary = new SearchSummary(i18n).text(results.map((place) => ({
    books: place.books.length,
    moreBooks: place.moreBooks !== null,
    records: place.groups.reduce((sum, group) => sum + group.hits.length, 0),
    moreRecords: place.moreRecords !== null,
  })));

  let status: SearchStatus | null = null;

  if (places.failure !== null) {
    status = say(places.failure, true);
  } else if (downloads.openFailure !== null) {
    status = say(downloads.openFailure);
  } else if (!places.listed) {
    status = {
      text: i18n.t('repositoriesLoading'), error: false, retry: false, loading: true,
    };
  }

  return {
    places: [
      localPlace(i18n, found.get(LOCAL_PLACE) ?? null),
      ...repositories.map((place) => repositoryPlace(place, found.get(place.address) ?? null)),
    ],
    chosen,
    query,
    filters,
    filtered: asks.filtered || chosen.length > 0,
    results,
    summary: prompt || nothing ? null : summary,
    nothing,
    prompt: prompt ? promptOf(results, i18n) : null,
    status,
    busy: downloads.busy,
    desktopNeeded: downloads.desktopNeeded,
    placeChoices: choices.places,
    archiveChoices: choices.archives,
    choose: (next) => rescope(next, askRef.current.filters),
    setQuery: (text) => {
      askRef.current.text = text;
      setQueryState(text);
      asked((place) => place.type(text));
    },
    filter: (changes) => refilter(changes, false),
    filterSoon: (changes) => refilter(changes, true),
    clearFilters: () => rescope([], { ...NO_FILTERS, match: askRef.current.filters.match }),
    submit: () => asked((place) => place.submit(askRef.current.text)),
    retry: places.read,
  };
};

export default useSearchValue;
