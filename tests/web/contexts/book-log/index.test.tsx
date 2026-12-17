import { describe, expect, it } from 'vitest';
import type { RawAnswer } from '@api/answer';
import type { LogEntry } from '@typings/history';
import type { ScrollBox } from '@models/history/book-log-model';
import { SyncProvider } from '@contexts/sync';
import { BookLogProvider, useBookLog, useBookLogOpen } from '@contexts/book-log';
import {
  COMMITS, commit, commitPath, commitsPage,
} from '../../support/commit-routes';
import deferred from '../../support/deferred';
import { type Call, type Route, ok } from '../../support/fake-http';
import mountReview from '../../support/mount-review';
import { findProbeReading, probeReading } from '../../support/probe-reading';
import { press } from '../../support/review-probe';
import { linked } from '../../support/sync-views';
import flush from '../../support/flush';
import { t } from '../../support/words';

const COMMITS_PAGE_2 = `${COMMITS}?before=k1`;
const COMMITS_PAGE = [commit('c1'), commit('c2')];
const REMOVED = t('logBookRemoved');
const NOT_RESPONDING = `${t('notRespondingShort')}.`;
const NEAR_END: ScrollBox = { scrollTop: 800, clientHeight: 200, scrollHeight: 1100 };
const FAR_FROM_END: ScrollBox = { scrollTop: 0, clientHeight: 200, scrollHeight: 1100 };

const row = (by: string, record = 'r1'): LogEntry => ({
  at: '2026-11-02T10:00:00Z', by, email: `${by.toLowerCase()}@example.org`, action: 'changed', item: 'record', record,
});

const commitEntries = (id: string, entries: readonly LogEntry[], next: string | null = null) => ok({
  commit: commit(id), entries, next,
});

const refused = (code: string, error: string): RawAnswer => ({
  status: 422, payload: { code, error },
});

const Probe = () => {
  const {
    sheet, close, loadMore, retry, select, show, openCommit, closeCommit,
  } = useBookLog();

  const open = useBookLogOpen();
  const entries = sheet?.opened?.entries;

  return (
    <div>
      <p>{`log: ${sheet ? `of ${sheet.bookId}` : '-'}`}</p>
      <p>{`rows: ${entries?.items.map((each) => each.by).join(', ') ?? '-'}`}</p>
      <p>{`selected: ${entries?.selected ?? '-'}`}</p>
      <p>{`loading: ${entries?.loading ? 'yes' : 'no'}`}</p>
      <p>{`failure: ${entries?.failure ?? '-'}`}</p>
      <p>{`commits: ${sheet?.commits.items.map((each) => each.id).join(', ') ?? '-'}`}</p>
      <p>{`commit selected: ${sheet?.commits.selected ?? '-'}`}</p>
      <p>{`commits loading: ${sheet?.commits.loading ? 'yes' : 'no'}`}</p>
      <p>{`commits failure: ${sheet?.commits.failure ?? '-'}`}</p>
      <p>{`commits empty: ${sheet?.commits.empty ? 'yes' : 'no'}`}</p>
      <p>{`opened: ${sheet?.opened?.commit.id ?? '-'}`}</p>
      <button type="button" onClick={open}>open log</button>
      <button type="button" onClick={close}>close log</button>
      <button type="button" onClick={() => loadMore(NEAR_END)}>near the end</button>
      <button type="button" onClick={() => loadMore(FAR_FROM_END)}>far from the end</button>
      <button type="button" onClick={retry}>retry</button>
      <button type="button" onClick={() => select(1)}>select row 2</button>
      <button type="button" onClick={show}>show in book</button>
      <button type="button" onClick={openCommit}>open commit</button>
      <button type="button" onClick={closeCommit}>back to commits</button>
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
      [COMMITS]: commitsPage(COMMITS_PAGE, 'k1'),
      ...routes,
    },
  },
);

const asked = (http: { calls: readonly Call[] }, call: string) => http.calls
  .filter((each) => `${each.method} ${each.path}` === call).length;

describe('<BookLogProvider>', () => {
  describe('a page is tied to the log it was asked for', () => {
    it('a page answered after the log was closed is dropped', async () => {
      const held = deferred<RawAnswer>();
      await mount({ [COMMITS]: () => held.promise });
      press('open log');
      press('close log');
      held.resolve(commitsPage(COMMITS_PAGE));
      await flush();
      expect(probeReading('log')).toBe('-');
    });

    it('a page answered after the log was closed does not join the next opening', async () => {
      const first = deferred<RawAnswer>();
      let asks = 0;

      await mount({
        [COMMITS]: () => {
          asks += 1;

          return asks === 1 ? first.promise : commitsPage([commit('new')]);
        },
      });

      press('open log');
      await flush();
      press('close log');
      press('open log');
      await findProbeReading('commits', 'new');
      first.resolve(commitsPage([commit('old')]));
      await flush();
      expect(probeReading('commits')).toBe('new');
    });

    it('a page answered after another book was opened is dropped', async () => {
      const held = deferred<RawAnswer>();
      await mount({ [COMMITS]: () => held.promise });
      press('open log');
      press('open b');
      await findProbeReading('book', 'b at 1');
      held.resolve(commitsPage(COMMITS_PAGE));
      await flush();
      expect(probeReading('log')).toBe('-');
    });
  });

  describe('when the log closes', () => {
    it('closes when the book is read again', async () => {
      await mount();
      press('open log');
      await findProbeReading('commits', 'c1, c2');
      press('reopen');
      await findProbeReading('log', '-');
    });

    it('stays open when another record is selected', async () => {
      await mount();
      press('open log');
      await findProbeReading('commits', 'c1, c2');
      press('select r2');
      await findProbeReading('record', 'r2');
      expect(probeReading('log')).toBe('of a');
    });
  });

  describe('the book\'s commits', () => {
    it('reads the first page of the commits when opened, selects the first, and asks no log', async () => {
      const { http } = await mount();
      press('open log');
      await findProbeReading('commits', 'c1, c2');
      expect(probeReading('commit selected')).toBe('0');
      expect(probeReading('rows')).toBe('-');
      expect(probeReading('opened')).toBe('-');
      expect(probeReading('log')).toBe('of a');
      expect(asked(http, COMMITS)).toBe(1);
      expect(asked(http, 'GET /api/books/a/log')).toBe(0);
    });

    it('says it is loading while the first page is asked for, with no commits yet', async () => {
      const held = deferred<RawAnswer>();
      await mount({ [COMMITS]: () => held.promise });
      press('open log');
      await findProbeReading('commits loading', 'yes');
      expect(probeReading('commits')).toBe('');
      expect(probeReading('locked')).toBe('no');
      held.resolve(commitsPage(COMMITS_PAGE));
      await findProbeReading('commits', 'c1, c2');
      expect(probeReading('commits loading')).toBe('no');
    });

    it('says there is nothing once an empty page has ended the list', async () => {
      await mount({ [COMMITS]: commitsPage([]) });
      press('open log');
      await findProbeReading('commits empty', 'yes');
    });

    it('says why where the first page is refused, asks no log, and Retry asks the commits again', async () => {
      let answers = 0;

      const { http } = await mount({
        [COMMITS]: () => {
          answers += 1;

          return answers === 1 ? refused('unavailable', 'down') : commitsPage(COMMITS_PAGE);
        },
      });

      press('open log');
      await findProbeReading('commits failure', 'Down.');
      expect(asked(http, 'GET /api/books/a/log')).toBe(0);
      press('retry');
      await findProbeReading('commits', 'c1, c2');
      expect(asked(http, COMMITS)).toBe(2);
      expect(probeReading('commits failure')).toBe('-');
    });

    it('says Reviewer is not responding when the first page gets no answer', async () => {
      const { http } = await mount({ [COMMITS]: new Error('down') });
      press('open log');
      await findProbeReading('commits failure', NOT_RESPONDING);
      expect(asked(http, 'GET /api/books/a/log')).toBe(0);
    });

    it('says the book was removed when the repository no longer has it', async () => {
      await mount({ [COMMITS]: refused('book_removed', 'gone') });
      press('open log');
      await findProbeReading('commits failure', REMOVED);
    });

    it('asks for the page after the last one when scrolled near its end, one at a time', async () => {
      const held = deferred<RawAnswer>();
      const { http } = await mount({ [COMMITS_PAGE_2]: () => held.promise });
      press('open log');
      await findProbeReading('commits', 'c1, c2');
      press('far from the end');
      await flush();
      expect(asked(http, COMMITS_PAGE_2)).toBe(0);
      press('near the end');
      press('near the end');
      await findProbeReading('commits loading', 'yes');
      expect(asked(http, COMMITS_PAGE_2)).toBe(1);
      held.resolve(commitsPage([commit('c3')]));
      await findProbeReading('commits', 'c1, c2, c3');
      press('near the end');
      await flush();
      expect(asked(http, COMMITS_PAGE_2)).toBe(1);
    });

    it('a refused later page says why on the commits, keeps them, and Retry asks for it again', async () => {
      let answers = 0;

      const { http } = await mount({
        [COMMITS_PAGE_2]: () => {
          answers += 1;

          return answers === 1 ? refused('unavailable', 'down') : commitsPage([commit('c3')]);
        },
      });

      press('open log');
      await findProbeReading('commits', 'c1, c2');
      press('near the end');
      await findProbeReading('commits failure', 'Down.');
      expect(probeReading('commits')).toBe('c1, c2');
      press('retry');
      await findProbeReading('commits', 'c1, c2, c3');
      expect(asked(http, COMMITS_PAGE_2)).toBe(2);
    });

    it('opening a commit asks its entries', async () => {
      const { http } = await mount({ [commitPath('c1')]: commitEntries('c1', [row('Ivan'), row('Olena', 'r3')]) });
      press('open log');
      await findProbeReading('commits', 'c1, c2');
      press('open commit');
      await findProbeReading('rows', 'Ivan, Olena');
      expect(probeReading('opened')).toBe('c1');
      expect(probeReading('selected')).toBe('0');
      expect(asked(http, commitPath('c1'))).toBe(1);
    });

    it('opens the commit that is selected', async () => {
      const { http } = await mount({ [commitPath('c2')]: commitEntries('c2', [row('Taras')]) });
      press('open log');
      await findProbeReading('commits', 'c1, c2');
      press('select row 2');
      await findProbeReading('commit selected', '1');
      press('open commit');
      await findProbeReading('rows', 'Taras');
      expect(probeReading('opened')).toBe('c2');
      expect(asked(http, commitPath('c1'))).toBe(0);
    });

    it('says it is loading while the entries are asked for, and the commits stay', async () => {
      const held = deferred<RawAnswer>();
      await mount({ [commitPath('c1')]: () => held.promise });
      press('open log');
      await findProbeReading('commits', 'c1, c2');
      press('open commit');
      await findProbeReading('loading', 'yes');
      expect(probeReading('rows')).toBe('');
      expect(probeReading('commits')).toBe('c1, c2');
      held.resolve(commitEntries('c1', [row('Ivan')]));
      await findProbeReading('rows', 'Ivan');
      expect(probeReading('loading')).toBe('no');
    });

    it('reads the entries of a commit a page at a time from the cursor of the page before', async () => {
      const { http } = await mount({
        [commitPath('c1')]: commitEntries('c1', [row('Ivan')], 'e2'),
        [commitPath('c1', 'e2')]: commitEntries('c1', [row('Olena')]),
      });

      press('open log');
      await findProbeReading('commits', 'c1, c2');
      press('open commit');
      await findProbeReading('rows', 'Ivan');
      press('near the end');
      await findProbeReading('rows', 'Ivan, Olena');
      press('near the end');
      await flush();
      expect(asked(http, commitPath('c1', 'e2'))).toBe(1);
    });

    it('says why where the entries are refused, and Retry asks for them again', async () => {
      let answers = 0;

      await mount({
        [commitPath('c1')]: () => {
          answers += 1;

          return answers === 1 ? refused('unavailable', 'down') : commitEntries('c1', [row('Ivan')]);
        },
      });

      press('open log');
      await findProbeReading('commits', 'c1, c2');
      press('open commit');
      await findProbeReading('failure', 'Down.');
      press('retry');
      await findProbeReading('rows', 'Ivan');
      expect(probeReading('failure')).toBe('-');
    });

    it('going back shows the commits as they were, with the same one selected, and asks nothing', async () => {
      const { http } = await mount({ [commitPath('c2')]: commitEntries('c2', [row('Taras')]) });
      press('open log');
      await findProbeReading('commits', 'c1, c2');
      press('select row 2');
      await findProbeReading('commit selected', '1');
      press('open commit');
      await findProbeReading('rows', 'Taras');
      const before = http.calls.length;
      press('back to commits');
      await findProbeReading('opened', '-');
      expect(probeReading('commits')).toBe('c1, c2');
      expect(probeReading('commit selected')).toBe('1');
      expect(probeReading('rows')).toBe('-');
      expect(http.calls).toHaveLength(before);
    });

    it('opening a commit again reads its entries again, from the first page', async () => {
      const { http } = await mount({ [commitPath('c1')]: commitEntries('c1', [row('Ivan')]) });
      press('open log');
      await findProbeReading('commits', 'c1, c2');
      press('open commit');
      await findProbeReading('rows', 'Ivan');
      press('back to commits');
      await findProbeReading('opened', '-');
      press('open commit');
      await findProbeReading('rows', 'Ivan');
      expect(asked(http, commitPath('c1'))).toBe(2);
    });

    it('an answer of a commit gone back from does not join the next one opened', async () => {
      const first = deferred<RawAnswer>();

      await mount({
        [commitPath('c1')]: () => first.promise,
        [commitPath('c2')]: commitEntries('c2', [row('Taras')]),
      });

      press('open log');
      await findProbeReading('commits', 'c1, c2');
      press('open commit');
      await findProbeReading('opened', 'c1');
      press('back to commits');
      press('select row 2');
      press('open commit');
      await findProbeReading('rows', 'Taras');
      first.resolve(commitEntries('c1', [row('Ivan')]));
      await flush();
      expect(probeReading('rows')).toBe('Taras');
      expect(probeReading('opened')).toBe('c2');
    });

    it('an answer of a commit after another book was opened is dropped', async () => {
      const held = deferred<RawAnswer>();
      await mount({ [commitPath('c1')]: () => held.promise });
      press('open log');
      await findProbeReading('commits', 'c1, c2');
      press('open commit');
      press('open b');
      await findProbeReading('book', 'b at 1');
      held.resolve(commitEntries('c1', [row('Ivan')]));
      await flush();
      expect(probeReading('log')).toBe('-');
    });

    it('opening a commit with none selected asks nothing', async () => {
      const { http } = await mount({ [COMMITS]: commitsPage([]) });
      press('open log');
      await findProbeReading('commits empty', 'yes');
      press('open commit');
      await flush();
      expect(probeReading('opened')).toBe('-');
      expect(http.calls.filter((each) => each.path.includes('/commits/'))).toHaveLength(0);
    });

    it('a commit entry shows its record in the transcript', async () => {
      await mount({ [commitPath('c1')]: commitEntries('c1', [row('Ivan'), row('Olena', 'r3')]) });
      press('open log');
      await findProbeReading('commits', 'c1, c2');
      press('open commit');
      await findProbeReading('rows', 'Ivan, Olena');
      press('select row 2');
      await findProbeReading('selected', '1');
      press('show in book');
      await findProbeReading('record', 'r3');
      expect(probeReading('revealed')).toBe('2#1');
      expect(probeReading('log')).toBe('-');
    });

    it('does not show a commit entry while the transcript is locked', async () => {
      await mount({ [commitPath('c1')]: commitEntries('c1', [row('Olena', 'r3')]) });
      press('open log');
      await findProbeReading('commits', 'c1, c2');
      press('open commit');
      await findProbeReading('rows', 'Olena');
      press('lock');
      press('show in book');
      await flush();
      expect(probeReading('opened')).toBe('c1');
      expect(probeReading('record')).toBe('r1');
    });

    it('shows nothing while the commits are listed', async () => {
      await mount();
      press('open log');
      await findProbeReading('commits', 'c1, c2');
      press('show in book');
      await flush();
      expect(probeReading('log')).toBe('of a');
    });

    it('closes when the book is read again, with a commit open or not', async () => {
      await mount({ [commitPath('c1')]: commitEntries('c1', [row('Ivan')]) });
      press('open log');
      await findProbeReading('commits', 'c1, c2');
      press('open commit');
      await findProbeReading('rows', 'Ivan');
      press('reopen');
      await findProbeReading('log', '-');
    });
  });
});
