import { act, fireEvent, waitFor } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import {
  afterEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import { useApp } from '@contexts/app';
import { SearchProvider, useSearch } from '@contexts/search';
import { RecordType } from '@domain/book';
import { Match } from '@domain/search';
import { LOCAL_PLACE } from '@contexts/search/place-results';
import Messages from '@models/messages';
import BrowseModel from '@models/search/browse-model';
import type { PlaceResults, ResultActions } from '@typings/search-context';
import { appState, reviewingAppState } from '../../support/app-state';
import deferred, { type Deferred } from '../../support/deferred';
import flush from '../../support/flush';
import {
  allElements, findElement, getElement, queryElement,
} from '../../support/elements';
import fakeHttp, { ok, type Route } from '../../support/fake-http';
import renderApp from '../../support/render-app';
import {
  ARCHIVE, DOWNLOAD, HEDGEHOG, LIST, LOCAL_ARCHIVES, LOCAL_FOLDER, LOCAL_OPEN, OPEN, archiveList,
  archivesAt, book, books, booksAt, filtersOf, held, heldAt, hit, hits, listing, localBook,
  localBooks, localBooksAt, localHit, localHits, localPlacesAt, localRecordsAt, placeList,
  placesAt, recordsAt, refused,
} from '../../support/search-results';
import { t, tc } from '../../support/words';

const FOLDER = '/books/b1';
const OPENED = reviewingAppState({ folder: FOLDER, name: 'b1' });
const QUERY = 'Дунай';
const SHORT = 'Д';
const CAP = 200;
const FOLDER_GONE = 'the folder is gone';
const FOLDER_GONE_SAID = 'The folder is gone.';
const NOT_EMPTY = 'this folder already holds a book';
const NOT_EMPTY_SAID = `This folder already holds a book. ${t('downloadHint')}`;
const NAME_TAKEN = "a file of this book's name is already in this folder";
const FILE = 'b1.json';
const TOO_SHORT = 'type a word of two letters or more';
const REFERENCE = '127';

const Row = ({ kind, id, row }: { kind: string; id: string; row: ResultActions }) => (
  <li className={`probe__${kind}`} data-key={id.replace('\n', '|')}>
    <span className="probe__held">{String(row.held)}</span>
    <span className="probe__downloadable">{String(row.downloadable)}</span>
    <span className="probe__downloading">{String(row.downloading)}</span>
    <span className="probe__failure">{row.error ?? ''}</span>
    <button type="button" className="probe__open" onClick={row.open}>open</button>
    <button type="button" className="probe__download" onClick={row.download}>download</button>
  </li>
);

const Place = ({ results }: { results: PlaceResults }) => (
  <li
    className="probe__place"
    data-place={results.place.id}
    data-loading={String(results.loading)}
    data-more-books={String(results.moreBooks !== null)}
    data-loading-more={String(results.moreBooks?.loading ?? false)}
    data-more-records={String(results.moreRecords !== null)}
  >
    <span className="probe__place-failure" data-retry={String(results.failure?.retry ?? false)}>
      {results.failure?.text ?? ''}
    </span>
    <span className="probe__place-empty">{results.empty ?? ''}</span>
    <span className="probe__place-capped">{results.capped ?? ''}</span>
    <span className="probe__place-groups">{results.groups.map((group) => group.title).join(', ')}</span>
    <button type="button" className="probe__place-retry" onClick={results.retry}>retry</button>
    <button type="button" className="probe__more-books" onClick={() => results.moreBooks?.load()}>more</button>
    <button type="button" className="probe__more-records" onClick={() => results.moreRecords?.load()}>more</button>
    <ul>
      {results.books.map((row) => <Row key={row.key} kind="book" id={row.key} row={row} />)}
      {results.groups.flatMap((group) => group.hits)
        .map((row) => <Row key={row.key} kind="hit" id={row.key} row={row} />)}
    </ul>
  </li>
);

const Probe = () => {
  const search = useSearch();
  const { state } = useApp();
  const { status } = search;

  return (
    <div>
      <p className="probe__folder">{state.folder ?? 'none'}</p>
      <p
        className="probe__status"
        data-present={String(status !== null)}
        data-error={String(status?.error ?? false)}
        data-retry={String(status?.retry ?? false)}
      >
        {status?.text ?? ''}
      </p>
      <p className="probe__places">{search.places.map((place) => place.id).join(', ')}</p>
      <p className="probe__found">{search.places.map((place) => String(place.found)).join(', ')}</p>
      <p className="probe__chosen">{search.chosen.join(', ')}</p>
      <p className="probe__summary">{search.summary ?? ''}</p>
      <p className="probe__nothing">{String(search.nothing)}</p>
      <p className="probe__prompt">{search.prompt ?? ''}</p>
      <p className="probe__filtered">{String(search.filtered)}</p>
      <p className="probe__place-choices">
        {search.placeChoices.choices.map((one) => `${one.name}:${one.books}`).join(', ')}
      </p>
      <p className="probe__archive-choices">
        {search.archiveChoices.choices.map((one) => `${one.name}:${one.books}`).join(', ')}
      </p>
      <p className="probe__query">{search.query}</p>
      <p className="probe__busy">{String(search.busy)}</p>
      <p className="probe__desktop-needed">{String(search.desktopNeeded)}</p>
      <ul>{search.results.map((place) => <Place key={place.place.id} results={place} />)}</ul>
      <button type="button" className="probe__type" onClick={() => search.setQuery(QUERY)}>type</button>
      <button type="button" className="probe__type-short" onClick={() => search.setQuery(SHORT)}>short</button>
      <button type="button" className="probe__submit" onClick={() => search.submit()}>submit</button>
      <button type="button" className="probe__only-archive" onClick={() => search.choose([ARCHIVE.address])}>archive</button>
      <button type="button" className="probe__only-local" onClick={() => search.choose([LOCAL_PLACE])}>local</button>
      <button type="button" className="probe__everywhere" onClick={() => search.choose([])}>all</button>
      <button type="button" className="probe__loose" onClick={() => search.filter({ match: Match.Broad })}>loose</button>
      <button type="button" className="probe__births" onClick={() => search.filter({ types: [RecordType.Birth] })}>births</button>
      <button type="button" className="probe__from" onClick={() => search.filterSoon({ yearFrom: 1840 })}>from</button>
      <button type="button" className="probe__reference" onClick={() => search.filterSoon({ reference: REFERENCE })}>reference</button>
      <button type="button" className="probe__reference-spaced" onClick={() => search.filterSoon({ reference: `${REFERENCE} ` })}>spaced</button>
      <button type="button" className="probe__clear" onClick={() => search.clearFilters()}>clear</button>
      <button type="button" className="probe__open-places" onClick={() => search.placeChoices.open()}>places</button>
      <button type="button" className="probe__type-place" onClick={() => search.placeChoices.type('Дом')}>place</button>
      <button type="button" className="probe__open-archives" onClick={() => search.archiveChoices.open()}>archives</button>
      <button type="button" className="probe__retry" onClick={() => search.retry()}>retry</button>
    </div>
  );
};

const Closable = () => {
  const [shown, setShown] = useState(true);
  const { state } = useApp();

  return (
    <div>
      <p className="probe__outside">{state.folder ?? 'none'}</p>
      <button type="button" className="probe__close" onClick={() => setShown(false)}>close</button>
      {shown && <SearchProvider><Probe /></SearchProvider>}
    </div>
  );
};

interface Options {
  desktop?: boolean;
  pick?: () => Promise<string | null>;
  closable?: boolean;
}

// WHY: what every search of the text asks, each place answering that it has nothing.
const nothingFor = (
  text: string,
  repository = HEDGEHOG.address,
  filters = filtersOf(),
): Record<string, Route> => ({
  [booksAt(text, null, repository, filters)]: books([]),
  [recordsAt(text, null, repository, filters)]: hits([]),
  [localBooksAt(text, filters)]: localBooks(),
  [localRecordsAt(text, filters)]: localHits([]),
});

const mount = (routes: Record<string, Route>, options: Options = {}) => {
  const http = fakeHttp({
    [LIST]: listing(HEDGEHOG),
    [booksAt()]: books([book('b1'), book('b2')]),
    [heldAt(['b1', 'b2'])]: held(),
    [localBooksAt()]: localBooks(),
    ...nothingFor(QUERY),
    ...routes,
  });

  const { desktop = true, pick = async () => FOLDER, closable = false } = options;

  const view = renderApp(closable ? <Closable /> : <SearchProvider><Probe /></SearchProvider>, {
    http,
    state: appState({ desktop }),
    ...(desktop ? { desktop: { pick_folder: pick } } : {}),
  });

  return { ...view, http };
};

const click = (name: string) => fireEvent.click(getElement(`.probe__${name}`));
const text = (name: string) => getElement(`.probe__${name}`).textContent;
const placeRow = (id: string) => `.probe__place[data-place="${id}"]`;
const place = (id: string = HEDGEHOG.address) => getElement(placeRow(id));
const said = (id: string, part: string) => getElement(`.probe__place-${part}`, place(id)).textContent;
const bookRow = (id: string) => `.probe__book[data-key="${id}"]`;
const hitRow = (key: string) => `.probe__hit[data-key="${key}"]`;
const found = (id: string) => findElement(bookRow(id));
const foundHit = (key: string) => findElement(hitRow(key));
const inRow = (row: string, part: string) => getElement(`.probe__${part}`, getElement(row)).textContent;
const press = (row: string, action: string) => fireEvent.click(getElement(`.probe__${action}`, getElement(row)));
const reading = (name: string, value: string) => waitFor(() => expect(text(name)).toBe(value));
// WHY: a local book's key has a line break in it, which no selector holds: the probe draws a bar.
const LOCAL_KEY = `${LOCAL_FOLDER}|own`;

interface Calls { readonly calls: readonly { method: string; path: string; body?: unknown }[] }

const asked = (http: Calls, route: string) => (
  http.calls.filter((call) => `${call.method} ${call.path}` === route).length
);

const askedAny = (http: Calls, start: string) => (
  http.calls.filter((call) => `${call.method} ${call.path}`.startsWith(start)).length
);

const bodyOf = (http: Calls, path: string) => http.calls.find((call) => call.path === path)?.body;

const statusIs = (words: string, error = false, retry = false) => waitFor(() => {
  expect(text('status')).toBe(words);

  expect(getElement('.probe__status').dataset).toMatchObject({
    present: 'true', error: String(error), retry: String(retry),
  });
});

const searchedRecords = async (more: Record<string, Route> = {}) => {
  const view = mount({
    [recordsAt(QUERY)]: hits([hit('b1', 'r1')]), [heldAt(['b1'])]: held(), ...more,
  });

  await found('b1');
  click('type');
  await foundHit('b1/r1');

  return view;
};

describe('<SearchProvider>', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('the places', () => {
    it('are this computer at once and the repositories once they are read, every one searched with no text', async () => {
      const list = deferred<RawAnswer>();

      const { http } = mount({
        [LIST]: () => list.promise,
        [localBooksAt()]: localBooks(localBook('own')),
        [booksAt('', null, ARCHIVE.address)]: books([book('a1')]),
        [heldAt(['a1'], ARCHIVE.address)]: held(),
      });

      await statusIs(t('repositoriesLoading'));
      await found(LOCAL_KEY);
      expect(text('places')).toBe(LOCAL_PLACE);
      await act(async () => list.resolve(listing(HEDGEHOG, ARCHIVE)));
      await reading('places', [LOCAL_PLACE, HEDGEHOG.address, ARCHIVE.address].join(', '));
      await found('b1');
      await found('a1');
      expect(text('chosen')).toBe('');
      expect(getElement('.probe__status').dataset.present).toBe('false');
      expect(asked(http, booksAt())).toBe(1);
      expect(askedAny(http, 'GET /api/repositories/records')).toBe(0);
    });

    it('says why the repositories could not be read, with Retry, and still searches this computer', async () => {
      mount({ [LIST]: refused('Nope', 500), [localBooksAt()]: localBooks(localBook('own')) });
      await statusIs('Nope.', true, true);
      await found(LOCAL_KEY);
    });

    it('says the app is not responding when the list is not answered', async () => {
      mount({ [LIST]: new Error('down') });
      await statusIs(t('notResponding'), true, true);
    });

    it('are read again on Retry, and then searched', async () => {
      let healthy = false;
      const { http } = mount({ [LIST]: () => (healthy ? listing(HEDGEHOG) : refused('Nope', 500)) });
      await statusIs('Nope.', true, true);
      healthy = true;
      click('retry');
      await found('b1');
      expect(asked(http, LIST)).toBe(2);
    });

    it('a text typed while the repositories were read is searched in them once they are', async () => {
      const list = deferred<RawAnswer>();
      const { http } = mount({ [LIST]: () => list.promise, [booksAt(QUERY)]: books([book('b3')]) });
      click('type');
      await act(async () => list.resolve(listing(HEDGEHOG)));
      await found('b3');
      expect(asked(http, booksAt())).toBe(0);
    });

    it('choosing some places shows what they hold alone, and none chosen brings every place back', async () => {
      mount({
        [LIST]: listing(HEDGEHOG, ARCHIVE),
        [localBooksAt()]: localBooks(localBook('own')),
        [booksAt('', null, ARCHIVE.address)]: books([book('a1')]),
        [heldAt(['a1'], ARCHIVE.address)]: held(),
      });

      await found('a1');
      click('only-archive');
      expect(text('chosen')).toBe(ARCHIVE.address);
      expect(allElements('.probe__place').map((each) => each.dataset.place)).toEqual([ARCHIVE.address]);
      click('only-local');
      expect(allElements('.probe__place').map((each) => each.dataset.place)).toEqual([LOCAL_PLACE]);
      click('everywhere');
      expect(allElements('.probe__place')).toHaveLength(3);
    });

    it('a place not chosen is not asked what is searched, and is asked it once chosen again', async () => {
      const { http } = mount({
        [LIST]: listing(HEDGEHOG, ARCHIVE),
        [booksAt('', null, ARCHIVE.address)]: books([book('a1')]),
        [heldAt(['a1'], ARCHIVE.address)]: held(),
        ...nothingFor(QUERY, ARCHIVE.address),
      });

      await found('a1');
      click('only-local');
      click('submit');
      click('type');
      click('submit');
      await waitFor(() => expect(asked(http, localBooksAt(QUERY))).toBe(1));
      expect(asked(http, booksAt(QUERY))).toBe(0);
      expect(asked(http, booksAt(QUERY, null, ARCHIVE.address))).toBe(0);
      click('everywhere');
      expect(asked(http, booksAt(QUERY))).toBe(1);
      expect(asked(http, recordsAt(QUERY, null, ARCHIVE.address))).toBe(1);
      expect(asked(http, localBooksAt(QUERY))).toBe(1);
    });
  });

  describe('a place unticked while its search is out', () => {
    // WHY: each search of the text waits for the answer the test gives it, in turn.
    const inTurn = (answers: readonly Deferred<RawAnswer>[]) => {
      let asks = 0;

      const route = () => {
        const answer = answers[asks];
        asks += 1;

        return answer ? answer.promise : books([]);
      };

      return { route, asks: () => asks };
    };

    const searchedThenUnticked = async (answers: readonly Deferred<RawAnswer>[]) => {
      const turns = inTurn(answers);
      const view = mount({ [booksAt(QUERY)]: turns.route, [heldAt(['b3'])]: held() });
      await found('b1');
      click('type');
      click('submit');
      await waitFor(() => expect(place().dataset.loading).toBe('true'));
      click('only-local');

      return { ...view, asks: turns.asks };
    };

    it('takes no answer while unticked: a page that brings nothing is not read on', async () => {
      const answers = [deferred<RawAnswer>()];
      const { http, asks } = await searchedThenUnticked(answers);
      await act(async () => answers[0]?.resolve(books([], 'c1')));
      await flush();
      expect(asked(http, booksAt(QUERY, 'c1'))).toBe(0);
      click('everywhere');
      await waitFor(() => expect(said(HEDGEHOG.address, 'empty')).toBe(t('browseNothing')));
      expect(asks()).toBe(2);
    });

    it('drops the answer that comes late, once it is ticked again and asked anew', async () => {
      const answers = [deferred<RawAnswer>(), deferred<RawAnswer>()];
      const { asks } = await searchedThenUnticked(answers);
      click('everywhere');
      await act(async () => answers[0]?.resolve(books([book('b9')])));
      await flush();
      expect(place().dataset.loading).toBe('true');
      expect(queryElement(bookRow('b9'))).toBeNull();
      await act(async () => answers[1]?.resolve(books([book('b3')])));
      await found('b3');
      expect(queryElement(bookRow('b9'))).toBeNull();
      expect(asks()).toBe(2);
    });
  });

  describe('the match and the filters', () => {
    const LOOSE = filtersOf({ match: Match.Broad });
    const BIRTHS = filtersOf({ types: [RecordType.Birth] });

    it('a match chosen asks every place again at once, with the text typed so far', async () => {
      vi.useFakeTimers();
      const { http } = mount(nothingFor(QUERY, HEDGEHOG.address, LOOSE));
      await vi.advanceTimersByTimeAsync(0);
      click('type');
      click('loose');
      await vi.advanceTimersByTimeAsync(0);

      const at = HEDGEHOG.address;

      [booksAt(QUERY, null, at, LOOSE), recordsAt(QUERY, null, at, LOOSE),
        localBooksAt(QUERY, LOOSE), localRecordsAt(QUERY, LOOSE)]
        .forEach((route) => expect(asked(http, route)).toBe(1));

      await vi.advanceTimersByTimeAsync(1000);
      expect(asked(http, booksAt(QUERY))).toBe(0);
    });

    it('a filter typed is asked once the keys rest', async () => {
      vi.useFakeTimers();
      const from = filtersOf({ yearFrom: 1840 });
      const { http } = mount({ [booksAt('', null, HEDGEHOG.address, from)]: books([]), [localBooksAt('', from)]: localBooks() });
      await vi.advanceTimersByTimeAsync(0);
      click('from');
      await vi.advanceTimersByTimeAsync(349);
      expect(asked(http, booksAt('', null, HEDGEHOG.address, from))).toBe(0);
      await vi.advanceTimersByTimeAsync(1);
      expect(asked(http, booksAt('', null, HEDGEHOG.address, from))).toBe(1);
      expect(asked(http, localBooksAt('', from))).toBe(1);
    });

    it('with a type of record asked, no book is asked nor shown, and with no name the page says to type one', async () => {
      const { http } = mount({
        [recordsAt(QUERY, null, HEDGEHOG.address, BIRTHS)]: hits([hit('b1', 'r1')]),
        [localRecordsAt(QUERY, BIRTHS)]: localHits([]),
        [heldAt(['b1'])]: held(),
      });

      await found('b1');
      click('births');
      await reading('prompt', t('recordsPrompt'));
      expect(queryElement(bookRow('b1'))).toBeNull();
      expect([said(HEDGEHOG.address, 'empty'), said(LOCAL_PLACE, 'empty')]).toEqual(['', '']);
      click('type');
      await foundHit('b1/r1');
      expect(text('prompt')).toBe('');
      expect(askedAny(http, 'GET /api/repositories/books')).toBe(1);
      expect(askedAny(http, 'GET /api/local/books')).toBe(1);
    });

    it('with a type of record asked and a text no search for records can take, the page says why', async () => {
      const { http } = mount({});
      await found('b1');
      click('births');
      await reading('prompt', t('recordsPrompt'));
      click('type-short');
      click('submit');
      await reading('prompt', Messages.asSentence(TOO_SHORT));
      expect(askedAny(http, 'GET /api/repositories/records')).toBe(0);
      expect(askedAny(http, 'GET /api/local/records')).toBe(0);
    });

    it('a text filter is kept without the spaces at its ends: a space typed after it asks nothing again', async () => {
      vi.useFakeTimers();
      const reference = filtersOf({ reference: REFERENCE });

      const { http } = mount({
        [booksAt('', null, HEDGEHOG.address, reference)]: books([]),
        [localBooksAt('', reference)]: localBooks(),
      });

      await vi.advanceTimersByTimeAsync(0);
      click('reference');
      await vi.advanceTimersByTimeAsync(BrowseModel.DELAY);
      expect(asked(http, booksAt('', null, HEDGEHOG.address, reference))).toBe(1);
      click('reference-spaced');
      await vi.advanceTimersByTimeAsync(BrowseModel.DELAY);
      expect(asked(http, booksAt('', null, HEDGEHOG.address, reference))).toBe(1);
      expect(asked(http, localBooksAt('', reference))).toBe(1);
    });

    it('Load more asks the next page with the match and filters of the search', async () => {
      const { http } = mount({
        ...nothingFor(QUERY, HEDGEHOG.address, LOOSE),
        [recordsAt(QUERY, null, HEDGEHOG.address, LOOSE)]: hits([hit('b1', 'r1')], 'next'),
        [recordsAt(QUERY, 'next', HEDGEHOG.address, LOOSE)]: hits([hit('b1', 'r2')]),
        [heldAt(['b1'])]: held(),
      });

      await found('b1');
      click('loose');
      click('type');
      await foundHit('b1/r1');
      fireEvent.click(getElement('.probe__more-records', place()));
      await foundHit('b1/r2');
      expect(asked(http, recordsAt(QUERY, 'next', HEDGEHOG.address, LOOSE))).toBe(1);
    });

    it('clearing the filters chooses every place again and keeps the match', async () => {
      const clear = filtersOf({ match: Match.Broad });

      const { http } = mount({
        [LIST]: listing(HEDGEHOG, ARCHIVE),
        [booksAt('', null, ARCHIVE.address)]: books([book('a1')]),
        [heldAt(['a1'], ARCHIVE.address)]: held(),
        [booksAt('', null, ARCHIVE.address, clear)]: books([]),
        [booksAt('', null, HEDGEHOG.address, clear)]: books([]),
        [localBooksAt('', clear)]: localBooks(),
      });

      await found('a1');
      click('loose');
      click('only-local');
      click('births');
      await reading('filtered', 'true');
      const routes = [booksAt('', null, ARCHIVE.address, clear), booksAt('', null, HEDGEHOG.address, clear)];
      const before = routes.map((route) => asked(http, route));
      click('clear');
      await reading('filtered', 'false');
      expect(text('chosen')).toBe('');
      const more = routes.map((route, at) => asked(http, route) - (before[at] ?? 0));
      expect(more).toEqual([1, 1]);
    });
  });

  describe('what was found, as one', () => {
    it('is counted in the places that found it, and each place counts its own', async () => {
      mount({
        [localBooksAt()]: localBooks(localBook('own')),
        [recordsAt(QUERY)]: hits([hit('b1', 'r1'), hit('b1', 'r2')]),
        [booksAt(QUERY)]: books([book('b3')]),
        [heldAt(['b3', 'b1'])]: held(),
      });

      await found('b1');
      expect(text('found')).toBe('1, 2');
      click('type');
      await foundHit('b1/r2');

      await reading('summary', tc(1, 'searchSummaryPlaces', {
        found: `${tc(2, 'searchSummaryRecords', { count: 2 })}, ${tc(1, 'searchSummaryBooks', { count: 1 })}`,
        count: 1,
      }));
    });

    it('nothing found anywhere for a text is said once, with no count', async () => {
      mount({});
      await found('b1');
      expect(text('nothing')).toBe('false');
      click('type');
      await reading('nothing', 'true');
      expect(text('summary')).toBe('');
    });
  });

  describe('the lists of places and archives', () => {
    it('ask every place chosen for its places as one types, merged, the most books first', async () => {
      const { http } = mount({
        [LIST]: listing(HEDGEHOG, ARCHIVE),
        [booksAt('', null, ARCHIVE.address)]: books([]),
        [placesAt()]: placeList(['Гатне', 2], ['Фастів', 1]),
        [placesAt('', ARCHIVE.address)]: refused('Nope', 500),
        [localPlacesAt()]: placeList(['Фастів', 4]),
        [placesAt('Дом')]: placeList(['Домоткань', 3]),
        [placesAt('Дом', ARCHIVE.address)]: placeList(['Домоткань', 1]),
        [localPlacesAt('Дом')]: new Error('down'),
      });

      await found('b1');
      click('open-places');
      await reading('place-choices', 'Фастів:5, Гатне:2');
      click('type-place');
      await reading('place-choices', 'Домоткань:4');
      expect(asked(http, placesAt('Дом'))).toBe(1);
    });

    it('ask only the places chosen', async () => {
      const { http } = mount({ [localPlacesAt()]: placeList(['Гатне', 1]) });
      await found('b1');
      click('only-local');
      click('open-places');
      await reading('place-choices', 'Гатне:1');
      expect(asked(http, placesAt())).toBe(0);
    });

    it('ask every place chosen for its archives, merged as the places are', async () => {
      mount({
        [archivesAt()]: archiveList(['ДАКО', 2], ['ЦДІАК', 1]),
        [LOCAL_ARCHIVES]: archiveList(['ЦДІАК', 3]),
      });

      await found('b1');
      click('open-archives');
      await reading('archive-choices', 'ЦДІАК:4, ДАКО:2');
    });
  });

  describe('searching', () => {
    it('waits for a pause in typing, then asks every place for the books and for the records of the text', async () => {
      vi.useFakeTimers();
      const { http } = mount({ [booksAt(QUERY)]: books([book('b3')]) });
      await vi.advanceTimersByTimeAsync(0);
      click('type');
      await vi.advanceTimersByTimeAsync(349);
      expect(asked(http, booksAt(QUERY))).toBe(0);
      await vi.advanceTimersByTimeAsync(1);

      [booksAt(QUERY), recordsAt(QUERY), localBooksAt(QUERY), localRecordsAt(QUERY)]
        .forEach((route) => expect(asked(http, route)).toBe(1));

      expect(getElement(bookRow('b3'))).toBeInTheDocument();
    });

    it('searches at once when the text is submitted', async () => {
      vi.useFakeTimers();
      const { http } = mount({ [booksAt(QUERY)]: books([book('b3')]) });
      await vi.advanceTimersByTimeAsync(0);
      click('type');
      click('submit');
      await vi.advanceTimersByTimeAsync(0);
      expect(asked(http, booksAt(QUERY))).toBe(1);
    });

    it('a text too short to be a name asks for books only, and that is no failure', async () => {
      const { http } = mount({
        [booksAt(SHORT)]: books([book('b3')]), [localBooksAt(SHORT)]: localBooks(),
      });

      await found('b1');
      click('type-short');
      await found('b3');
      expect(askedAny(http, 'GET /api/repositories/records')).toBe(0);
      expect(askedAny(http, 'GET /api/local/records')).toBe(0);
      expect(said(HEDGEHOG.address, 'failure')).toBe('');
      expect(said(LOCAL_PLACE, 'failure')).toBe('');
    });

    it('a place says it is searching until its answer comes', async () => {
      const answer = deferred<RawAnswer>();
      mount({ [booksAt()]: () => answer.promise });
      await waitFor(() => expect(place().dataset.loading).toBe('true'));
      await act(async () => answer.resolve(books([book('b1')])));
      await found('b1');
      expect(place().dataset.loading).toBe('false');
    });

    it('a place with nothing says so: no books yet where nothing was asked, nothing found for a text', async () => {
      mount({ [booksAt()]: books([]) });
      await waitFor(() => expect(said(HEDGEHOG.address, 'empty')).toBe(t('browseNoBooks')));
      expect(said(LOCAL_PLACE, 'empty')).toBe(t('searchLocalNone'));
      click('type');
      await waitFor(() => expect(said(HEDGEHOG.address, 'empty')).toBe(t('browseNothing')));
      expect(said(LOCAL_PLACE, 'empty')).toBe(t('browseNothing'));
    });

    it('a place says nothing of an empty list while a new search of it is read', async () => {
      const answer = deferred<RawAnswer>();
      mount({ [booksAt()]: books([]), [booksAt(QUERY)]: () => answer.promise });
      await waitFor(() => expect(said(HEDGEHOG.address, 'empty')).toBe(t('browseNoBooks')));
      click('type');
      click('submit');
      await waitFor(() => expect(place().dataset.loading).toBe('true'));
      expect(said(HEDGEHOG.address, 'empty')).toBe('');
      await act(async () => answer.resolve(books([])));
      await waitFor(() => expect(said(HEDGEHOG.address, 'empty')).toBe(t('browseNothing')));
    });

    it('a place whose pages bring nothing reads on five of them, then says nothing was found, with more to load', async () => {
      const cursors = [null, 'c1', 'c2', 'c3', 'c4', 'c5'];

      const { http } = mount(Object.fromEntries(cursors.map((cursor, at) => (
        [booksAt(QUERY, cursor), books([], `c${at + 1}`)]
      ))));

      await found('b1');
      click('type');
      click('submit');
      await waitFor(() => expect(said(HEDGEHOG.address, 'empty')).toBe(t('browseNothing')));
      expect(place().dataset.moreBooks).toBe('true');
      const pages = cursors.map((cursor) => asked(http, booksAt(QUERY, cursor)));
      expect(pages).toEqual(cursors.map(() => 1));
      expect(asked(http, booksAt(QUERY, 'c6'))).toBe(0);
    });

    it('closed while a place reads on past pages that bring nothing, asks for no further page', async () => {
      const page = deferred<RawAnswer>();

      const { http } = mount({
        [booksAt(QUERY)]: books([], 'c1'),
        [booksAt(QUERY, 'c1')]: () => page.promise,
      }, { closable: true });

      await found('b1');
      click('type');
      click('submit');
      await waitFor(() => expect(asked(http, booksAt(QUERY, 'c1'))).toBe(1));
      click('close');
      await act(async () => page.resolve(books([], 'c2')));
      await flush();
      expect(asked(http, booksAt(QUERY, 'c2'))).toBe(0);
      expect(queryElement('.probe__place')).toBeNull();
    });

    it('a repository that refuses says why on its own place, without Retry, and the others still answer', async () => {
      mount({
        [booksAt()]: refused('Nope', 500), [localBooksAt()]: localBooks(localBook('own')),
      });

      await waitFor(() => expect(said(HEDGEHOG.address, 'failure')).toBe('Nope.'));
      expect(getElement('.probe__place-failure', place()).dataset.retry).toBe('false');
      await found(LOCAL_KEY);
    });

    it('a repository that does not answer offers Retry on its place, and Retry asks it again', async () => {
      let healthy = false;

      const { http } = mount({
        [booksAt()]: () => (healthy ? books([book('b1')]) : new Error('down')),
      });

      await waitFor(() => expect(said(HEDGEHOG.address, 'failure')).toBe(t('notResponding')));
      expect(getElement('.probe__place-failure', place()).dataset.retry).toBe('true');
      expect(said(HEDGEHOG.address, 'empty')).toBe('');
      healthy = true;
      fireEvent.click(getElement('.probe__place-retry', place()));
      await found('b1');
      expect(asked(http, booksAt())).toBe(2);
    });

    it('loads the next page of a place’s books when asked, saying it is loading, and adds it after the first', async () => {
      const second = deferred<RawAnswer>();

      mount({
        [booksAt()]: books([book('b1')], 'next'),
        [booksAt('', 'next')]: () => second.promise,
        [heldAt(['b1'])]: held(),
        [heldAt(['b3'])]: held(),
      });

      await found('b1');
      expect(place().dataset.moreBooks).toBe('true');
      fireEvent.click(getElement('.probe__more-books', place()));
      await waitFor(() => expect(place().dataset.loadingMore).toBe('true'));
      await act(async () => second.resolve(books([book('b3')])));
      await found('b3');
      expect(allElements('.probe__book', place()).map((row) => row.dataset.key)).toEqual(['b1', 'b3']);
      expect(place().dataset.moreBooks).toBe('false');
    });

    it('loads the next page of a place’s records when asked', async () => {
      mount({
        [recordsAt(QUERY)]: hits([hit('b1', 'r1')], 'next'),
        [recordsAt(QUERY, 'next')]: hits([hit('b1', 'r2')]),
        [heldAt(['b1'])]: held(),
      });

      await found('b1');
      click('type');
      await foundHit('b1/r1');
      expect(place().dataset.moreRecords).toBe('true');
      fireEvent.click(getElement('.probe__more-records', place()));
      await foundHit('b1/r2');
      expect(place().dataset.moreRecords).toBe('false');
    });

    it('says when a place’s hits stop at the most a search shows', async () => {
      const many = Array.from({ length: CAP }, (_, index) => hit('b1', `r${index}`));
      mount({ [recordsAt(QUERY)]: hits(many), [heldAt(['b1'])]: held() });
      await found('b1');
      click('type');
      await waitFor(() => expect(said(HEDGEHOG.address, 'capped')).toBe(t('recordsCapped', { count: CAP })));
    });
  });

  describe('this computer', () => {
    const LOCAL_ROUTES = {
      [localBooksAt(QUERY)]: localBooks(localBook('own')),
      [localRecordsAt(QUERY)]: localHits([localHit('own', 'r1'), localHit('own', 'r2')]),
    };

    it('lists its books and the records of a name, the records under their book, each to open and none to download', async () => {
      mount(LOCAL_ROUTES);
      click('type');
      await found(LOCAL_KEY);
      await foundHit(`${LOCAL_KEY}/r1`);
      expect(said(LOCAL_PLACE, 'groups')).toBe(localBook('own').title);
      expect(allElements('.probe__hit', place(LOCAL_PLACE))).toHaveLength(2);
      expect(inRow(bookRow(LOCAL_KEY), 'held')).toBe('true');
      expect(inRow(bookRow(LOCAL_KEY), 'downloadable')).toBe('false');
    });

    it('opens a book where it lies, and the review page shows it', async () => {
      const { http } = mount({ ...LOCAL_ROUTES, [LOCAL_OPEN]: ok(OPENED) });
      click('type');
      await found(LOCAL_KEY);
      press(bookRow(LOCAL_KEY), 'open');
      await reading('folder', FOLDER);
      expect(bodyOf(http, '/api/local/open')).toEqual({ folder: LOCAL_FOLDER, name: 'own' });
    });

    it('opens the book of a hit at its record', async () => {
      const { http } = mount({ ...LOCAL_ROUTES, [LOCAL_OPEN]: ok(OPENED) });
      click('type');
      press(await foundHit(`${LOCAL_KEY}/r2`).then(() => hitRow(`${LOCAL_KEY}/r2`)), 'open');
      await reading('folder', FOLDER);

      expect(bodyOf(http, '/api/local/open'))
        .toEqual({ folder: LOCAL_FOLDER, name: 'own', record: 'r2' });
    });

    it('says when there were more hits than a search shows', async () => {
      mount({ ...LOCAL_ROUTES, [localRecordsAt(QUERY)]: localHits([localHit('own', 'r1')], true) });
      click('type');
      await waitFor(() => expect(said(LOCAL_PLACE, 'capped')).toBe(t('recordsCapped', { count: 1 })));
    });

    it('says on its place why it could not be searched', async () => {
      mount({ [localBooksAt()]: refused(FOLDER_GONE, 400) });
      await waitFor(() => expect(said(LOCAL_PLACE, 'failure')).toBe(FOLDER_GONE_SAID));
    });

    it('says why a book could not be opened', async () => {
      mount({ [localBooksAt()]: localBooks(localBook('own')), [LOCAL_OPEN]: refused(FOLDER_GONE, 400) });
      await found(LOCAL_KEY);
      press(bookRow(LOCAL_KEY), 'open');
      await statusIs(FOLDER_GONE_SAID, true, false);
      expect(text('folder')).toBe('none');
    });
  });

  describe('a book already in a recent folder', () => {
    it('is found out by asking which of the books listed are held', async () => {
      mount({ [heldAt(['b1', 'b2'])]: held('b2') });
      await waitFor(() => expect(inRow(bookRow('b2'), 'held')).toBe('true'));
      expect(inRow(bookRow('b1'), 'held')).toBe('false');
    });

    it('is opened there, not downloaded again, and the review page shows it while the search is busy', async () => {
      const answer = deferred<RawAnswer>();
      const { http } = mount({ [OPEN]: () => answer.promise });
      await found('b1');
      press(bookRow('b1'), 'open');
      await reading('busy', 'true');
      await act(async () => answer.resolve(ok(OPENED)));
      await reading('folder', FOLDER);
      expect(bodyOf(http, '/api/repositories/open')).toEqual({ repository: HEDGEHOG.address, book: 'b1' });
      expect(asked(http, DOWNLOAD)).toBe(0);
    });

    it('is opened at the record of a hit', async () => {
      const { http } = await searchedRecords({ [heldAt(['b1'])]: held('b1'), [OPEN]: ok(OPENED) });
      press(hitRow('b1/r1'), 'open');
      await reading('folder', FOLDER);

      expect(bodyOf(http, '/api/repositories/open'))
        .toEqual({ repository: HEDGEHOG.address, book: 'b1', record: 'r1' });
    });

    it('says why it could not be opened', async () => {
      mount({ [OPEN]: refused(FOLDER_GONE, 409) });
      await found('b1');
      press(bookRow('b1'), 'open');
      await statusIs(FOLDER_GONE_SAID, true, false);
      expect(text('folder')).toBe('none');
    });

    it('says the app is not responding when opening is not answered', async () => {
      mount({ [OPEN]: new Error('down') });
      await found('b1');
      press(bookRow('b1'), 'open');
      await statusIs(t('notResponding'), true, false);
    });
  });

  describe('downloading a book', () => {
    it('outside the desktop window says it needs the desktop app and asks nothing', async () => {
      const { http } = mount({}, { desktop: false });
      await found('b1');
      press(bookRow('b1'), 'download');
      await reading('desktop-needed', 'true');
      expect(asked(http, DOWNLOAD)).toBe(0);
    });

    it('downloads into the folder picked, marking the book as downloading and the search as busy until the answer, and the review page shows the book', async () => {
      const answer = deferred<RawAnswer>();
      const { http } = mount({ [DOWNLOAD]: () => answer.promise });
      await found('b1');
      press(bookRow('b1'), 'download');
      await waitFor(() => expect(inRow(bookRow('b1'), 'downloading')).toBe('true'));
      expect(text('busy')).toBe('true');
      await act(async () => answer.resolve(ok(OPENED)));
      await reading('folder', FOLDER);

      expect(bodyOf(http, '/api/repositories/download'))
        .toEqual({ repository: HEDGEHOG.address, book: 'b1', folder: FOLDER });
    });

    it('downloads from the repository the book was found in', async () => {
      const { http } = mount({
        [LIST]: listing(HEDGEHOG, ARCHIVE),
        [booksAt('', null, ARCHIVE.address)]: books([book('a1')]),
        [heldAt(['a1'], ARCHIVE.address)]: held(),
        [DOWNLOAD]: ok(OPENED),
      });

      await found('a1');
      press(bookRow('a1'), 'download');
      await reading('folder', FOLDER);

      expect(bodyOf(http, '/api/repositories/download'))
        .toEqual({ repository: ARCHIVE.address, book: 'a1', folder: FOLDER });
    });

    it('is busy while the folder is being picked, and downloads nothing when none is picked', async () => {
      const picked = deferred<string | null>();
      const { http } = mount({}, { pick: () => picked.promise });
      await found('b1');
      press(bookRow('b1'), 'download');
      await reading('busy', 'true');
      await act(async () => picked.resolve(null));
      await reading('busy', 'false');
      expect(asked(http, DOWNLOAD)).toBe(0);
    });

    it('starts no second download while one runs', async () => {
      const answer = deferred<RawAnswer>();
      const { http } = mount({ [DOWNLOAD]: () => answer.promise });
      await found('b1');
      press(bookRow('b1'), 'download');
      await waitFor(() => expect(inRow(bookRow('b1'), 'downloading')).toBe('true'));
      press(bookRow('b2'), 'download');
      await act(async () => {});
      expect(asked(http, DOWNLOAD)).toBe(1);
      await act(async () => answer.resolve(ok(OPENED)));
    });

    it('says on the book why the download was refused', async () => {
      mount({ [DOWNLOAD]: refused(NOT_EMPTY, 409) });
      await found('b1');
      press(bookRow('b1'), 'download');
      await waitFor(() => expect(inRow(bookRow('b1'), 'failure')).toBe(NOT_EMPTY_SAID));
      expect(text('busy')).toBe('false');
    });

    it('says which file is in the way when the folder has one of the book’s name', async () => {
      mount({ [DOWNLOAD]: refused(NAME_TAKEN, 409, { file: FILE }) });
      await found('b1');
      press(bookRow('b1'), 'download');

      await waitFor(() => expect(inRow(bookRow('b1'), 'failure'))
        .toBe(`${t('downloadNameTaken', { file: FILE })} ${t('downloadHint')}`));
    });

    it('says on the book that the app is not responding when the download is not answered', async () => {
      mount({ [DOWNLOAD]: new Error('down') });
      await found('b1');
      press(bookRow('b1'), 'download');
      await waitFor(() => expect(inRow(bookRow('b1'), 'failure')).toBe(t('notResponding')));
    });

    it('downloads the book of a hit to open at its record', async () => {
      const { http } = await searchedRecords({ [DOWNLOAD]: ok(OPENED) });
      press(hitRow('b1/r1'), 'download');
      await reading('folder', FOLDER);

      expect(bodyOf(http, '/api/repositories/download')).toEqual({
        repository: HEDGEHOG.address, book: 'b1', folder: FOLDER, record: 'r1',
      });
    });

    it('says on the hit why its download was refused', async () => {
      await searchedRecords({ [DOWNLOAD]: refused(NOT_EMPTY, 409) });
      press(hitRow('b1/r1'), 'download');
      await waitFor(() => expect(inRow(hitRow('b1/r1'), 'failure')).toBe(NOT_EMPTY_SAID));
    });

    it('says on the hit that the app is not responding when its download is not answered', async () => {
      await searchedRecords({ [DOWNLOAD]: new Error('down') });
      press(hitRow('b1/r1'), 'download');
      await waitFor(() => expect(inRow(hitRow('b1/r1'), 'failure')).toBe(t('notResponding')));
    });

    it('a bug while downloading is reported and the search is free again', async () => {
      const bug = new Error('a bug');
      const reported = vi.spyOn(console, 'error').mockImplementation(() => {});

      mount({
        [DOWNLOAD]: () => {
          throw bug;
        },
      });

      await found('b1');
      press(bookRow('b1'), 'download');
      await waitFor(() => expect(reported).toHaveBeenCalledWith(bug));
      await reading('busy', 'false');
      expect(inRow(bookRow('b1'), 'downloading')).toBe('false');
    });

    it('is not acted on when the answer comes after the search was closed', async () => {
      const answer = deferred<RawAnswer>();
      mount({ [DOWNLOAD]: () => answer.promise }, { closable: true });
      await found('b1');
      press(bookRow('b1'), 'download');
      await waitFor(() => expect(inRow(bookRow('b1'), 'downloading')).toBe('true'));
      click('close');
      await act(async () => answer.resolve(ok(OPENED)));
      expect(text('outside')).toBe('none');
      expect(queryElement('.probe__place')).toBeNull();
    });
  });
});
