import {
  act, fireEvent, screen, waitFor,
} from '@testing-library/preact';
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
import fakeHttp, { ok, type Route } from '../../support/fake-http';
import renderApp from '../../support/render-app';
import {
  ARCHIVE, DOWNLOAD, HEDGEHOG, LIST, OPEN, book, books, booksAt, held, heldAt, hit, hits,
  listing, recordsAt, refused,
} from '../../support/search-results';

const OPENED = reviewingAppState({ folder: '/books/b1', name: 'b1' });

const Probe = () => {
  const search = useSearch();
  const { state } = useApp();
  const { status } = search;

  return (
    <div>
      <p>{`folder: ${state.folder ?? 'none'}`}</p>
      <p>{`status: ${status ? `${status.text} | error: ${status.error} | retry: ${status.retry}` : 'none'}`}</p>
      <p>{`repositories: ${search.repositories.map((one) => one.name).join(', ')} | chosen: ${search.repository ?? 'none'}`}</p>
      <p>{`mode: ${search.mode} | query: ${search.query}`}</p>
      <p>{`more: ${search.hasMore} | loading more: ${search.loadingMore} | capped: ${search.capped ?? 'no'}`}</p>
      <p>{`busy: ${search.busy} | desktop needed: ${search.desktopNeeded}`}</p>
      <ul>
        {search.books.map((row) => (
          <li key={row.id}>{`book ${row.summary.title} | held: ${search.isHeld(row.id)} | downloading: ${row.downloading} | ${row.error ?? ''}`}</li>
        ))}
        {search.groups.flatMap((group) => group.rows).map((row) => (
          <li key={row.key}>{`hit ${row.key} | held: ${search.isHeld(row.hit.book.id)} | downloading: ${row.downloading} | ${row.error ?? ''}`}</li>
        ))}
      </ul>
      <button type="button" onClick={() => search.setQuery('Дунай')}>type</button>
      <button type="button" onClick={() => search.submit()}>submit</button>
      <button type="button" onClick={() => search.setRepository(ARCHIVE.address)}>archive</button>
      <button type="button" onClick={() => search.setMode(SearchMode.Records)}>records</button>
      <button type="button" onClick={() => search.setMode(SearchMode.Books)}>books</button>
      <button type="button" onClick={() => search.more()}>more</button>
      <button type="button" onClick={() => search.retry()}>retry</button>
      <button type="button" onClick={() => search.download('b1')}>download</button>
      <button type="button" onClick={() => search.openHeld('b1')}>open</button>
      {search.groups.flatMap((group) => group.rows).slice(0, 1).map((row) => (
        <span key={row.key}>
          <button type="button" onClick={() => search.downloadHit(row)}>download hit</button>
          <button type="button" onClick={() => search.openHeld(row.hit.book.id, row.hit.record.id)}>open hit</button>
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
      <p>{`outside: ${state.folder ?? 'none'}`}</p>
      <button type="button" onClick={() => setShown(false)}>close</button>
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

  const { desktop = true, pick = async () => '/books/b1', closable = false } = options;

  const view = renderApp(closable ? <Closable /> : <SearchProvider><Probe /></SearchProvider>, {
    http,
    state: appState({ desktop }),
    ...(desktop ? { desktop: { pick_folder: pick } } : {}),
  });

  return { ...view, http };
};

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
interface Calls { readonly calls: readonly { method: string; path: string }[] }

const asked = (http: Calls, route: string) => (
  http.calls.filter((call) => `${call.method} ${call.path}` === route).length
);

const askedAny = (http: Calls, start: string) => (
  http.calls.filter((call) => `${call.method} ${call.path}`.startsWith(start)).length
);

const status = (text: string) => screen.findByText(new RegExp(`^status: ${text}`));

describe('finding books and records', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('the repositories', () => {
    it('are read when the search opens, and it says they are loading until then', async () => {
      const list = deferred<RawAnswer>();
      mount({ [LIST]: () => list.promise });
      expect(screen.getByText('status: Loading… | error: false | retry: false')).toBeInTheDocument();
      await act(async () => list.resolve(listing(HEDGEHOG, ARCHIVE)));
      expect(await screen.findByText(`repositories: Hedgehog, Archive | chosen: ${HEDGEHOG.address}`)).toBeInTheDocument();
    });

    it('once read, the first one\'s books are searched with no text', async () => {
      const { http } = mount({});
      expect(await screen.findByText(/book Book b1/)).toBeInTheDocument();
      expect(asked(http, booksAt())).toBe(1);
    });

    it('says why they could not be read, with Retry', async () => {
      mount({ [LIST]: refused('Nope', 500) });
      expect(await status('Nope. \\| error: true \\| retry: true')).toBeInTheDocument();
    });

    it('says the app is not responding when the list is not answered', async () => {
      mount({ [LIST]: new Error('down') });
      expect(await status('Reviewer is not responding')).toBeInTheDocument();
    });

    it('are read again on Retry, and then the books are searched', async () => {
      let healthy = false;
      const { http } = mount({ [LIST]: () => (healthy ? listing(HEDGEHOG) : refused('Nope', 500)) });
      await status('Nope.');
      healthy = true;
      click('retry');
      expect(await screen.findByText(/book Book b1/)).toBeInTheDocument();
      expect(asked(http, LIST)).toBe(2);
    });

    it('when none is listed, nothing is searched and it still says loading', async () => {
      const { http } = mount({ [LIST]: listing() });
      await waitFor(() => expect(asked(http, LIST)).toBe(1));
      await act(async () => {});
      expect(screen.getByText(/^status: Loading…/)).toBeInTheDocument();
      expect(askedAny(http, 'GET /api/repositories/books')).toBe(0);
    });

    it('a text typed while they were read is searched once they are', async () => {
      const list = deferred<RawAnswer>();
      const { http } = mount({ [LIST]: () => list.promise, [booksAt('Дунай')]: books([book('b3')]) });
      click('type');
      await act(async () => list.resolve(listing(HEDGEHOG)));
      expect(await screen.findByText(/book Book b3/)).toBeInTheDocument();
      expect(asked(http, booksAt())).toBe(0);
    });

    it('choosing another one searches its books with the text typed', async () => {
      const { http } = mount({
        [LIST]: listing(HEDGEHOG, ARCHIVE),
        [booksAt('', null, ARCHIVE.address)]: books([book('a1')]),
        [heldAt(['a1'], ARCHIVE.address)]: held(),
      });

      await screen.findByText(/book Book b1/);
      click('archive');
      expect(await screen.findByText(/book Book a1/)).toBeInTheDocument();
      expect(screen.getByText(new RegExp(`chosen: ${ARCHIVE.address}`))).toBeInTheDocument();
      expect(asked(http, booksAt('', null, ARCHIVE.address))).toBe(1);
    });
  });

  describe('searching books', () => {
    it('waits for a pause in typing before it searches', async () => {
      vi.useFakeTimers();
      const { http } = mount({ [booksAt('Дунай')]: books([book('b3')]) });
      await vi.advanceTimersByTimeAsync(0);
      click('type');
      await vi.advanceTimersByTimeAsync(349);
      expect(asked(http, booksAt('Дунай'))).toBe(0);
      await vi.advanceTimersByTimeAsync(1);
      expect(asked(http, booksAt('Дунай'))).toBe(1);
      expect(screen.getByText(/book Book b3/)).toBeInTheDocument();
    });

    it('searches at once when the text is submitted', async () => {
      vi.useFakeTimers();
      const { http } = mount({ [booksAt('Дунай')]: books([book('b3')]) });
      await vi.advanceTimersByTimeAsync(0);
      click('type');
      click('submit');
      await vi.advanceTimersByTimeAsync(0);
      expect(asked(http, booksAt('Дунай'))).toBe(1);
      expect(screen.getByText(/book Book b3/)).toBeInTheDocument();
    });

    it('drops a late answer to an older query', async () => {
      const first = deferred<RawAnswer>();
      mount({ [booksAt()]: () => first.promise, [booksAt('Дунай')]: books([book('b3')]) });
      await waitFor(() => expect(screen.getByText(/^status: Searching…/)).toBeInTheDocument());
      click('type');
      click('submit');
      await screen.findByText(/book Book b3/);
      await act(async () => first.resolve(books([book('b1')])));
      expect(screen.queryByText(/book Book b1/)).not.toBeInTheDocument();
    });

    it('says it is searching until the answer comes', async () => {
      const answer = deferred<RawAnswer>();
      mount({ [booksAt()]: () => answer.promise });
      expect(await status('Searching… \\| error: false')).toBeInTheDocument();
      await act(async () => answer.resolve(books([book('b1')])));
      expect(await status('none')).toBeInTheDocument();
    });

    it('says the repository has no books when nothing was asked and none came', async () => {
      mount({ [booksAt()]: books([]) });
      expect(await status('This repository has no books yet.')).toBeInTheDocument();
    });

    it('says nothing was found for a text', async () => {
      mount({ [booksAt('Дунай')]: books([]) });
      await screen.findByText(/book Book b1/);
      click('type');
      click('submit');
      expect(await status('Nothing found')).toBeInTheDocument();
    });

    it('says why the repository refused, without Retry', async () => {
      mount({ [booksAt()]: refused('Nope', 500) });
      expect(await status('Nope. \\| error: true \\| retry: false')).toBeInTheDocument();
    });

    it('offers Retry when the server did not answer, and Retry asks again', async () => {
      let healthy = false;

      const { http } = mount({
        [booksAt()]: () => (healthy ? books([book('b1')]) : refused('the repository cannot be reached', 502)),
      });

      await status('.* \\| error: true \\| retry: true');
      healthy = true;
      click('retry');
      expect(await screen.findByText(/book Book b1/)).toBeInTheDocument();
      expect(asked(http, booksAt())).toBe(2);
    });

    it('loads the next page on More and adds it after the first', async () => {
      mount({
        [booksAt()]: books([book('b1')], 'c2'),
        [booksAt('', 'c2')]: books([book('b2')]),
        [heldAt(['b1'])]: held(),
        [heldAt(['b2'])]: held(),
      });

      expect(await screen.findByText(/more: true/)).toBeInTheDocument();
      click('more');
      expect(await screen.findByText(/book Book b2/)).toBeInTheDocument();
      expect(screen.getByText(/book Book b1/)).toBeInTheDocument();
      expect(screen.getByText(/more: false/)).toBeInTheDocument();
    });

    it('says the next page is loading while it is', async () => {
      const page = deferred<RawAnswer>();

      mount({
        [booksAt()]: books([book('b1')], 'c2'),
        [booksAt('', 'c2')]: () => page.promise,
        [heldAt(['b1'])]: held(),
        [heldAt(['b2'])]: held(),
      });

      await screen.findByText(/more: true/);
      click('more');
      expect(await screen.findByText(/loading more: true/)).toBeInTheDocument();
      await act(async () => page.resolve(books([book('b2')])));
      expect(await screen.findByText(/loading more: false/)).toBeInTheDocument();
    });
  });

  describe('searching records', () => {
    it('searches records for the text typed in books, which is kept', async () => {
      const { http } = mount({ [recordsAt('Дунай')]: hits([hit('b1', 'r1')]), [heldAt(['b1'])]: held() });
      await screen.findByText(/book Book b1/);
      click('type');
      click('records');
      expect(await screen.findByText(/hit b1\/r1/)).toBeInTheDocument();
      expect(screen.getByText('mode: records | query: Дунай')).toBeInTheDocument();
      expect(screen.queryByText(/book Book b1/)).not.toBeInTheDocument();
      expect(asked(http, recordsAt('Дунай'))).toBe(1);
    });

    it('asks for a text before it searches records', async () => {
      const { http } = mount({});
      await screen.findByText(/book Book b1/);
      click('records');
      expect(await status('Type a name')).toBeInTheDocument();
      expect(askedAny(http, 'GET /api/repositories/records')).toBe(0);
    });

    it('searches books again when Books is chosen again', async () => {
      const { http } = mount({});
      await screen.findByText(/book Book b1/);
      click('records');
      await status('Type a name');
      click('books');
      expect(await screen.findByText(/book Book b1/)).toBeInTheDocument();
      expect(asked(http, booksAt())).toBe(2);
    });

    it('keeps the mode while a download runs', async () => {
      const answer = deferred<RawAnswer>();
      const { http } = mount({ [DOWNLOAD]: () => answer.promise });
      await screen.findByText(/book Book b1/);
      click('download');
      await screen.findByText(/downloading: true/);
      click('records');
      expect(screen.getByText(/^mode: books/)).toBeInTheDocument();
      expect(askedAny(http, 'GET /api/repositories/records')).toBe(0);
      await act(async () => answer.resolve(ok(OPENED)));
    });

    it('says when the hits stop at the most a search shows', async () => {
      const many = Array.from({ length: 200 }, (_, at) => hit('b1', `r${at}`));
      mount({ [recordsAt('Дунай')]: hits(many), [heldAt(['b1'])]: held() });
      await screen.findByText(/book Book b1/);
      click('type');
      click('records');
      expect(await screen.findByText(/capped: Showing the first 200/)).toBeInTheDocument();
    });
  });

  describe('a book already in a recent folder', () => {
    it('is found out by asking which of the books listed are held', async () => {
      mount({ [heldAt(['b1', 'b2'])]: held('b2') });
      expect(await screen.findByText(/book Book b2 \| held: true/)).toBeInTheDocument();
      expect(screen.getByText(/book Book b1 \| held: false/)).toBeInTheDocument();
    });

    it('is opened there, not downloaded again, and the review page shows it', async () => {
      const { http } = mount({ [OPEN]: ok(OPENED) });
      await screen.findByText(/book Book b1/);
      click('open');
      expect(await screen.findByText('folder: /books/b1')).toBeInTheDocument();

      expect(http.calls.find((call) => call.path === '/api/repositories/open')?.body)
        .toEqual({ repository: HEDGEHOG.address, book: 'b1' });

      expect(asked(http, DOWNLOAD)).toBe(0);
    });

    it('is opened at the record of a hit', async () => {
      const { http } = mount({
        [recordsAt('Дунай')]: hits([hit('b1', 'r1')]), [heldAt(['b1'])]: held('b1'), [OPEN]: ok(OPENED),
      });

      await screen.findByText(/book Book b1/);
      click('type');
      click('records');
      await screen.findByText(/hit b1\/r1/);
      click('open hit');
      await screen.findByText('folder: /books/b1');

      expect(http.calls.find((call) => call.path === '/api/repositories/open')?.body)
        .toEqual({ repository: HEDGEHOG.address, book: 'b1', record: 'r1' });
    });

    it('says why it could not be opened', async () => {
      mount({ [OPEN]: refused('the folder is gone', 409) });
      await screen.findByText(/book Book b1/);
      click('open');
      expect(await status('The folder is gone. \\| error: true \\| retry: false')).toBeInTheDocument();
      expect(screen.getByText('folder: none')).toBeInTheDocument();
    });

    it('says the app is not responding when opening is not answered', async () => {
      mount({ [OPEN]: new Error('down') });
      await screen.findByText(/book Book b1/);
      click('open');
      expect(await status('Reviewer is not responding.* \\| error: true')).toBeInTheDocument();
    });

    it('says why it could not be opened even while a search is under way', async () => {
      const search = deferred<RawAnswer>();
      mount({ [OPEN]: refused('the folder is gone', 409), [booksAt('Дунай')]: () => search.promise });
      await screen.findByText(/book Book b1/);
      click('open');
      await status('The folder is gone.');
      click('type');
      click('submit');
      await act(async () => {});
      expect(screen.getByText(/^status: The folder is gone\./)).toBeInTheDocument();
      await act(async () => search.resolve(books([])));
    });

    it('keeps the search busy while it opens', async () => {
      const answer = deferred<RawAnswer>();
      mount({ [OPEN]: () => answer.promise });
      await screen.findByText(/book Book b1/);
      click('open');
      expect(await screen.findByText(/busy: true/)).toBeInTheDocument();
      await act(async () => answer.resolve(ok(OPENED)));
      expect(await screen.findByText('folder: /books/b1')).toBeInTheDocument();
    });
  });

  describe('downloading a book', () => {
    it('outside the desktop window says it needs the desktop app and asks nothing', async () => {
      const { http } = mount({}, { desktop: false });
      await screen.findByText(/book Book b1/);
      click('download');
      expect(await screen.findByText(/desktop needed: true/)).toBeInTheDocument();
      expect(asked(http, DOWNLOAD)).toBe(0);
    });

    it('downloads into the folder picked, and the review page shows the book', async () => {
      const { http } = mount({ [DOWNLOAD]: ok(OPENED) });
      await screen.findByText(/book Book b1/);
      click('download');
      expect(await screen.findByText('folder: /books/b1')).toBeInTheDocument();

      expect(http.calls.find((call) => call.path === '/api/repositories/download')?.body)
        .toEqual({ repository: HEDGEHOG.address, book: 'b1', folder: '/books/b1' });
    });

    it('downloads nothing when no folder is picked', async () => {
      const { http } = mount({ [DOWNLOAD]: ok(OPENED) }, { pick: async () => null });
      await screen.findByText(/book Book b1/);
      click('download');
      await waitFor(() => expect(screen.getByText(/busy: false/)).toBeInTheDocument());
      await act(async () => {});
      expect(asked(http, DOWNLOAD)).toBe(0);
    });

    it('is busy while the folder is being picked', async () => {
      const pick = deferred<string | null>();
      mount({}, { pick: () => pick.promise });
      await screen.findByText(/book Book b1/);
      click('download');
      expect(await screen.findByText(/busy: true/)).toBeInTheDocument();
      await act(async () => pick.resolve(null));
      expect(await screen.findByText(/busy: false/)).toBeInTheDocument();
    });

    it('marks the book as downloading and the search as busy until the answer', async () => {
      const answer = deferred<RawAnswer>();
      mount({ [DOWNLOAD]: () => answer.promise });
      await screen.findByText(/book Book b1/);
      click('download');
      expect(await screen.findByText(/book Book b1 .* downloading: true/)).toBeInTheDocument();
      expect(screen.getByText(/busy: true/)).toBeInTheDocument();
      await act(async () => answer.resolve(ok(OPENED)));
      expect(await screen.findByText('folder: /books/b1')).toBeInTheDocument();
    });

    it('starts no second download while one runs', async () => {
      const answer = deferred<RawAnswer>();
      const { http } = mount({ [DOWNLOAD]: () => answer.promise });
      await screen.findByText(/book Book b1/);
      click('download');
      await screen.findByText(/downloading: true/);
      click('download');
      await act(async () => {});
      expect(asked(http, DOWNLOAD)).toBe(1);
    });

    it('says on the book why the download was refused', async () => {
      mount({ [DOWNLOAD]: refused('this folder already holds a book') });
      await screen.findByText(/book Book b1/);
      click('download');
      expect(await screen.findByText(/book Book b1 .* downloading: false \| This folder already holds a book\. Choose/)).toBeInTheDocument();
      expect(screen.getByText('folder: none')).toBeInTheDocument();
    });

    it('says on the book that the app is not responding when the download is not answered', async () => {
      mount({ [DOWNLOAD]: new Error('down') });
      await screen.findByText(/book Book b1/);
      click('download');
      expect(await screen.findByText(/book Book b1 .* \| Reviewer is not responding/)).toBeInTheDocument();
    });

    it('downloads the book of a hit to open at its record', async () => {
      const { http } = mount({
        [recordsAt('Дунай')]: hits([hit('b1', 'r1')]), [heldAt(['b1'])]: held(), [DOWNLOAD]: ok(OPENED),
      });

      await screen.findByText(/book Book b1/);
      click('type');
      click('records');
      await screen.findByText(/hit b1\/r1/);
      click('download hit');
      await screen.findByText('folder: /books/b1');

      expect(http.calls.find((call) => call.path === '/api/repositories/download')?.body)
        .toEqual({
          repository: HEDGEHOG.address, book: 'b1', folder: '/books/b1', record: 'r1',
        });
    });

    it('says on the hit why its download was refused', async () => {
      mount({
        [recordsAt('Дунай')]: hits([hit('b1', 'r1')]),
        [heldAt(['b1'])]: held(),
        [DOWNLOAD]: refused("a file of this book's name is already in this folder", 422, { file: 'b1.json' }),
      });

      await screen.findByText(/book Book b1/);
      click('type');
      click('records');
      await screen.findByText(/hit b1\/r1/);
      click('download hit');
      expect(await screen.findByText(/hit b1\/r1 .* \| .*b1\.json/)).toBeInTheDocument();
    });

    it('says on the hit that the app is not responding when its download is not answered', async () => {
      mount({
        [recordsAt('Дунай')]: hits([hit('b1', 'r1')]), [heldAt(['b1'])]: held(), [DOWNLOAD]: new Error('down'),
      });

      await screen.findByText(/book Book b1/);
      click('type');
      click('records');
      await screen.findByText(/hit b1\/r1/);
      click('download hit');
      expect(await screen.findByText(/hit b1\/r1 .* \| Reviewer is not responding/)).toBeInTheDocument();
    });

    it('a bug while downloading is reported and the search is free again', async () => {
      const bug = new Error('a bug');
      const reported = vi.spyOn(console, 'error').mockImplementation(() => {});

      mount({
        [DOWNLOAD]: () => {
          throw bug;
        },
      });

      await screen.findByText(/book Book b1/);
      click('download');
      await waitFor(() => expect(reported).toHaveBeenCalledWith(bug));
      expect(await screen.findByText(/busy: false/)).toBeInTheDocument();
      expect(screen.getByText(/book Book b1 .* downloading: false/)).toBeInTheDocument();
    });

    it('is not acted on when the answer comes after the search was closed', async () => {
      const answer = deferred<RawAnswer>();
      mount({ [DOWNLOAD]: () => answer.promise }, { closable: true });
      await screen.findByText(/book Book b1/);
      click('download');
      await screen.findByText(/downloading: true/);
      click('close');
      await act(async () => answer.resolve(ok(OPENED)));
      expect(screen.getByText('outside: none')).toBeInTheDocument();
    });
  });
});
