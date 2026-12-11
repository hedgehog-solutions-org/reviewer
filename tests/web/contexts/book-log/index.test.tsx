import { describe, expect, it } from 'vitest';
import type { RawAnswer } from '@api/answer';
import type { LogEntry } from '@typings/history';
import type { ScrollBox } from '@models/history/book-log-model';
import { SyncProvider } from '@contexts/sync';
import { BookLogProvider, useBookLog, useBookLogOpen } from '@contexts/book-log';
import deferred from '../../support/deferred';
import { type Call, type Route, ok } from '../../support/fake-http';
import mountReview from '../../support/mount-review';
import { findProbeReading, probeReading } from '../../support/probe-reading';
import { press } from '../../support/review-probe';
import { linked } from '../../support/sync-views';
import flush from '../../support/flush';
import { t } from '../../support/words';

const LOG = 'GET /api/books/a/log';
const PAGE_2 = 'GET /api/books/a/log?before=c1';
const REMOVED = t('logBookRemoved');
const NOT_RESPONDING = `${t('notRespondingShort')}.`;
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

describe('<BookLogProvider>', () => {
  describe('reading the book\'s log', () => {
    it('reads the first page of the open book\'s log when opened, and selects its first row', async () => {
      const { http } = await mount();
      press('open log');
      await findProbeReading('rows', 'Ivan, Olena');
      expect(asked(http, LOG)).toBe(1);
      expect(probeReading('log')).toBe('of a');
      expect(probeReading('selected')).toBe('0');
    });

    it('says it is loading while a page is asked for, and does not hold the transcript', async () => {
      const held = deferred<RawAnswer>();
      await mount({ [LOG]: () => held.promise });
      press('open log');
      await findProbeReading('loading', 'yes');
      expect(probeReading('locked')).toBe('no');
      held.resolve(page([row('Ivan')]));
      await findProbeReading('loading', 'no');
    });

    it('an empty log says so once paging has ended', async () => {
      await mount({ [LOG]: page([]) });
      press('open log');
      await findProbeReading('empty', 'yes');
    });
  });

  describe('the log loads more as it is scrolled', () => {
    it('asks for the page after the last one when scrolled near its end', async () => {
      const { http } = await mount({ [PAGE_2]: page([row('Taras')]) });
      press('open log');
      await findProbeReading('rows', 'Ivan, Olena');
      press('near the end');
      await findProbeReading('rows', 'Ivan, Olena, Taras');
      expect(asked(http, PAGE_2)).toBe(1);
    });

    it('asks for nothing while the list is far from its end', async () => {
      const { http } = await mount({ [PAGE_2]: page([row('Taras')]) });
      press('open log');
      await findProbeReading('rows', 'Ivan, Olena');
      press('far from the end');
      await flush();
      expect(asked(http, PAGE_2)).toBe(0);
    });

    it('asks for one page at a time', async () => {
      const held = deferred<RawAnswer>();
      const { http } = await mount({ [PAGE_2]: () => held.promise });
      press('open log');
      await findProbeReading('rows', 'Ivan, Olena');
      press('near the end');
      press('near the end');
      await flush();
      expect(asked(http, PAGE_2)).toBe(1);
      held.resolve(page([row('Taras')]));
      await findProbeReading('rows', 'Ivan, Olena, Taras');
    });

    it('asks no more once the log has ended', async () => {
      const { http } = await mount({ [LOG]: page([row('Ivan')]) });
      press('open log');
      await findProbeReading('rows', 'Ivan');
      press('near the end');
      await flush();
      expect(http.calls.filter((each) => each.path.startsWith('/api/books/a/log'))).toHaveLength(1);
    });

    it('a refused page says why and asks no more as the list is scrolled', async () => {
      const { http } = await mount({ [PAGE_2]: refused('unavailable', 'the repository is down') });
      press('open log');
      await findProbeReading('rows', 'Ivan, Olena');
      press('near the end');
      await findProbeReading('failure', 'The repository is down.');
      press('near the end');
      await flush();
      expect(asked(http, PAGE_2)).toBe(1);
      expect(probeReading('rows')).toBe('Ivan, Olena');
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
      await findProbeReading('rows', 'Ivan, Olena');
      press('near the end');
      await findProbeReading('failure', 'Down.');
      press('retry');
      await findProbeReading('rows', 'Ivan, Olena, Taras');
      expect(asked(http, PAGE_2)).toBe(2);
      expect(probeReading('failure')).toBe('-');
    });

    it('says Reviewer is not responding when a page gets no answer', async () => {
      await mount({ [LOG]: new Error('down') });
      press('open log');
      await findProbeReading('failure', NOT_RESPONDING);
    });

    it('says the book was removed when the repository no longer has it', async () => {
      await mount({ [LOG]: refused('book_removed', 'gone') });
      press('open log');
      await findProbeReading('failure', REMOVED);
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
      expect(probeReading('log')).toBe('-');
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
      await findProbeReading('rows', 'Olena');
      first.resolve(page([row('Ivan')]));
      await flush();
      expect(probeReading('rows')).toBe('Olena');
    });

    it('a page answered after another book was opened is dropped', async () => {
      const held = deferred<RawAnswer>();
      await mount({ [LOG]: () => held.promise });
      press('open log');
      press('open b');
      await findProbeReading('book', 'b at 1');
      held.resolve(page([row('Ivan')]));
      await flush();
      expect(probeReading('log')).toBe('-');
    });
  });

  describe('when the log closes', () => {
    it('closes when the book is read again', async () => {
      await mount();
      press('open log');
      await findProbeReading('rows', 'Ivan, Olena');
      press('reopen');
      await findProbeReading('log', '-');
    });

    it('stays open when another record is selected', async () => {
      await mount();
      press('open log');
      await findProbeReading('rows', 'Ivan, Olena');
      press('select r2');
      await findProbeReading('record', 'r2');
      expect(probeReading('log')).toBe('of a');
    });
  });

  describe('a log row shows its record in the transcript', () => {
    it('selects the row\'s record, reveals it and closes the log', async () => {
      await mount();
      press('open log');
      await findProbeReading('rows', 'Ivan, Olena');
      press('select row 2');
      await findProbeReading('selected', '1');
      press('show in book');
      await findProbeReading('record', 'r3');
      expect(probeReading('revealed')).toBe('2#1');
      expect(probeReading('log')).toBe('-');
    });

    it('shows nothing while the transcript is held', async () => {
      await mount();
      press('open log');
      await findProbeReading('rows', 'Ivan, Olena');
      press('lock');
      press('show in book');
      await flush();
      expect(probeReading('log')).toBe('of a');
      expect(probeReading('record')).toBe('r1');
    });

    it('shows nothing for a record not in this copy', async () => {
      await mount({ [LOG]: page([row('Ivan', 'gone')]) });
      press('open log');
      await findProbeReading('rows', 'Ivan');
      press('show in book');
      await flush();
      expect(probeReading('log')).toBe('of a');
    });
  });
});
