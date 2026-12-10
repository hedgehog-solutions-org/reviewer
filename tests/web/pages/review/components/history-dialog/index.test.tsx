import {
  act, fireEvent, screen, waitFor,
} from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import type { RawAnswer } from '@api/answer';
import dialogStack from '@hooks/dialog-stack';
import { DetailsProvider, DetailsPurpose, useDetails } from '@contexts/details';
import { HistoryProvider, useHistoryOpen } from '@contexts/history';
import { SyncProvider, useSync } from '@contexts/sync';
import { HistoryItem } from '@domain/history';
import type { HistoryEntry } from '@typings/history';
import { Review } from '@domain/sync';
import type { SyncView } from '@typings/sync';
import DetailsDialog from '@pages/review/components/details-dialog';
import HistoryDialog from '@pages/review/components/history-dialog';
import { details } from '../../../../support/book-details';
import deferred from '../../../../support/deferred';
import { type Route, ok } from '../../../../support/fake-http';
import mountReview from '../../../../support/mount-review';
import { press } from '../../../../support/review-probe';
import { linked } from '../../../../support/sync-views';

const R1 = 'GET /api/books/a/records/r1/history';

const OLDEST: HistoryEntry = {
  at: '2026-11-01T10:00:00Z', by: 'Ivan', email: 'ivan@example.org', action: 'created',
};

const NEWEST: HistoryEntry = {
  at: '2026-11-02T10:00:00Z',
  by: 'Olena',
  action: 'changed',
  version: 3,
  diff: [{ path: 'fields.name', before: 'Ivan', after: '__Ivan__ Petrenko' }],
};

const ENTRIES = { entries: [OLDEST, NEWEST] };

const Opener = () => {
  const open = useHistoryOpen();
  const { recheck, view } = useSync();

  return (
    <>
      <p>{`sync view: ${view ? 'here' : '-'}`}</p>
      <button type="button" onClick={() => open({ item: HistoryItem.Record, id: 'r1' })}>
        history r1
      </button>
      <button type="button" onClick={() => open({ item: HistoryItem.Status, id: 'p1' })}>history p1</button>
      <button type="button" onClick={recheck}>recheck</button>
    </>
  );
};

type Routes = Readonly<Record<string, Route>>;

const mount = (routes: Routes = {}, view: SyncView = linked()) => mountReview(
  <SyncProvider>
    <HistoryProvider>
      <Opener />
      <HistoryDialog />
    </HistoryProvider>
  </SyncProvider>,
  {
    routes: {
      'GET /api/books/a/sync': ok(view),
      'POST /api/books/a/sync/check': ok(view),
      'GET /api/repositories': ok({ repositories: [] }),
      [R1]: ok(ENTRIES),
      ...routes,
    },
  },
);

const openR1 = async () => {
  press('history r1');

  return screen.findByRole('dialog');
};

const rows = () => Array.from(document.querySelectorAll('.history__entry'));

describe('the history dialog', () => {
  it('is titled by the record\'s number and title, its doubt marks drawn', async () => {
    await mount();
    await openR1();
    const title = document.querySelector('.history__title')!;
    expect(title).toHaveTextContent('History of record 1 · Ivan Petrenko');
    expect(title.querySelector('.mark--uncertain')).toHaveTextContent('Ivan');
  });

  it('is titled by the part for a status\'s history', async () => {
    await mount({ 'GET /api/books/a/parts/p1/history': ok(ENTRIES) });
    press('history p1');
    await screen.findByRole('dialog');
    expect(document.querySelector('.history__title')).toHaveTextContent('History of the status of «Births»');
  });

  it('lists the entries newest first', async () => {
    await mount();
    await openR1();
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(rows().map((row) => row.querySelector('.history__who')?.textContent)).toEqual(['Olena', 'Ivan']);
  });

  it('a row says when, what happened and who', async () => {
    await mount();
    await openR1();
    await waitFor(() => expect(rows()).toHaveLength(2));
    const row = rows()[1]!;
    expect(row.querySelector('time.history__when')).toHaveAttribute('datetime', OLDEST.at);
    expect(row.querySelector('.history__action')).toHaveTextContent('created');
    expect(row.querySelector('.history__who')).toHaveTextContent('Ivan');
  });

  it('the author\'s address is beside the row, spoken with the name', async () => {
    await mount();
    await openR1();
    const chip = await screen.findByRole('button', { name: 'Ivan (ivan@example.org)' });
    expect(chip).toHaveClass('history__email');
  });

  it('an entry unfolds its version and diff when its row is pressed', async () => {
    await mount();
    await openR1();
    await waitFor(() => expect(rows()).toHaveLength(2));
    const fold = rows()[0]!.querySelector<HTMLButtonElement>('.history__row--fold')!;
    const detail = rows()[0]!.querySelector('.entry-detail')!;
    expect(fold).toHaveAttribute('aria-expanded', 'false');
    expect(detail).not.toBeVisible();
    fireEvent.click(fold);
    expect(fold).toHaveAttribute('aria-expanded', 'true');
    expect(detail).toBeVisible();
    expect(detail.querySelector('.entry-detail__version')).toHaveTextContent('version 3');
    expect(detail.querySelector('.entry-detail__label')).toHaveTextContent('Name');
    fireEvent.click(fold);
    expect(detail).not.toBeVisible();
  });

  it('a row with nothing to unfold is plain text', async () => {
    await mount();
    await openR1();
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(rows()[1]!.querySelector('button.history__row')).toBeNull();
    expect(rows()[1]!.querySelector('.history__row')).not.toBeNull();
  });

  it('a suggestion\'s row is marked as one', async () => {
    await mount({ [R1]: ok({ entries: [{ ...OLDEST, action: 'suggested' }] }) });
    await openR1();
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(rows()[0]).toHaveClass('history__entry--suggestion');
  });

  it('says it is loading, over the shape of its entries, while the history is read', async () => {
    const held = deferred<RawAnswer>();
    await mount({ [R1]: () => held.promise });
    await openR1();
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(screen.getByRole('status')).toHaveClass('skeleton', 'history__skeleton');
    expect(document.querySelector('.history__list')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('dialog')).not.toHaveAttribute('aria-busy');
    expect(document.querySelector('.history__list')).not.toBeVisible();
    held.resolve(ok(ENTRIES));
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(document.querySelector('.skeleton')).toBeNull();
    expect(document.querySelector('.history__list')).toHaveAttribute('aria-busy', 'false');
  });

  it('says when the item has no history yet', async () => {
    await mount({ [R1]: ok({ entries: [] }) });
    await openR1();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('No history yet.'));
    expect(screen.getByRole('status')).not.toHaveClass('history__status--error');
  });

  it('says why it was not read, in the error tone', async () => {
    await mount({ [R1]: new Error('down') });
    await openR1();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Reviewer is not responding.'));
    expect(screen.getByRole('status')).toHaveClass('history__status--error');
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
    await screen.findByText('sync view: here');
    await openR1();

    expect(document.querySelector('.history__hint'))
      .toHaveTextContent('Sign in to see what changed in your rejected record.');

    expect(document.querySelector('.history__hint')).toBeVisible();
  });

  it('has the focus on its close button once open', async () => {
    await mount();
    screen.getByRole('button', { name: 'history r1' }).focus();
    await openR1();
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
  });

  it('the close button closes it and the focus goes back to where it was', async () => {
    await mount();
    const opener = screen.getByRole('button', { name: 'history r1' });
    opener.focus();
    await openR1();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(opener).toHaveFocus();
  });

  it('Escape closes it', async () => {
    await mount();
    await openR1();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('leaving the page closes it and leaves nothing on the page', async () => {
    await mount();
    await openR1();
    act(() => dialogStack.cancelAll());
    expect(document.querySelector('.history')).toBeNull();
  });

  it('leaving the page with it over the book-details form closes both', async () => {
    const DetailsOpener = () => {
      const { open } = useDetails();

      return <button type="button" onClick={() => open('a', DetailsPurpose.Edit)}>details</button>;
    };

    await mountReview(
      <SyncProvider>
        <DetailsProvider>
          <HistoryProvider>
            <Opener />
            <DetailsOpener />
            <DetailsDialog />
            <HistoryDialog />
          </HistoryProvider>
        </DetailsProvider>
      </SyncProvider>,
      {
        routes: {
          'GET /api/books/a/sync': ok(linked()),
          'POST /api/books/a/sync/check': ok(linked()),
          'GET /api/repositories': ok({ repositories: [] }),
          'GET /api/books/a/details': ok(details()),
          [R1]: ok(ENTRIES),
        },
      },
    );

    press('details');
    await waitFor(() => expect(document.querySelector('.details')).not.toBeNull());
    press('history r1');
    await waitFor(() => expect(document.querySelector('.history')).not.toBeNull());
    act(() => dialogStack.cancelAll());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});

describe('a history asked again in place', () => {
  const lastOf = (at: string): SyncView['last'] => ({
    records: { r1: { at, by: 'Olena', action: 'changed' } }, parts: {}, description: null,
  });

  const askedAgain = async (second: { entries: readonly HistoryEntry[] }, act1: () => void) => {
    let view = linked({ last: lastOf('2026-11-02T10:00:00Z') });
    let reads = 0;

    await mount({
      'GET /api/books/a/sync': () => ok(view),
      'POST /api/books/a/sync/check': () => ok(view),
      [R1]: () => {
        reads += 1;

        return ok(reads === 1 ? ENTRIES : second);
      },
    }, view);

    await screen.findByText('sync view: here');
    await openR1();
    await waitFor(() => expect(rows()).toHaveLength(2));
    act1();
    view = linked({ last: lastOf('2026-11-05T10:00:00Z') });
    press('recheck');
    await waitFor(() => expect(reads).toBe(2));

    await act(() => new Promise((resolve) => {
      setTimeout(resolve, 0);
    }));
  };

  const fold = () => rows()[0]!.querySelector<HTMLButtonElement>('.history__row--fold')!;

  it('keeps an unfolded row unfolded', async () => {
    await askedAgain(ENTRIES, () => fireEvent.click(fold()));
    expect(fold()).toHaveAttribute('aria-expanded', 'true');
  });

  it('keeps the focus on a row that is still there', async () => {
    await askedAgain(ENTRIES, () => fold().focus());
    expect(fold()).toHaveFocus();
  });

  it('gives the focus to the close button when the focused row is gone', async () => {
    await askedAgain({ entries: [OLDEST] }, () => fold().focus());
    expect(rows()).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
  });
});
