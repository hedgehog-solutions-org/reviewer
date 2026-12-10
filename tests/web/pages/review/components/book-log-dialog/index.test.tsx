import {
  act, fireEvent, screen, waitFor,
} from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import dialogStack from '@hooks/dialog-stack';
import { BookLogProvider, useBookLogOpen } from '@contexts/book-log';
import { SyncProvider } from '@contexts/sync';
import type { LogEntry } from '@typings/history';
import BookLogDialog from '@pages/review/components/book-log-dialog';
import deferred from '../../../../support/deferred';
import { type Call, type Route, ok } from '../../../../support/fake-http';
import mountReview from '../../../../support/mount-review';
import { press } from '../../../../support/review-probe';
import { linked } from '../../../../support/sync-views';
import flush from '../../../../support/flush';

const LOG = 'GET /api/books/a/log';
const PAGE_2 = 'GET /api/books/a/log?before=c1';

const entry = (by: string, more: Partial<LogEntry> = {}): LogEntry => ({
  at: '2026-11-02T10:00:00Z', by, action: 'changed', item: 'record', record: 'r1', ...more,
});

const IVAN = entry('Ivan', {
  email: 'ivan@example.org', version: 2, diff: [{ path: 'fields.name', before: 'Ivan', after: 'Ivan P.' }],
});

const OLENA = entry('Olena', { record: 'r3', action: 'suggested' });
const page = (entries: readonly LogEntry[], next: string | null = null) => ok({ entries, next });

const Opener = () => {
  const open = useBookLogOpen();

  return <button type="button" onClick={open}>open log</button>;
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
  press('open log');
  await screen.findByRole('dialog');
};

const rows = () => screen.queryAllByRole('option');
const list = () => screen.getByRole('listbox', { hidden: true });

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

describe('the book\'s log', () => {
  it('is titled by the book', async () => {
    await mount();
    await open();
    expect(document.querySelector('.book-log__title')).toHaveTextContent('History of changes · Births 1946');
  });

  it('says how many of the book\'s records are accepted', async () => {
    await mount();
    await screen.findByText('book: a at 0');
    await open();
    await waitFor(() => expect(document.querySelector('.book-log__count')).toHaveTextContent('4 of 10 accepted'));
  });

  it('lists each row: when, what happened, what it is about and who', async () => {
    await mount();
    await open();
    await waitFor(() => expect(rows()).toHaveLength(2));
    const [first] = rows();
    expect(first!.querySelector('time.book-log__when')).toHaveAttribute('datetime', IVAN.at);
    expect(first!.querySelector('.book-log__what')).toHaveTextContent('changed');
    expect(first!.querySelector('.book-log__about')).toHaveTextContent('1 · Ivan Petrenko');
    expect(first!.querySelector('.book-log__about .mark--uncertain')).toHaveTextContent('Ivan');
    expect(first!.querySelector('.book-log__name')).toHaveTextContent('Ivan');
  });

  it('the author\'s address is beside the name, spoken with it, and not a stop of Tab', async () => {
    await mount();
    await open();
    const chip = await screen.findByRole('button', { name: 'Ivan (ivan@example.org)' });
    expect(chip).toHaveClass('book-log__email');
    expect(chip).toHaveAttribute('tabindex', '-1');
  });

  it('a suggestion\'s row is marked as one', async () => {
    await mount();
    await open();
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(rows()[1]).toHaveClass('book-log__row--suggestion');
  });

  it('selects the first row and shows its details below the list', async () => {
    await mount();
    await open();
    await waitFor(() => expect(rows()[0]).toHaveAttribute('aria-selected', 'true'));
    expect(rows()[0]).toHaveClass('book-log__row--selected');
    expect(list()).toHaveAttribute('aria-activedescendant', rows()[0]!.id);

    expect(document.querySelector('.book-log__line'))
      .toHaveTextContent(/^changed · 1 · Ivan Petrenko · Ivan \(ivan@example\.org\) · /);

    expect(document.querySelector('.book-log__detail .entry-detail__version')).toHaveTextContent('version 2');
    expect(document.querySelector('.book-log__detail .entry-detail__label')).toHaveTextContent('Name');
  });

  it('arrows move the selection, and Home and End go to the ends', async () => {
    await mount();
    await open();
    await waitFor(() => expect(rows()).toHaveLength(2));
    fireEvent.keyDown(list(), { key: 'ArrowDown' });
    expect(rows()[1]).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(list(), { key: 'Home' });
    expect(rows()[0]).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(list(), { key: 'End' });
    expect(rows()[1]).toHaveAttribute('aria-selected', 'true');
  });

  it('the row the selection moves to is brought into sight', async () => {
    await mount();
    await open();
    await waitFor(() => expect(rows()).toHaveLength(2));
    vi.mocked(Element.prototype.scrollIntoView).mockClear();
    fireEvent.keyDown(list(), { key: 'ArrowDown' });
    expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts).toEqual([rows()[1]]);
  });

  it('a click on a row selects it and gives the list the focus', async () => {
    await mount();
    await open();
    await waitFor(() => expect(rows()).toHaveLength(2));
    fireEvent.click(rows()[1]!);
    expect(rows()[1]).toHaveAttribute('aria-selected', 'true');
    expect(list()).toHaveFocus();
  });

  it('the list has the focus once open', async () => {
    await mount();
    screen.getByRole('button', { name: 'open log' }).focus();
    await open();
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(list()).toHaveFocus();
  });

  it('says it is loading, over the shape of its rows, while the first page is read', async () => {
    const held = deferred<RawAnswer>();
    await mount({ [LOG]: () => held.promise });
    await open();
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(screen.getByRole('status')).toHaveClass('skeleton', 'book-log__skeleton');
    expect(document.querySelector('.book-log__list')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('status').closest('[aria-busy="true"]')).toBeNull();
    expect(document.querySelector('.book-log__end .spinner')).toBeNull();
    held.resolve(page([IVAN]));
    await waitFor(() => expect(screen.getByRole('status', { hidden: true })).not.toBeVisible());
    expect(document.querySelector('.skeleton')).toBeNull();
    expect(document.querySelector('.book-log__list')).toHaveAttribute('aria-busy', 'false');
  });

  it('says it is loading beside a spinner under the rows while a later page is read', async () => {
    const held = deferred<RawAnswer>();
    await mount({ [LOG]: page([IVAN], 'c1'), [PAGE_2]: () => held.promise });
    await open();
    await waitFor(() => expect(rows()).toHaveLength(1));
    const end = screen.getByRole('status');
    expect(end).toHaveClass('book-log__end');
    expect(end).toHaveTextContent('Loading…');
    expect(end.querySelector('.spinner')).toHaveAttribute('aria-hidden', 'true');
    expect(document.querySelector('.skeleton')).toBeNull();
    expect(list()).toHaveAttribute('aria-busy', 'false');
    held.resolve(page([OLENA]));
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(document.querySelector('.book-log__end .spinner')).toBeNull();
  });

  it('an empty log says so', async () => {
    await mount({ [LOG]: page([]) });
    await open();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Nothing has been done in this book yet.'));
    expect(list()).not.toBeVisible();
  });

  it('a refused page says why in the error tone, and Retry asks for it again', async () => {
    let asks = 0;

    const { http } = await mount({
      [LOG]: () => {
        asks += 1;

        return asks === 1 ? { status: 422, payload: { error: 'the repository is down' } } : page([IVAN]);
      },
    });

    await open();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('The repository is down.'));
    expect(screen.getByRole('status')).toHaveClass('book-log__end--error');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(logCalls(http)).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('Escape closes it', async () => {
    await mount();
    await open();
    fireEvent.keyDown(list(), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('the close button closes it and the focus goes back to where it was', async () => {
    await mount();
    const opener = screen.getByRole('button', { name: 'open log' });
    opener.focus();
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(opener).toHaveFocus();
  });

  it('leaving the page closes it and leaves nothing on the page', async () => {
    await mount();
    await open();
    act(() => dialogStack.cancelAll());
    expect(document.querySelector('.book-log')).toBeNull();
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
    const box = document.querySelector<HTMLElement>('.book-log__scroll')!;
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
    fireEvent.click(screen.getByRole('button', { name: 'Show in the book' }));
    expect(await screen.findByText('record: r3')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a row about a record not in this copy offers no way to it', async () => {
    await mount({ [LOG]: page([entry('Ivan', { record: 'gone' })]) });
    await open();
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(document.querySelector('.book-log__about')).toHaveTextContent('A record not in this copy');
    expect(screen.queryByRole('button', { name: 'Show in the book' })).toBeNull();
  });
});
