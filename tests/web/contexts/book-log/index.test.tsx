import { screen } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import type { RawAnswer } from '@api/answer';
import type { LogEntry } from '@typings/history';
import type { ScrollBox } from '@models/history/book-log-model';
import { SyncProvider } from '@contexts/sync';
import { BookLogProvider, useBookLog, useBookLogOpen } from '@contexts/book-log';
import deferred from '../../support/deferred';
import { type Call, type Route, ok } from '../../support/fake-http';
import mountReview from '../../support/mount-review';
import { press } from '../../support/review-probe';
import { linked } from '../../support/sync-views';
import flush from '../../support/flush';

const LOG = 'GET /api/books/a/log';
const PAGE_2 = 'GET /api/books/a/log?before=c1';
const REMOVED = 'This book was removed from the repository: its history is no longer there.';
const NEAR_END: ScrollBox = { scrollTop: 800, clientHeight: 200, scrollHeight: 1100 };
const FAR_FROM_END: ScrollBox = { scrollTop: 0, clientHeight: 200, scrollHeight: 1100 };

const row = (by: string, record = 'r1'): LogEntry => ({
  at: '2026-11-02T10:00:00Z', by, action: 'changed', item: 'record', record,
});

const page = (entries: readonly LogEntry[], next: string | null = null) => ok({ entries, next });

const refused = (code: string, error: string): RawAnswer => ({
  status: 422, payload: { code, error },
});

const Probe = () => {
  const {
    sheet, close, loadMore, retry, select, show,
  } = useBookLog();

  const open = useBookLogOpen();

  return (
    <div>
      <p>{`log: ${sheet ? `of ${sheet.bookId}` : '-'}`}</p>
      <p>{`rows: ${sheet?.entries.map((each) => each.by).join(', ') ?? '-'}`}</p>
      <p>{`selected: ${sheet?.selected ?? '-'}`}</p>
      <p>{`loading: ${sheet?.loading ? 'yes' : 'no'}`}</p>
      <p>{`failure: ${sheet?.failure ?? '-'}`}</p>
      <p>{`empty: ${sheet?.empty ? 'yes' : 'no'}`}</p>
      <button type="button" onClick={open}>open log</button>
      <button type="button" onClick={close}>close log</button>
      <button type="button" onClick={() => loadMore(NEAR_END)}>near the end</button>
      <button type="button" onClick={() => loadMore(FAR_FROM_END)}>far from the end</button>
      <button type="button" onClick={retry}>retry</button>
      <button type="button" onClick={() => select(1)}>select row 2</button>
      <button type="button" onClick={show}>show in book</button>
    </div>
  );
};

const mount = (routes: Readonly<Record<string, Route>> = {}) => mountReview(
  <SyncProvider>
    <BookLogProvider>
      <Probe />
    </BookLogProvider>
  </SyncProvider>,
  {
    routes: {
      'GET /api/books/a/sync': ok(linked()),
      'POST /api/books/a/sync/check': ok(linked()),
      'GET /api/repositories': ok({ repositories: [] }),
      [LOG]: page([row('Ivan'), row('Olena', 'r3')], 'c1'),
      ...routes,
    },
  },
);

const asked = (http: { calls: readonly Call[] }, call: string) => http.calls
  .filter((each) => `${each.method} ${each.path}` === call).length;

describe('reading the book\'s log', () => {
  it('reads the first page of the open book\'s log when opened', async () => {
    const { http } = await mount();
    press('open log');
    await screen.findByText('rows: Ivan, Olena');
    expect(asked(http, LOG)).toBe(1);
    expect(screen.getByText('log: of a')).toBeInTheDocument();
  });

  it('selects the first row once it is there', async () => {
    await mount();
    press('open log');
    expect(await screen.findByText('selected: 0')).toBeInTheDocument();
  });

  it('says it is loading while a page is asked for', async () => {
    const held = deferred<RawAnswer>();
    await mount({ [LOG]: () => held.promise });
    press('open log');
    expect(await screen.findByText('loading: yes')).toBeInTheDocument();
    held.resolve(page([row('Ivan')]));
    expect(await screen.findByText('loading: no')).toBeInTheDocument();
  });

  it('an empty log says so once paging has ended', async () => {
    await mount({ [LOG]: page([]) });
    press('open log');
    expect(await screen.findByText('empty: yes')).toBeInTheDocument();
  });

  it('does not hold the transcript', async () => {
    const held = deferred<RawAnswer>();
    await mount({ [LOG]: () => held.promise });
    press('open log');
    await screen.findByText('loading: yes');
    expect(screen.getByText('locked: no')).toBeInTheDocument();
    held.resolve(page([]));
    await screen.findByText('loading: no');
  });
});

describe('the log loads more as it is scrolled', () => {
  it('asks for the page after the last one when scrolled near its end', async () => {
    const { http } = await mount({ [PAGE_2]: page([row('Taras')]) });
    press('open log');
    await screen.findByText('rows: Ivan, Olena');
    press('near the end');
    await screen.findByText('rows: Ivan, Olena, Taras');
    expect(asked(http, PAGE_2)).toBe(1);
  });

  it('asks for nothing while the list is far from its end', async () => {
    const { http } = await mount({ [PAGE_2]: page([row('Taras')]) });
    press('open log');
    await screen.findByText('rows: Ivan, Olena');
    press('far from the end');
    await flush();
    expect(asked(http, PAGE_2)).toBe(0);
  });

  it('asks for one page at a time', async () => {
    const held = deferred<RawAnswer>();
    const { http } = await mount({ [PAGE_2]: () => held.promise });
    press('open log');
    await screen.findByText('rows: Ivan, Olena');
    press('near the end');
    press('near the end');
    await flush();
    expect(asked(http, PAGE_2)).toBe(1);
    held.resolve(page([row('Taras')]));
    await screen.findByText('rows: Ivan, Olena, Taras');
  });

  it('asks no more once the log has ended', async () => {
    const { http } = await mount({ [LOG]: page([row('Ivan')]) });
    press('open log');
    await screen.findByText('rows: Ivan');
    press('near the end');
    await flush();
    expect(http.calls.filter((each) => each.path.startsWith('/api/books/a/log'))).toHaveLength(1);
  });

  it('a refused page says why and asks no more as the list is scrolled', async () => {
    const { http } = await mount({ [PAGE_2]: refused('unavailable', 'the repository is down') });
    press('open log');
    await screen.findByText('rows: Ivan, Olena');
    press('near the end');
    await screen.findByText('failure: The repository is down.');
    press('near the end');
    await flush();
    expect(asked(http, PAGE_2)).toBe(1);
    expect(screen.getByText('rows: Ivan, Olena')).toBeInTheDocument();
  });

  it('retrying asks for the refused page again', async () => {
    let answers = 0;

    const { http } = await mount({
      [PAGE_2]: () => {
        answers += 1;

        return answers === 1 ? refused('unavailable', 'down') : page([row('Taras')]);
      },
    });

    press('open log');
    await screen.findByText('rows: Ivan, Olena');
    press('near the end');
    await screen.findByText('failure: Down.');
    press('retry');
    await screen.findByText('rows: Ivan, Olena, Taras');
    expect(asked(http, PAGE_2)).toBe(2);
    expect(screen.getByText('failure: -')).toBeInTheDocument();
  });

  it('says Reviewer is not responding when a page gets no answer', async () => {
    await mount({ [LOG]: new Error('down') });
    press('open log');
    expect(await screen.findByText('failure: Reviewer is not responding.')).toBeInTheDocument();
  });

  it('says the book was removed when the repository no longer has it', async () => {
    await mount({ [LOG]: refused('book_removed', 'gone') });
    press('open log');
    expect(await screen.findByText(`failure: ${REMOVED}`)).toBeInTheDocument();
  });
});

describe('a page is tied to the log it was asked for', () => {
  it('a page answered after the log was closed is dropped', async () => {
    const held = deferred<RawAnswer>();
    await mount({ [LOG]: () => held.promise });
    press('open log');
    press('close log');
    held.resolve(page([row('Ivan')]));
    await flush();
    expect(screen.getByText('log: -')).toBeInTheDocument();
  });

  it('a page answered after the log was closed does not join the next opening', async () => {
    const first = deferred<RawAnswer>();
    let asks = 0;

    await mount({
      [LOG]: () => {
        asks += 1;

        return asks === 1 ? first.promise : page([row('Olena')]);
      },
    });

    press('open log');
    press('close log');
    press('open log');
    await screen.findByText('rows: Olena');
    first.resolve(page([row('Ivan')]));
    await flush();
    expect(screen.getByText('rows: Olena')).toBeInTheDocument();
  });

  it('a page answered after another book was opened is dropped', async () => {
    const held = deferred<RawAnswer>();
    await mount({ [LOG]: () => held.promise });
    press('open log');
    press('open b');
    await screen.findByText('book: b at 1');
    held.resolve(page([row('Ivan')]));
    await flush();
    expect(screen.getByText('log: -')).toBeInTheDocument();
  });
});

describe('when the log closes', () => {
  it('closes when the book is read again', async () => {
    await mount();
    press('open log');
    await screen.findByText('rows: Ivan, Olena');
    press('reopen');
    expect(await screen.findByText('log: -')).toBeInTheDocument();
  });

  it('stays open when another record is selected', async () => {
    await mount();
    press('open log');
    await screen.findByText('rows: Ivan, Olena');
    press('select r2');
    await screen.findByText('record: r2');
    expect(screen.getByText('log: of a')).toBeInTheDocument();
  });
});

describe('a log row shows its record in the transcript', () => {
  it('selects the row\'s record, reveals it and closes the log', async () => {
    await mount();
    press('open log');
    await screen.findByText('rows: Ivan, Olena');
    press('select row 2');
    await screen.findByText('selected: 1');
    press('show in book');
    expect(await screen.findByText('record: r3')).toBeInTheDocument();
    expect(screen.getByText('revealed: 2#1')).toBeInTheDocument();
    expect(screen.getByText('log: -')).toBeInTheDocument();
  });

  it('shows nothing while the transcript is held', async () => {
    await mount();
    press('open log');
    await screen.findByText('rows: Ivan, Olena');
    press('lock');
    press('show in book');
    await flush();
    expect(screen.getByText('log: of a')).toBeInTheDocument();
    expect(screen.getByText('record: r1')).toBeInTheDocument();
  });

  it('shows nothing for a record not in this copy', async () => {
    await mount({ [LOG]: page([row('Ivan', 'gone')]) });
    press('open log');
    await screen.findByText('rows: Ivan');
    press('show in book');
    await flush();
    expect(screen.getByText('log: of a')).toBeInTheDocument();
  });
});
