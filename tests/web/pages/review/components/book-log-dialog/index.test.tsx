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
import deferred from '../../../../support/deferred';
import {
  allElements, findElement, getElement, queryElement,
} from '../../../../support/elements';
import { type Call, type Route, ok } from '../../../../support/fake-http';
import mountReview from '../../../../support/mount-review';
import { linked } from '../../../../support/sync-views';
import flush from '../../../../support/flush';
import { t } from '../../../../support/words';

const LOG = 'GET /api/books/a/log';
const PAGE_2 = 'GET /api/books/a/log?before=c1';

const entry = (by: string, more: Partial<LogEntry> = {}): LogEntry => ({
  at: '2026-11-02T10:00:00Z', by, action: 'changed', item: 'record', record: 'r1', ...more,
});

const IVAN = entry('Ivan', {
  email: 'ivan@example.org', version: 2, diff: [{ path: 'fields.name', before: 'Ivan', after: 'Ivan P.' }],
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
const page = (entries: readonly LogEntry[], next: string | null = null) => ok({ entries, next });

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
      [LOG]: page([IVAN, OLENA]),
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

const logCalls = (http: { calls: readonly Call[] }) => http.calls
  .filter((each) => each.path.startsWith('/api/books/a/log'));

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
    it('once opened it is titled by the book, counts its accepted records, lists the rows with the first one selected and its details below, and has the focus', async () => {
      await mount();
      getElement('.probe__open').focus();
      await open();
      expect(getElement('.book-log__title').textContent).toBe(t('logTitle', { book: BOOK_TITLE }));
      expect(getElement('.dialog.book-log')).toHaveAccessibleName(t('logTitle', { book: BOOK_TITLE }));
      await waitFor(() => expect(getElement('.book-log__count').textContent).toBe(t('logProgress', { accepted: 4, records: 10 })));
      await waitFor(() => expect(rows()).toHaveLength(2));
      const [first, second] = rows();
      expect(getElement('time.book-log__when', first)).toHaveAttribute('datetime', IVAN.at);
      expect(getElement('.book-log__what', first).textContent).toBe(t('historyChanged'));
      expect(getElement('.book-log__about', first).textContent).toBe(ABOUT_IVAN);
      expect(getElement('.book-log__about .mark--uncertain', first).textContent).toBe(UNCERTAIN_WORD);
      expect(getElement('.book-log__name', first).textContent).toBe(IVAN.by);
      const chip = getElement('.book-log__email', first);
      expect(chip).toHaveAccessibleName(IVAN_SPOKEN);
      expect(chip).toHaveAttribute('tabindex', '-1');
      expect(first).not.toHaveClass('book-log__row--suggestion');
      expect(second).toHaveClass('book-log__row--suggestion');
      expect(first).toHaveAttribute('aria-selected', 'true');
      expect(first).toHaveClass('book-log__row--selected');
      expect(list()).toHaveAttribute('aria-activedescendant', first!.id);

      expect(getElement('.book-log__line').textContent?.startsWith(
        `${t('historyChanged')} · ${ABOUT_IVAN} · ${IVAN_SPOKEN} · `,
      )).toBe(true);

      expect(getElement('.book-log__detail .entry-detail__version').textContent).toBe(t('historyVersion', { version: 2 }));
      expect(getElement('.book-log__detail .entry-detail__label').textContent).toBe(NAME_LABEL);
      expect(list()).toHaveFocus();
    });

    it('arrows move the selection and bring its row into sight, and Home and End go to the ends', async () => {
      await mount();
      await open();
      await waitFor(() => expect(rows()).toHaveLength(2));
      vi.mocked(Element.prototype.scrollIntoView).mockClear();
      fireEvent.keyDown(list(), { key: 'ArrowDown' });
      expect(rows()[1]).toHaveAttribute('aria-selected', 'true');
      expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts).toEqual([rows()[1]]);
      fireEvent.keyDown(list(), { key: 'Home' });
      expect(rows()[0]).toHaveAttribute('aria-selected', 'true');
      fireEvent.keyDown(list(), { key: 'End' });
      expect(rows()[1]).toHaveAttribute('aria-selected', 'true');
    });

    it('a click on a row selects it and gives the list the focus', async () => {
      await mount();
      await open();
      await waitFor(() => expect(rows()).toHaveLength(2));
      fireEvent.click(rows()[1]!);
      expect(rows()[1]).toHaveAttribute('aria-selected', 'true');
      expect(list()).toHaveFocus();
    });

    it('while the first page is read it says it is loading, over the shape of its rows', async () => {
      const held = deferred<RawAnswer>();
      await mount({ [LOG]: () => held.promise });
      await open();
      const skeleton = getElement('.book-log__skeleton');
      expect(getElement('.skeleton__label', skeleton).textContent).toBe(t('logLoading'));
      expect(skeleton).toHaveAttribute('role', 'status');
      expect(list()).toHaveAttribute('aria-busy', 'true');
      expect(skeleton.closest('[aria-busy="true"]')).toBeNull();
      expect(queryElement('.spinner', end())).toBeNull();
      held.resolve(page([IVAN]));
      await waitFor(() => expect(queryElement('.skeleton')).toBeNull());
      expect(end()).not.toBeVisible();
      expect(list()).toHaveAttribute('aria-busy', 'false');
    });

    it('while a later page is read it says it is loading beside a spinner under the rows', async () => {
      const held = deferred<RawAnswer>();
      await mount({ [LOG]: page([IVAN], 'c1'), [PAGE_2]: () => held.promise });
      await open();
      await waitFor(() => expect(rows()).toHaveLength(1));
      expect(end()).toHaveAttribute('role', 'status');
      expect(message().textContent).toBe(t('logLoading'));
      expect(getElement('.spinner', end())).toHaveAttribute('aria-hidden', 'true');
      expect(queryElement('.skeleton')).toBeNull();
      expect(list()).toHaveAttribute('aria-busy', 'false');
      held.resolve(page([OLENA]));
      await waitFor(() => expect(rows()).toHaveLength(2));
      expect(queryElement('.spinner', end())).toBeNull();
    });

    it('an empty log says so', async () => {
      await mount({ [LOG]: page([]) });
      await open();
      await waitFor(() => expect(message().textContent).toBe(t('logEmpty')));
      expect(list()).not.toBeVisible();
    });

    it('a refused page says why in the error tone, and Retry asks for it again', async () => {
      let asks = 0;

      const { http } = await mount({
        [LOG]: () => {
          asks += 1;

          return asks === 1 ? { status: 422, payload: { error: REFUSAL } } : page([IVAN]);
        },
      });

      await open();
      await waitFor(() => expect(message().textContent).toBe(REFUSAL_SAID));
      expect(end()).toHaveClass('book-log__end--error');
      expect(getElement('.book-log__retry').textContent).toBe(t('retry'));
      fireEvent.click(getElement('.book-log__retry'));
      await waitFor(() => expect(rows()).toHaveLength(1));
      expect(logCalls(http)).toHaveLength(2);
      expect(getElement('.book-log__retry')).not.toBeVisible();
    });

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

  describe('the log loads more as it is scrolled', () => {
    it('asks for the next page at once while the list does not fill its box', async () => {
      const { http } = await mount({ [LOG]: page([IVAN], 'c1'), [PAGE_2]: page([OLENA]) });
      await open();
      await waitFor(() => expect(rows()).toHaveLength(2));
      expect(logCalls(http)).toHaveLength(2);
    });

    it('asks for nothing more while the list is far from its end', async () => {
      sized(1100);
      const { http } = await mount({ [LOG]: page([IVAN], 'c1'), [PAGE_2]: page([OLENA]) });
      await open();
      await waitFor(() => expect(rows()).toHaveLength(1));
      await flush();
      expect(logCalls(http)).toHaveLength(1);
    });

    it('asks for the next page once scrolled near the end', async () => {
      sized(1100);
      const { http } = await mount({ [LOG]: page([IVAN], 'c1'), [PAGE_2]: page([OLENA]) });
      await open();
      await waitFor(() => expect(rows()).toHaveLength(1));
      const box = getElement('.book-log__scroll');
      box.scrollTop = 800;
      fireEvent.scroll(box);
      await waitFor(() => expect(rows()).toHaveLength(2));
      expect(logCalls(http).map((each) => each.path)).toEqual(['/api/books/a/log', '/api/books/a/log?before=c1']);
    });
  });

  describe('a log row shows its record in the transcript', () => {
    it('Show in the book selects the row\'s record and closes the log', async () => {
      await mount();
      await open();
      await waitFor(() => expect(rows()).toHaveLength(2));
      fireEvent.click(rows()[1]!);
      expect(getElement('.book-log__show').textContent).toBe(t('logShow'));
      fireEvent.click(getElement('.book-log__show'));
      await waitFor(() => expect(getElement('.probe__record').textContent).toBe(SHOWN_RECORD));
      expect(queryElement('.dialog.book-log')).toBeNull();
    });

    it('a row about a record not in this copy offers no way to it', async () => {
      await mount({ [LOG]: page([entry('Ivan', { record: 'gone' })]) });
      await open();
      await waitFor(() => expect(rows()).toHaveLength(1));
      expect(getElement('.book-log__about').textContent).toBe(t('logRecordUnknown'));
      expect(getElement('.book-log__show')).not.toBeVisible();
    });
  });
});
