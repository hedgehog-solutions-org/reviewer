import { act, fireEvent, waitFor } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import dialogStack from '@hooks/dialog-stack';
import { BookLogProvider, useBookLogOpen } from '@contexts/book-log';
import { useReview } from '@contexts/review';
import { SyncProvider } from '@contexts/sync';
import type { LogEntry } from '@typings/history';
import BookLogDialog from '@pages/review/components/book-log-dialog';
import {
  COMMITS, commit, commitPath, commitsPage,
} from '../../../../support/commit-routes';
import deferred from '../../../../support/deferred';
import {
  allElements, findElement, getElement, queryElement,
} from '../../../../support/elements';
import { type Route, ok } from '../../../../support/fake-http';
import mountReview from '../../../../support/mount-review';
import { linked } from '../../../../support/sync-views';
import flush from '../../../../support/flush';
import { t, tc } from '../../../../support/words';

const entry = (by: string, more: Partial<LogEntry> = {}): LogEntry => ({
  at: '2026-11-02T10:00:00Z',
  by,
  email: `${by.toLowerCase()}@example.org`,
  action: 'changed',
  item: 'record',
  record: 'r1',
  ...more,
});

const IVAN = entry('Ivan', {
  version: 2, diff: [{ path: 'fields.name', before: 'Ivan', after: 'Ivan P.' }],
});

const OLENA = entry('Olena', { record: 'r3', action: 'suggested' });
const BOOK_TITLE = 'Births 1946';
const ABOUT_IVAN = '1 · Ivan Petrenko';
const UNCERTAIN_WORD = 'Ivan';
const NAME_LABEL = 'Name';
const IVAN_SPOKEN = 'Ivan (ivan@example.org)';
const REFUSAL = 'the repository is down';
const REFUSAL_SAID = 'The repository is down.';
const SHOWN_RECORD = 'r3';

const MESSAGE = 'The January births,\nread again <b>in full</b>';

const JANUARY = commit('c1', {
  message: MESSAGE, entries: 4, counts: { record: { changed: 3, created: 1 } },
});

const ACCEPTED = commit('c2', {
  by: 'Maria', email: 'maria@example.org', entries: 12, counts: { record: { accepted: 12 } },
});

const COMMITS_PAGE_2 = `${COMMITS}?before=k1`;

const commitEntries = (id: string, entries: readonly LogEntry[], next: string | null = null) => ok({
  commit: commit(id), entries, next,
});

const Opener = () => {
  const open = useBookLogOpen();
  const { record } = useReview();

  return (
    <>
      <button type="button" className="probe__open" onClick={open}>open log</button>
      <p className="probe__record">{record?.id ?? '-'}</p>
    </>
  );
};

const mount = (routes: Readonly<Record<string, Route>> = {}) => mountReview(
  <SyncProvider>
    <BookLogProvider>
      <Opener />
      <BookLogDialog />
    </BookLogProvider>
  </SyncProvider>,
  {
    routes: {
      'GET /api/books/a/sync': ok(linked({ progress: { records: 10, accepted: 4 } })),
      'POST /api/books/a/sync/check': ok(linked({ progress: { records: 10, accepted: 4 } })),
      'GET /api/repositories': ok({ repositories: [] }),
      [COMMITS]: commitsPage([JANUARY, ACCEPTED]),
      ...routes,
    },
  },
);

const open = async () => {
  fireEvent.click(getElement('.probe__open'));
  await findElement('.dialog.book-log');
};

const rows = () => allElements('.book-log__row');
const list = () => getElement('.book-log__list');
const end = () => getElement('.book-log__end');
const message = () => getElement('.book-log__message', end());

const sized = (scrollHeight: number) => {
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function height(this: HTMLElement) {
    return this.classList.contains('book-log__scroll') ? scrollHeight : 0;
  });

  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function height(this: HTMLElement) {
    return this.classList.contains('book-log__scroll') ? 200 : 0;
  });
};

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => vi.restoreAllMocks());

describe('<BookLogDialog>', () => {
  describe('the book\'s log', () => {
    it('Escape closes it', async () => {
      await mount();
      await open();
      fireEvent.keyDown(list(), { key: 'Escape' });
      expect(queryElement('.dialog.book-log')).toBeNull();
    });

    it('the close button closes it and the focus goes back to where it was', async () => {
      await mount();
      const opener = getElement('.probe__open');
      opener.focus();
      await open();
      expect(getElement('.book-log__close')).toHaveAccessibleName(t('close'));
      fireEvent.click(getElement('.book-log__close'));
      expect(queryElement('.dialog.book-log')).toBeNull();
      expect(opener).toHaveFocus();
    });

    it('leaving the page closes it and leaves nothing on the page', async () => {
      await mount();
      await open();
      act(() => dialogStack.cancelAll());
      expect(queryElement('.book-log')).toBeNull();
    });
  });

  describe('the book\'s commits', () => {
    const commitRows = () => allElements('.book-log__row--commit');

    const openFirst = async () => {
      fireEvent.keyDown(list(), { key: 'Enter' });
      await waitFor(() => expect(getElement('.book-log__back')).toBeVisible());
    };

    it('lists the commits, each its time, who, its message or what it did, and how many changes it holds, the first selected, its details below, with the focus', async () => {
      const { http } = await mount();
      getElement('.probe__open').focus();
      await open();
      await waitFor(() => expect(commitRows()).toHaveLength(2));
      const [first, second] = commitRows();
      expect(getElement('.book-log__title')).toHaveTextContent(t('logTitle', { book: BOOK_TITLE }));
      expect(getElement('.dialog.book-log')).toHaveAccessibleName(t('logTitle', { book: BOOK_TITLE }));
      await waitFor(() => expect(getElement('.book-log__count')).toHaveTextContent(t('logProgress', { accepted: 4, records: 10 })));
      expect(getElement('time.book-log__when', first)).toHaveAttribute('datetime', JANUARY.at);
      expect(getElement('.book-log__name', first).textContent).toBe(JANUARY.by);
      expect(getElement('.book-log__email', first)).toHaveAccessibleName(IVAN_SPOKEN);
      expect(getElement('.book-log__text', first).textContent).toBe(MESSAGE);
      expect(getElement('.book-log__text', first)).not.toHaveClass('book-log__text--summary');
      expect(getElement('.book-log__changes', first).textContent).toBe(`4 ${tc(4, 'change')}`);
      expect(getElement('.book-log__text', second).textContent).toBe(t('bookCommitAccepted', { what: `12 ${tc(12, 'record')}` }));
      expect(getElement('.book-log__text', second)).toHaveClass('book-log__text--summary');
      expect(getElement('.book-log__changes', second).textContent).toBe(`12 ${tc(12, 'change')}`);
      expect(first).toHaveAttribute('aria-selected', 'true');
      expect(second).toHaveAttribute('aria-selected', 'false');
      expect(list()).toHaveAttribute('aria-activedescendant', first!.id);
      expect(list()).toHaveAttribute('aria-label', t('bookCommitsList'));
      expect(getElement('.book-log__line').textContent?.startsWith(`${IVAN_SPOKEN} · `)).toBe(true);
      expect(getElement('.book-log__said').textContent).toBe(MESSAGE);

      expect(getElement('.book-log__summary').textContent).toBe(
        [t('bookCommitCreated', { what: `1 ${tc(1, 'record')}` }), t('bookCommitChanged', { what: '3' })].join(', '),
      );

      expect(getElement('.book-log__open').textContent).toBe(t('bookCommitOpen'));
      expect(list()).toHaveFocus();
      expect(http.calls.filter((call) => call.path === '/api/books/a/log')).toHaveLength(0);
      expect(queryElement('.book-log__back')).toBeNull();
    });

    it('shows a message as the text it is: its markup is not markup and its line feeds stay', async () => {
      await mount();
      await open();
      await waitFor(() => expect(commitRows()).toHaveLength(2));
      expect(getElement('.book-log__said').textContent).toBe(MESSAGE);
      expect(queryElement('.book-log__said b')).toBeNull();
    });

    it('arrows move the selection and bring its row into sight, Home and End go to the ends, and a click selects and gives the list the focus', async () => {
      await mount();
      await open();
      await waitFor(() => expect(commitRows()).toHaveLength(2));
      vi.mocked(Element.prototype.scrollIntoView).mockClear();
      fireEvent.keyDown(list(), { key: 'ArrowDown' });
      expect(commitRows()[1]).toHaveAttribute('aria-selected', 'true');
      expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts).toEqual([commitRows()[1]]);
      expect(getElement('.book-log__line').textContent?.startsWith('Maria')).toBe(true);
      expect(queryElement('.book-log__said')).not.toBeVisible();
      fireEvent.keyDown(list(), { key: 'Home' });
      expect(commitRows()[0]).toHaveAttribute('aria-selected', 'true');
      fireEvent.keyDown(list(), { key: 'End' });
      expect(commitRows()[1]).toHaveAttribute('aria-selected', 'true');
      fireEvent.click(commitRows()[0]!);
      expect(commitRows()[0]).toHaveAttribute('aria-selected', 'true');
      expect(list()).toHaveFocus();
    });

    it('while the first page is read it says it is loading, over the shape of rows', async () => {
      const held = deferred<RawAnswer>();
      await mount({ [COMMITS]: () => held.promise });
      await open();
      expect(getElement('.skeleton__label', getElement('.book-log__skeleton')).textContent).toBe(t('logLoading'));
      expect(list()).toHaveAttribute('aria-busy', 'true');
      held.resolve(commitsPage([JANUARY]));
      await waitFor(() => expect(queryElement('.skeleton')).toBeNull());
      expect(list()).toHaveAttribute('aria-busy', 'false');
    });

    it('an empty book says nothing has been done', async () => {
      await mount({ [COMMITS]: commitsPage([]) });
      await open();
      await waitFor(() => expect(message().textContent).toBe(t('logEmpty')));
      expect(list()).not.toBeVisible();
    });

    it('a not_found first page stays on commits, displays the error, and retries commits only', async () => {
      let asks = 0;

      const { http } = await mount({
        [COMMITS]: () => {
          asks += 1;

          return asks === 1
            ? { status: 404, payload: { error: REFUSAL, code: 'not_found' } }
            : commitsPage([JANUARY]);
        },
      });

      await open();
      await waitFor(() => expect(message().textContent).toBe(REFUSAL_SAID));
      expect(end()).toHaveClass('book-log__end--error');
      expect(list()).toHaveAttribute('aria-label', t('bookCommitsList'));
      expect(rows()).toHaveLength(0);
      fireEvent.click(getElement('.book-log__retry'));
      await waitFor(() => expect(commitRows()).toHaveLength(1));

      expect(http.calls.map((call) => call.path).filter((path) => /\/(commits|log)(?:[/?]|$)/.test(path)))
        .toEqual(['/api/books/a/commits', '/api/books/a/commits']);
    });

    it('loads the next commits page at once if the first does not fill the list', async () => {
      const held = deferred<RawAnswer>();
      await mount({ [COMMITS]: commitsPage([JANUARY], 'k1'), [COMMITS_PAGE_2]: () => held.promise });
      await open();
      await waitFor(() => expect(commitRows()).toHaveLength(1));
      expect(end()).toHaveAttribute('role', 'status');
      expect(message()).toHaveTextContent(t('logLoading'));
      expect(getElement('.spinner', end())).toHaveAttribute('aria-hidden', 'true');
      expect(list()).toHaveAttribute('aria-busy', 'false');
      held.resolve(commitsPage([ACCEPTED]));
      await waitFor(() => expect(commitRows()).toHaveLength(2));
      expect(end()).not.toBeVisible();
    });

    it('asks for the next page once scrolled near the end', async () => {
      sized(1100);
      const { http } = await mount({ [COMMITS]: commitsPage([JANUARY], 'k1'), [COMMITS_PAGE_2]: commitsPage([ACCEPTED]) });
      await open();
      await waitFor(() => expect(commitRows()).toHaveLength(1));
      await flush();
      expect(http.calls.filter((call) => call.path.startsWith('/api/books/a/commits'))).toHaveLength(1);
      const box = getElement('.book-log__scroll');
      box.scrollTop = 800;
      fireEvent.scroll(box);
      await waitFor(() => expect(commitRows()).toHaveLength(2));
    });

    it('Enter opens the selected commit: its changes are listed with their details, under a strip that says whose and when, its message and what it did, and has a button back', async () => {
      await mount({ [commitPath('c1')]: commitEntries('c1', [IVAN, OLENA]) });
      await open();
      await waitFor(() => expect(commitRows()).toHaveLength(2));
      await openFirst();
      await waitFor(() => expect(rows()).toHaveLength(2));
      expect(commitRows()).toHaveLength(0);
      const [first, second] = rows();
      expect(getElement('time.book-log__when', first)).toHaveAttribute('datetime', IVAN.at);
      expect(getElement('.book-log__what', first)).toHaveTextContent(t('historyChanged'));
      expect(getElement('.book-log__about', first)).toHaveTextContent(ABOUT_IVAN);
      expect(getElement('.book-log__about .mark--uncertain', first)).toHaveTextContent(UNCERTAIN_WORD);
      expect(getElement('.book-log__email', first)).toHaveAccessibleName(IVAN_SPOKEN);
      expect(first).toHaveAttribute('aria-selected', 'true');
      expect(second).toHaveClass('book-log__row--suggestion');
      expect(list()).toHaveAttribute('aria-label', t('bookCommitEntriesList'));
      const strip = getElement('.book-log__opened');
      expect(getElement('.book-log__line', strip).textContent?.startsWith(`${IVAN_SPOKEN} · `)).toBe(true);
      expect(getElement('.book-log__said', strip).textContent).toBe(MESSAGE);
      expect(getElement('.book-log__back', strip).textContent).toContain(t('bookCommitBack'));
      expect(getElement('.book-log__detail .entry-detail__version').textContent).toBe(t('historyVersion', { version: 2 }));
      expect(getElement('.book-log__detail .entry-detail__label')).toHaveTextContent(NAME_LABEL);
      expect(list()).toHaveFocus();
    });

    it('the pane\'s button and a double click open it too', async () => {
      const { http } = await mount({
        [commitPath('c1')]: commitEntries('c1', [IVAN]), [commitPath('c2')]: commitEntries('c2', [OLENA]),
      });

      await open();
      await waitFor(() => expect(commitRows()).toHaveLength(2));
      fireEvent.click(getElement('.book-log__open'));
      await waitFor(() => expect(rows()).toHaveLength(1));
      expect(http.calls.map((call) => call.path)).toContain('/api/books/a/commits/c1');
      fireEvent.click(getElement('.book-log__back'));
      await waitFor(() => expect(commitRows()).toHaveLength(2));
      fireEvent.doubleClick(commitRows()[1]!);
      await waitFor(() => expect(rows()).toHaveLength(1));
      expect(http.calls.map((call) => call.path)).toContain('/api/books/a/commits/c2');
      expect(getElement('.book-log__line', getElement('.book-log__opened')).textContent?.startsWith('Maria')).toBe(true);
    });

    it('while a commit\'s first page is read it says it is loading, with the way back there', async () => {
      const held = deferred<RawAnswer>();
      await mount({ [commitPath('c1')]: () => held.promise });
      await open();
      await waitFor(() => expect(commitRows()).toHaveLength(2));
      await openFirst();
      expect(getElement('.skeleton__label', getElement('.book-log__skeleton')).textContent).toBe(t('logLoading'));
      expect(list()).toHaveAttribute('aria-busy', 'true');
      held.resolve(commitEntries('c1', [IVAN]));
      await waitFor(() => expect(rows()).toHaveLength(1));
      expect(queryElement('.skeleton')).toBeNull();
      expect(list()).toHaveFocus();
    });

    it('a refused page of a commit says why, and Retry asks for it again', async () => {
      let asks = 0;

      await mount({
        [commitPath('c1')]: () => {
          asks += 1;

          return asks === 1 ? { status: 422, payload: { error: REFUSAL } } : commitEntries('c1', [IVAN]);
        },
      });

      await open();
      await waitFor(() => expect(commitRows()).toHaveLength(2));
      await openFirst();
      await waitFor(() => expect(message().textContent).toBe(REFUSAL_SAID));
      fireEvent.click(getElement('.book-log__retry'));
      await waitFor(() => expect(rows()).toHaveLength(1));
    });

    it('reads a big commit a page at a time as it is scrolled', async () => {
      sized(1100);

      const { http } = await mount({
        [commitPath('c1')]: commitEntries('c1', [IVAN], 'e2'),
        [commitPath('c1', 'e2')]: commitEntries('c1', [OLENA]),
      });

      await open();
      await waitFor(() => expect(commitRows()).toHaveLength(2));
      await openFirst();
      await waitFor(() => expect(rows()).toHaveLength(1));
      await flush();
      expect(http.calls.filter((call) => call.path.includes('cursor='))).toHaveLength(0);
      const box = getElement('.book-log__scroll');
      box.scrollTop = 800;
      fireEvent.scroll(box);
      await waitFor(() => expect(rows()).toHaveLength(2));
    });

    it('Back, and Escape, return to the commits with the same one selected; Escape then closes', async () => {
      await mount({ [commitPath('c2')]: commitEntries('c2', [OLENA]) });
      await open();
      await waitFor(() => expect(commitRows()).toHaveLength(2));
      fireEvent.keyDown(list(), { key: 'ArrowDown' });
      await openFirst();
      await waitFor(() => expect(rows()).toHaveLength(1));
      fireEvent.click(getElement('.book-log__back'));
      await waitFor(() => expect(commitRows()).toHaveLength(2));
      expect(commitRows()[1]).toHaveAttribute('aria-selected', 'true');
      expect(queryElement('.book-log__opened')).toBeNull();
      expect(list()).toHaveAttribute('aria-label', t('bookCommitsList'));
      fireEvent.keyDown(list(), { key: 'Enter' });
      await waitFor(() => expect(rows()).toHaveLength(1));
      fireEvent.keyDown(list(), { key: 'Escape' });
      await waitFor(() => expect(commitRows()).toHaveLength(2));
      expect(queryElement('.dialog.book-log')).not.toBeNull();
      fireEvent.keyDown(list(), { key: 'Escape' });
      expect(queryElement('.dialog.book-log')).toBeNull();
    });

    it('the close button closes it from within a commit, and leaving the page does too', async () => {
      await mount({ [commitPath('c1')]: commitEntries('c1', [IVAN]) });
      await open();
      await waitFor(() => expect(commitRows()).toHaveLength(2));
      await openFirst();
      fireEvent.click(getElement('.book-log__close'));
      expect(queryElement('.dialog.book-log')).toBeNull();
      await open();
      await waitFor(() => expect(commitRows()).toHaveLength(2));
      await openFirst();
      act(() => dialogStack.cancelAll());
      expect(queryElement('.book-log')).toBeNull();
    });

    it('Show in the book, from the changes of a commit, selects the record and closes the log', async () => {
      await mount({ [commitPath('c1')]: commitEntries('c1', [IVAN, OLENA]) });
      await open();
      await waitFor(() => expect(commitRows()).toHaveLength(2));
      await openFirst();
      await waitFor(() => expect(rows()).toHaveLength(2));
      fireEvent.click(rows()[1]!);
      expect(getElement('.book-log__show')).toHaveTextContent(t('logShow'));
      fireEvent.click(getElement('.book-log__show'));
      await waitFor(() => expect(getElement('.probe__record').textContent).toBe(SHOWN_RECORD));
      expect(queryElement('.dialog.book-log')).toBeNull();
    });

    it('a commit entry about a record not in this copy offers no way to it', async () => {
      await mount({ [commitPath('c1')]: commitEntries('c1', [entry('Ivan', { record: 'gone' })]) });
      await open();
      await waitFor(() => expect(commitRows()).toHaveLength(2));
      await openFirst();
      await waitFor(() => expect(rows()).toHaveLength(1));
      expect(getElement('.book-log__about')).toHaveTextContent(t('logRecordUnknown'));
      expect(getElement('.book-log__show')).not.toBeVisible();
    });
  });
});
