import { act, fireEvent, waitFor } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import {
  afterEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import { useApp } from '@contexts/app';
import { SearchMode } from '@models/search/browse-model';
import { SearchProvider, useSearch } from '@contexts/search';
import { appState, reviewingAppState } from '../../support/app-state';
import deferred from '../../support/deferred';
import { findElement, getElement, queryElement } from '../../support/elements';
import fakeHttp, { ok, type Route } from '../../support/fake-http';
import renderApp from '../../support/render-app';
import {
  ARCHIVE, DOWNLOAD, HEDGEHOG, LIST, OPEN, book, books, booksAt, held, heldAt, hit, hits,
  listing, recordsAt, refused,
} from '../../support/search-results';
import { t } from '../../support/words';

const FOLDER = '/books/b1';
const OPENED = reviewingAppState({ folder: FOLDER, name: 'b1' });
const QUERY = 'Дунай';
const CAP = 200;
const FOLDER_GONE = 'the folder is gone';
const FOLDER_GONE_SAID = 'The folder is gone.';
const NOT_EMPTY = 'this folder already holds a book';
const NOT_EMPTY_SAID = `This folder already holds a book. ${t('downloadHint')}`;
const NAME_TAKEN = "a file of this book's name is already in this folder";
const FILE = 'b1.json';

const Probe = () => {
  const search = useSearch();
  const { state } = useApp();
  const { status } = search;
  const hitRows = search.groups.flatMap((group) => group.rows);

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
      <p className="probe__repositories">{search.repositories.map((one) => one.name).join(', ')}</p>
      <p className="probe__chosen">{search.repository ?? 'none'}</p>
      <p className="probe__mode">{search.mode}</p>
      <p className="probe__query">{search.query}</p>
      <p className="probe__has-more">{String(search.hasMore)}</p>
      <p className="probe__loading-more">{String(search.loadingMore)}</p>
      <p className="probe__capped">{search.capped ?? ''}</p>
      <p className="probe__busy">{String(search.busy)}</p>
      <p className="probe__desktop-needed">{String(search.desktopNeeded)}</p>
      <ul>
        {search.books.map((row) => (
          <li key={row.id} className="probe__book" data-id={row.id}>
            <span className="probe__title">{row.summary.title}</span>
            <span className="probe__held">{String(search.isHeld(row.id))}</span>
            <span className="probe__downloading">{String(row.downloading)}</span>
            <span className="probe__failure">{row.error ?? ''}</span>
          </li>
        ))}
        {hitRows.map((row) => (
          <li key={row.key} className="probe__hit" data-key={row.key}>
            <span className="probe__held">{String(search.isHeld(row.hit.book.id))}</span>
            <span className="probe__downloading">{String(row.downloading)}</span>
            <span className="probe__failure">{row.error ?? ''}</span>
          </li>
        ))}
      </ul>
      <button type="button" className="probe__type" onClick={() => search.setQuery(QUERY)}>type</button>
      <button type="button" className="probe__submit" onClick={() => search.submit()}>submit</button>
      <button type="button" className="probe__archive" onClick={() => search.setRepository(ARCHIVE.address)}>archive</button>
      <button type="button" className="probe__records" onClick={() => search.setMode(SearchMode.Records)}>records</button>
      <button type="button" className="probe__books" onClick={() => search.setMode(SearchMode.Books)}>books</button>
      <button type="button" className="probe__more" onClick={() => search.more()}>more</button>
      <button type="button" className="probe__retry" onClick={() => search.retry()}>retry</button>
      <button type="button" className="probe__download" onClick={() => search.download('b1')}>download</button>
      <button type="button" className="probe__open" onClick={() => search.openHeld('b1')}>open</button>
      {hitRows.slice(0, 1).map((row) => (
        <span key={row.key}>
          <button type="button" className="probe__download-hit" onClick={() => search.downloadHit(row)}>download hit</button>
          <button type="button" className="probe__open-hit" onClick={() => search.openHeld(row.hit.book.id, row.hit.record.id)}>open hit</button>
        </span>
      ))}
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

const mount = (routes: Record<string, Route>, options: Options = {}) => {
  const http = fakeHttp({
    [LIST]: listing(HEDGEHOG),
    [booksAt()]: books([book('b1'), book('b2')]),
    [heldAt(['b1', 'b2'])]: held(),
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
const bookRow = (id: string) => `.probe__book[data-id="${id}"]`;
const hitRow = (key: string) => `.probe__hit[data-key="${key}"]`;
const found = (id: string) => findElement(bookRow(id));
const foundHit = (key: string) => findElement(hitRow(key));
const inRow = (row: string, part: string) => getElement(`.probe__${part}`, getElement(row)).textContent;
const reading = (name: string, value: string) => waitFor(() => expect(text(name)).toBe(value));
interface Calls { readonly calls: readonly { method: string; path: string; body?: unknown }[] }

const asked = (http: Calls, route: string) => (
  http.calls.filter((call) => `${call.method} ${call.path}` === route).length
);

const askedAny = (http: Calls, start: string) => (
  http.calls.filter((call) => `${call.method} ${call.path}`.startsWith(start)).length
);

const bodyOf = (http: Calls, path: string) => http.calls.find((call) => call.path === path)?.body;

const statusIs = (said: string, error = false, retry = false) => waitFor(() => {
  expect(text('status')).toBe(said);

  expect(getElement('.probe__status').dataset).toMatchObject({
    present: 'true', error: String(error), retry: String(retry),
  });
});

const noStatus = () => waitFor(() => expect(getElement('.probe__status').dataset.present).toBe('false'));

const searchedRecords = async (more: Record<string, Route> = {}) => {
  const view = mount({
    [recordsAt(QUERY)]: hits([hit('b1', 'r1')]), [heldAt(['b1'])]: held(), ...more,
  });

  await found('b1');
  click('type');
  click('records');
  await foundHit('b1/r1');

  return view;
};

describe('<SearchProvider>', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('the repositories', () => {
    it('are read when the search opens, saying they are loading until then, and the first one\'s books are searched with no text', async () => {
      const list = deferred<RawAnswer>();
      const { http } = mount({ [LIST]: () => list.promise });
      await statusIs(t('repositoriesLoading'));
      await act(async () => list.resolve(listing(HEDGEHOG, ARCHIVE)));
      await reading('repositories', `${HEDGEHOG.name}, ${ARCHIVE.name}`);
      expect(text('chosen')).toBe(HEDGEHOG.address);
      await found('b1');
      expect(asked(http, booksAt())).toBe(1);
    });

    it('says why they could not be read, with Retry', async () => {
      mount({ [LIST]: refused('Nope', 500) });
      await statusIs('Nope.', true, true);
    });

    it('says the app is not responding when the list is not answered', async () => {
      mount({ [LIST]: new Error('down') });
      await statusIs(t('notResponding'), true, true);
    });

    it('are read again on Retry, and then the books are searched', async () => {
      let healthy = false;
      const { http } = mount({ [LIST]: () => (healthy ? listing(HEDGEHOG) : refused('Nope', 500)) });
      await statusIs('Nope.', true, true);
      healthy = true;
      click('retry');
      await found('b1');
      expect(asked(http, LIST)).toBe(2);
    });

    it('when none is listed, nothing is searched and it still says loading', async () => {
      const { http } = mount({ [LIST]: listing() });
      await waitFor(() => expect(asked(http, LIST)).toBe(1));
      await act(async () => {});
      expect(text('status')).toBe(t('repositoriesLoading'));
      expect(askedAny(http, 'GET /api/repositories/books')).toBe(0);
    });

    it('a text typed while they were read is searched once they are', async () => {
      const list = deferred<RawAnswer>();
      const { http } = mount({ [LIST]: () => list.promise, [booksAt(QUERY)]: books([book('b3')]) });
      click('type');
      await act(async () => list.resolve(listing(HEDGEHOG)));
      await found('b3');
      expect(asked(http, booksAt())).toBe(0);
    });

    it('choosing another one searches its books with the text typed', async () => {
      const { http } = mount({
        [LIST]: listing(HEDGEHOG, ARCHIVE),
        [booksAt('', null, ARCHIVE.address)]: books([book('a1')]),
        [heldAt(['a1'], ARCHIVE.address)]: held(),
      });

      await found('b1');
      click('archive');
      await found('a1');
      expect(text('chosen')).toBe(ARCHIVE.address);
      expect(asked(http, booksAt('', null, ARCHIVE.address))).toBe(1);
    });
  });

  describe('searching books', () => {
    it('waits for a pause in typing before it searches', async () => {
      vi.useFakeTimers();
      const { http } = mount({ [booksAt(QUERY)]: books([book('b3')]) });
      await vi.advanceTimersByTimeAsync(0);
      click('type');
      await vi.advanceTimersByTimeAsync(349);
      expect(asked(http, booksAt(QUERY))).toBe(0);
      await vi.advanceTimersByTimeAsync(1);
      expect(asked(http, booksAt(QUERY))).toBe(1);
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
      expect(getElement(bookRow('b3'))).toBeInTheDocument();
    });

    it('drops a late answer to an older query', async () => {
      const first = deferred<RawAnswer>();
      mount({ [booksAt()]: () => first.promise, [booksAt(QUERY)]: books([book('b3')]) });
      await statusIs(t('browseLoading'));
      click('type');
      click('submit');
      await found('b3');
      await act(async () => first.resolve(books([book('b1')])));
      expect(queryElement(bookRow('b1'))).toBeNull();
    });

    it('says it is searching until the answer comes', async () => {
      const answer = deferred<RawAnswer>();
      mount({ [booksAt()]: () => answer.promise });
      await statusIs(t('browseLoading'));
      await act(async () => answer.resolve(books([book('b1')])));
      await noStatus();
    });

    it('says the repository has no books when nothing was asked and none came', async () => {
      mount({ [booksAt()]: books([]) });
      await statusIs(t('browseNoBooks'));
    });

    it('says nothing was found for a text', async () => {
      mount({ [booksAt(QUERY)]: books([]) });
      await found('b1');
      click('type');
      click('submit');
      await statusIs(t('browseNothing'));
    });

    it('says why the repository refused, without Retry', async () => {
      mount({ [booksAt()]: refused('Nope', 500) });
      await statusIs('Nope.', true, false);
    });

    it('offers Retry when the server did not answer, and Retry asks again', async () => {
      let healthy = false;

      const { http } = mount({
        [booksAt()]: () => (healthy ? books([book('b1')]) : refused('the repository cannot be reached', 502)),
      });

      await waitFor(() => expect(getElement('.probe__status').dataset).toMatchObject({ error: 'true', retry: 'true' }));
      healthy = true;
      click('retry');
      await found('b1');
      expect(asked(http, booksAt())).toBe(2);
    });

    it('loads the next page on More, saying it is loading, and adds it after the first', async () => {
      const page = deferred<RawAnswer>();

      mount({
        [booksAt()]: books([book('b1')], 'c2'),
        [booksAt('', 'c2')]: () => page.promise,
        [heldAt(['b1'])]: held(),
        [heldAt(['b2'])]: held(),
      });

      await reading('has-more', 'true');
      click('more');
      await reading('loading-more', 'true');
      await act(async () => page.resolve(books([book('b2')])));
      await found('b2');
      expect(getElement(bookRow('b1'))).toBeInTheDocument();
      expect(text('has-more')).toBe('false');
      await reading('loading-more', 'false');
    });
  });

  describe('searching records', () => {
    it('searches records for the text typed in books, which is kept', async () => {
      const { http } = await searchedRecords();
      expect(text('mode')).toBe(SearchMode.Records);
      expect(text('query')).toBe(QUERY);
      expect(queryElement(bookRow('b1'))).toBeNull();
      expect(asked(http, recordsAt(QUERY))).toBe(1);
    });

    it('asks for a text before it searches records', async () => {
      const { http } = mount({});
      await found('b1');
      click('records');
      await statusIs(t('recordsPrompt'));
      expect(askedAny(http, 'GET /api/repositories/records')).toBe(0);
    });

    it('searches books again when Books is chosen again', async () => {
      const { http } = mount({});
      await found('b1');
      click('records');
      await statusIs(t('recordsPrompt'));
      click('books');
      await found('b1');
      expect(asked(http, booksAt())).toBe(2);
    });

    it('keeps the mode while a download runs', async () => {
      const answer = deferred<RawAnswer>();
      const { http } = mount({ [DOWNLOAD]: () => answer.promise });
      await found('b1');
      click('download');
      await waitFor(() => expect(inRow(bookRow('b1'), 'downloading')).toBe('true'));
      click('records');
      expect(text('mode')).toBe(SearchMode.Books);
      expect(askedAny(http, 'GET /api/repositories/records')).toBe(0);
      await act(async () => answer.resolve(ok(OPENED)));
    });

    it('says when the hits stop at the most a search shows', async () => {
      const many = Array.from({ length: CAP }, (_, at) => hit('b1', `r${at}`));
      mount({ [recordsAt(QUERY)]: hits(many), [heldAt(['b1'])]: held() });
      await found('b1');
      click('type');
      click('records');
      await reading('capped', t('recordsCapped', { count: String(CAP) }));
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
      click('open');
      await reading('busy', 'true');
      await act(async () => answer.resolve(ok(OPENED)));
      await reading('folder', FOLDER);
      expect(bodyOf(http, '/api/repositories/open')).toEqual({ repository: HEDGEHOG.address, book: 'b1' });
      expect(asked(http, DOWNLOAD)).toBe(0);
    });

    it('is opened at the record of a hit', async () => {
      const { http } = await searchedRecords({ [heldAt(['b1'])]: held('b1'), [OPEN]: ok(OPENED) });
      click('open-hit');
      await reading('folder', FOLDER);

      expect(bodyOf(http, '/api/repositories/open'))
        .toEqual({ repository: HEDGEHOG.address, book: 'b1', record: 'r1' });
    });

    it('says why it could not be opened', async () => {
      mount({ [OPEN]: refused(FOLDER_GONE, 409) });
      await found('b1');
      click('open');
      await statusIs(FOLDER_GONE_SAID, true, false);
      expect(text('folder')).toBe('none');
    });

    it('says the app is not responding when opening is not answered', async () => {
      mount({ [OPEN]: new Error('down') });
      await found('b1');
      click('open');
      await statusIs(t('notResponding'), true, false);
    });

    it('says why it could not be opened even while a search is under way', async () => {
      const search = deferred<RawAnswer>();
      mount({ [OPEN]: refused(FOLDER_GONE, 409), [booksAt(QUERY)]: () => search.promise });
      await found('b1');
      click('open');
      await statusIs(FOLDER_GONE_SAID, true, false);
      click('type');
      click('submit');
      await act(async () => {});
      expect(text('status')).toBe(FOLDER_GONE_SAID);
      await act(async () => search.resolve(books([])));
    });
  });

  describe('downloading a book', () => {
    it('outside the desktop window says it needs the desktop app and asks nothing', async () => {
      const { http } = mount({}, { desktop: false });
      await found('b1');
      click('download');
      await reading('desktop-needed', 'true');
      expect(asked(http, DOWNLOAD)).toBe(0);
    });

    it('downloads into the folder picked, marking the book as downloading and the search as busy until the answer, and the review page shows the book', async () => {
      const answer = deferred<RawAnswer>();
      const { http } = mount({ [DOWNLOAD]: () => answer.promise });
      await found('b1');
      click('download');
      await waitFor(() => expect(inRow(bookRow('b1'), 'downloading')).toBe('true'));
      expect(text('busy')).toBe('true');
      await act(async () => answer.resolve(ok(OPENED)));
      await reading('folder', FOLDER);

      expect(bodyOf(http, '/api/repositories/download'))
        .toEqual({ repository: HEDGEHOG.address, book: 'b1', folder: FOLDER });
    });

    it('is busy while the folder is being picked, and downloads nothing when none is picked', async () => {
      const pick = deferred<string | null>();
      const { http } = mount({ [DOWNLOAD]: ok(OPENED) }, { pick: () => pick.promise });
      await found('b1');
      click('download');
      await reading('busy', 'true');
      await act(async () => pick.resolve(null));
      await reading('busy', 'false');
      await act(async () => {});
      expect(asked(http, DOWNLOAD)).toBe(0);
    });

    it('starts no second download while one runs', async () => {
      const answer = deferred<RawAnswer>();
      const { http } = mount({ [DOWNLOAD]: () => answer.promise });
      await found('b1');
      click('download');
      await waitFor(() => expect(inRow(bookRow('b1'), 'downloading')).toBe('true'));
      click('download');
      await act(async () => {});
      expect(asked(http, DOWNLOAD)).toBe(1);
    });

    it('says on the book why the download was refused', async () => {
      mount({ [DOWNLOAD]: refused(NOT_EMPTY) });
      await found('b1');
      click('download');
      await waitFor(() => expect(inRow(bookRow('b1'), 'failure')).toBe(NOT_EMPTY_SAID));
      expect(inRow(bookRow('b1'), 'downloading')).toBe('false');
      expect(text('folder')).toBe('none');
    });

    it('says on the book that the app is not responding when the download is not answered', async () => {
      mount({ [DOWNLOAD]: new Error('down') });
      await found('b1');
      click('download');
      await waitFor(() => expect(inRow(bookRow('b1'), 'failure')).toBe(t('notResponding')));
    });

    it('downloads the book of a hit to open at its record', async () => {
      const { http } = await searchedRecords({ [DOWNLOAD]: ok(OPENED) });
      click('download-hit');
      await reading('folder', FOLDER);

      expect(bodyOf(http, '/api/repositories/download')).toEqual({
        repository: HEDGEHOG.address, book: 'b1', folder: FOLDER, record: 'r1',
      });
    });

    it('says on the hit why its download was refused', async () => {
      await searchedRecords({ [DOWNLOAD]: refused(NAME_TAKEN, 422, { file: FILE }) });
      click('download-hit');
      const said = `${t('downloadNameTaken', { file: FILE })} ${t('downloadHint')}`;
      await waitFor(() => expect(inRow(hitRow('b1/r1'), 'failure')).toBe(said));
    });

    it('says on the hit that the app is not responding when its download is not answered', async () => {
      await searchedRecords({ [DOWNLOAD]: new Error('down') });
      click('download-hit');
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
      click('download');
      await waitFor(() => expect(reported).toHaveBeenCalledWith(bug));
      await reading('busy', 'false');
      expect(inRow(bookRow('b1'), 'downloading')).toBe('false');
    });

    it('is not acted on when the answer comes after the search was closed', async () => {
      const answer = deferred<RawAnswer>();
      mount({ [DOWNLOAD]: () => answer.promise }, { closable: true });
      await found('b1');
      click('download');
      await waitFor(() => expect(inRow(bookRow('b1'), 'downloading')).toBe('true'));
      click('close');
      await act(async () => answer.resolve(ok(OPENED)));
      expect(text('outside')).toBe('none');
    });
  });
});
