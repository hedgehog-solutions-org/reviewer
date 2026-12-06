import { screen, waitFor } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import type { RawAnswer } from '@api/answer';
import { HistoryItem } from '@domain/history';
import { Review } from '@domain/sync';
import type { SyncView } from '@typings/sync';
import { SyncProvider, useSync } from '@contexts/sync';
import {
  HistoryProvider, HistoryStatus, useHistory, useHistoryOpen,
} from '@contexts/history';
import deferred from '../../support/deferred';
import { type Call, type Route, ok } from '../../support/fake-http';
import mountReview from '../../support/mount-review';
import { press } from '../../support/review-probe';
import { linked } from '../../support/sync-views';
import flush from '../../support/flush';

const SYNC = 'GET /api/books/a/sync';
const CHECK = 'POST /api/books/a/sync/check';
const REMOVED = 'This book was removed from the repository: its history is no longer there.';
const R1 = 'GET /api/books/a/records/r1/history';
const R2 = 'GET /api/books/a/records/r2/history';

const entry = (at: string, by = 'Ivan') => ({ at, by, action: 'changed' });
const ENTRIES = { entries: [entry('2026-11-01T10:00:00Z'), entry('2026-11-02T10:00:00Z', 'Olena')] };

const refused = (code: string, error: string): RawAnswer => ({
  status: 422, payload: { code, error },
});

const VIEW = linked();

const Probe = () => {
  const { sheet, close } = useHistory();
  const open = useHistoryOpen();
  const { recheck, view } = useSync();

  return (
    <div>
      <p>{`sync view: ${view ? 'here' : '-'}`}</p>
      <p>{`history: ${sheet ? `${sheet.target.item} ${sheet.target.id ?? ''} in ${sheet.bookId}` : '-'}`}</p>
      <p>{`status: ${sheet?.status ?? '-'}`}</p>
      <p>{`entries: ${sheet?.entries.map((each) => each.by).join(', ') ?? '-'}`}</p>
      <p>{`failure: ${sheet?.failure ?? '-'}`}</p>
      <p>{`hint: ${sheet?.diffsHidden ? 'sign in' : '-'}`}</p>
      <button type="button" onClick={() => open({ item: HistoryItem.Record, id: 'r1' })}>history r1</button>
      <button type="button" onClick={() => open({ item: HistoryItem.Record, id: 'r2' })}>history r2</button>
      <button type="button" onClick={() => open({ item: HistoryItem.Status, id: 'p1' })}>history p1</button>
      <button type="button" onClick={() => open({ item: HistoryItem.Description, id: null })}>history description</button>
      <button type="button" onClick={close}>close history</button>
      <button type="button" onClick={recheck}>recheck</button>
    </div>
  );
};

const mount = (routes: Readonly<Record<string, Route>> = {}, view: SyncView = VIEW) => mountReview(
  <SyncProvider>
    <HistoryProvider>
      <Probe />
    </HistoryProvider>
  </SyncProvider>,
  {
    routes: {
      [SYNC]: ok(view),
      [CHECK]: ok(view),
      'GET /api/repositories': ok({ repositories: [] }),
      [R1]: ok(ENTRIES),
      ...routes,
    },
  },
);

const asked = (http: { calls: readonly Call[] }, call: string) => http.calls
  .filter((each) => `${each.method} ${each.path}` === call).length;

const viewHere = () => screen.findByText('sync view: here');

describe('reading an item\'s history', () => {
  it('reads the history of the record it is opened for', async () => {
    const { http } = await mount();
    press('history r1');
    await screen.findByText('entries: Ivan, Olena');
    expect(asked(http, R1)).toBe(1);
    expect(screen.getByText('history: record r1 in a')).toBeInTheDocument();
    expect(screen.getByText(`status: ${HistoryStatus.Shown}`)).toBeInTheDocument();
  });

  it('reads the history of a part\'s status', async () => {
    const { http } = await mount({ 'GET /api/books/a/parts/p1/history': ok(ENTRIES) });
    press('history p1');
    await screen.findByText('entries: Ivan, Olena');
    expect(asked(http, 'GET /api/books/a/parts/p1/history')).toBe(1);
  });

  it('reads the history of the book\'s description', async () => {
    const { http } = await mount({ 'GET /api/books/a/description/history': ok(ENTRIES) });
    press('history description');
    await screen.findByText('entries: Ivan, Olena');
    expect(asked(http, 'GET /api/books/a/description/history')).toBe(1);
  });

  it('says it is loading until the history is read', async () => {
    const held = deferred<RawAnswer>();
    await mount({ [R1]: () => held.promise });
    press('history r1');
    expect(await screen.findByText(`status: ${HistoryStatus.Loading}`)).toBeInTheDocument();
    held.resolve(ok(ENTRIES));
    await screen.findByText(`status: ${HistoryStatus.Shown}`);
  });

  it('says the book was removed when the repository no longer has it', async () => {
    await mount({ [R1]: refused('book_removed', 'gone') });
    press('history r1');
    await screen.findByText(`failure: ${REMOVED}`);
    expect(screen.getByText(`status: ${HistoryStatus.Failed}`)).toBeInTheDocument();
  });

  it('says why the history was refused, as a sentence', async () => {
    await mount({ [R1]: refused('unavailable', 'the repository is down') });
    press('history r1');
    expect(await screen.findByText('failure: The repository is down.')).toBeInTheDocument();
  });

  it('says Reviewer is not responding when no answer comes', async () => {
    await mount({ [R1]: new Error('down') });
    press('history r1');
    expect(await screen.findByText('failure: Reviewer is not responding.')).toBeInTheDocument();
  });

  it('says an own rejected record\'s changes need signing in, while signed out', async () => {
    const view = linked({
      signedIn: false,
      review: {
        records: { r1: { state: Review.Rejected, own: true, author: null } },
        parts: {},
        description: null,
      },
    });

    await mount({}, view);
    await viewHere();
    press('history r1');
    expect(await screen.findByText('hint: sign in')).toBeInTheDocument();
  });

  it('says nothing of signing in for another\'s record', async () => {
    await mount({}, linked({ signedIn: false }));
    await viewHere();
    press('history r1');
    await screen.findByText('entries: Ivan, Olena');
    expect(screen.getByText('hint: -')).toBeInTheDocument();
  });

  it('does not hold the transcript', async () => {
    const held = deferred<RawAnswer>();
    await mount({ [R1]: () => held.promise });
    press('history r1');
    await screen.findByText(`status: ${HistoryStatus.Loading}`);
    expect(screen.getByText('locked: no')).toBeInTheDocument();
    held.resolve(ok(ENTRIES));
    await screen.findByText(`status: ${HistoryStatus.Shown}`);
  });
});

describe('an answer is tied to the history it was asked for', () => {
  it('an answer for a history closed meanwhile is dropped', async () => {
    const held = deferred<RawAnswer>();
    await mount({ [R1]: () => held.promise });
    press('history r1');
    press('close history');
    held.resolve(ok(ENTRIES));
    await flush();
    expect(screen.getByText('history: -')).toBeInTheDocument();
  });

  it('an answer for an item whose history gave way to another\'s is dropped', async () => {
    const first = deferred<RawAnswer>();
    await mount({ [R1]: () => first.promise, [R2]: ok({ entries: [entry('2026-11-03T10:00:00Z', 'Taras')] }) });
    press('history r1');
    press('history r2');
    await screen.findByText('entries: Taras');
    first.resolve(ok(ENTRIES));
    await flush();
    expect(screen.getByText('entries: Taras')).toBeInTheDocument();
    expect(screen.getByText('history: record r2 in a')).toBeInTheDocument();
  });

  it('an answer asked in a book left meanwhile is dropped', async () => {
    const held = deferred<RawAnswer>();
    await mount({ [R1]: () => held.promise });
    press('history r1');
    press('open b');
    await screen.findByText('book: b at 1');
    held.resolve(ok(ENTRIES));
    await flush();
    expect(screen.getByText('history: -')).toBeInTheDocument();
  });
});

describe('when the history closes', () => {
  it('closes when another record is selected', async () => {
    await mount();
    press('history r1');
    await screen.findByText('entries: Ivan, Olena');
    press('select r2');
    expect(await screen.findByText('history: -')).toBeInTheDocument();
  });

  it('stays open while the same record stays selected', async () => {
    await mount();
    press('history r1');
    await screen.findByText('entries: Ivan, Olena');
    press('select r1');
    await flush();
    expect(screen.getByText('history: record r1 in a')).toBeInTheDocument();
  });

  it('closes when the book is read again', async () => {
    await mount();
    press('history r1');
    await screen.findByText('entries: Ivan, Olena');
    press('reopen');
    expect(await screen.findByText('history: -')).toBeInTheDocument();
  });

  it('closes when another book is opened', async () => {
    await mount();
    press('history r1');
    await screen.findByText('entries: Ivan, Olena');
    press('open b');
    expect(await screen.findByText('history: -')).toBeInTheDocument();
  });
});

describe('a history whose item changes in the repository', () => {
  const lastOf = (at: string, id = 'r1'): SyncView['last'] => ({
    records: { [id]: { at, by: 'Ivan', action: 'changed' } }, parts: {}, description: null,
  });

  it('is asked again in place when its item\'s last line changes', async () => {
    let view = linked({ last: lastOf('2026-11-02T10:00:00Z') });
    const again = deferred<RawAnswer>();
    let reads = 0;

    const { http } = await mount({
      [SYNC]: () => ok(view),
      [CHECK]: () => ok(view),
      [R1]: () => {
        reads += 1;

        return reads === 1 ? ok(ENTRIES) : again.promise;
      },
    }, view);

    await viewHere();
    press('history r1');
    await screen.findByText('entries: Ivan, Olena');
    view = linked({ last: lastOf('2026-11-05T10:00:00Z') });
    press('recheck');
    await waitFor(() => expect(asked(http, R1)).toBe(2));
    expect(screen.getByText('entries: Ivan, Olena')).toBeInTheDocument();
    expect(screen.getByText(`status: ${HistoryStatus.Shown}`)).toBeInTheDocument();
    again.resolve(ok({ entries: [entry('2026-11-05T10:00:00Z', 'Taras')] }));
    expect(await screen.findByText('entries: Taras')).toBeInTheDocument();
  });

  it('is not asked again when another item\'s line changes', async () => {
    let view = linked({ last: lastOf('2026-11-02T10:00:00Z') });
    const { http } = await mount({ [SYNC]: () => ok(view), [CHECK]: () => ok(view) }, view);
    await viewHere();
    press('history r1');
    await screen.findByText('entries: Ivan, Olena');

    view = linked({
      last: {
        records: { ...lastOf('2026-11-02T10:00:00Z').records, ...lastOf('2026-11-05T10:00:00Z', 'r2').records },
        parts: {},
        description: null,
      },
    });

    const checks = asked(http, CHECK);
    press('recheck');
    await waitFor(() => expect(asked(http, CHECK)).toBe(checks + 1));
    await flush();
    expect(asked(http, R1)).toBe(1);
  });
});
