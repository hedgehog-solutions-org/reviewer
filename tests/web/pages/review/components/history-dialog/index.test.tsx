import { act, fireEvent, waitFor } from '@testing-library/preact';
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
import {
  allElements, findElement, getElement, queryElement,
} from '../../../../support/elements';
import { type Route, ok } from '../../../../support/fake-http';
import mountReview from '../../../../support/mount-review';
import { linked } from '../../../../support/sync-views';
import { t } from '../../../../support/words';

const R1 = 'GET /api/books/a/records/r1/history';
const VIEW_HERE = 'sync view: here';
const TITLE_R1 = '1 · Ivan Petrenko';
const UNCERTAIN_WORD = 'Ivan';
const PART_TITLE = 'Births';
const NAME_LABEL = 'Name';
const OLDEST_SPOKEN = 'Ivan (ivan@example.org)';

const OLDEST: HistoryEntry = {
  at: '2026-11-01T10:00:00Z', by: 'Ivan', email: 'ivan@example.org', action: 'created',
};

const NEWEST: HistoryEntry = {
  at: '2026-11-02T10:00:00Z',
  by: 'Olena',
  email: 'olena@example.org',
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
      <p className="probe__sync">{`sync view: ${view ? 'here' : '-'}`}</p>
      <button type="button" className="probe__history-r1" onClick={() => open({ item: HistoryItem.Record, id: 'r1' })}>
        history r1
      </button>
      <button type="button" className="probe__history-p1" onClick={() => open({ item: HistoryItem.Status, id: 'p1' })}>
        history p1
      </button>
      <button type="button" className="probe__recheck" onClick={recheck}>recheck</button>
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
  fireEvent.click(getElement('.probe__history-r1'));

  return findElement('.dialog.history');
};

const waitForView = () => waitFor(() => expect(getElement('.probe__sync').textContent).toBe(VIEW_HERE));
const rows = () => allElements('.history__entry');
const status = () => getElement('.history__status');
const fold = () => getElement<HTMLButtonElement>('.history__row--fold', rows()[0]);

describe('<HistoryDialog>', () => {
  it('once opened it is titled by the record\'s number and title with its doubt marks drawn, lists the entries newest first, each saying when, what and who, and has the focus on its close button', async () => {
    await mount();
    await openR1();
    const title = getElement('.history__title');
    expect(title.textContent).toBe(t('historyOfRecord', { title: TITLE_R1 }));
    expect(getElement('.dialog.history')).toHaveAccessibleName(t('historyOfRecord', { title: TITLE_R1 }));
    expect(getElement('.mark--uncertain', title).textContent).toBe(UNCERTAIN_WORD);
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(rows().map((row) => getElement('.history__who', row).textContent)).toEqual([NEWEST.by, OLDEST.by]);
    const row = rows()[1]!;
    expect(getElement('time.history__when', row)).toHaveAttribute('datetime', OLDEST.at);
    expect(getElement('.history__action', row).textContent).toBe(t('historyCreated'));
    expect(getElement('.history__email', row)).toHaveAccessibleName(OLDEST_SPOKEN);
    expect(getElement('.history__close')).toHaveFocus();
  });

  it('is titled by the part for a status\'s history', async () => {
    await mount({ 'GET /api/books/a/parts/p1/history': ok(ENTRIES) });
    fireEvent.click(getElement('.probe__history-p1'));
    await findElement('.dialog.history');
    expect(getElement('.history__title').textContent).toBe(t('historyOfStatus', { part: PART_TITLE }));
  });

  it('an entry unfolds its version and diff when its row is pressed, and a row with nothing to unfold is plain text', async () => {
    await mount();
    await openR1();
    await waitFor(() => expect(rows()).toHaveLength(2));
    const detail = getElement('.entry-detail', rows()[0]);
    expect(fold()).toHaveAttribute('aria-expanded', 'false');
    expect(detail).not.toBeVisible();
    fireEvent.click(fold());
    expect(fold()).toHaveAttribute('aria-expanded', 'true');
    expect(detail).toBeVisible();
    expect(getElement('.entry-detail__version', detail).textContent).toBe(t('historyVersion', { version: 3 }));
    expect(getElement('.entry-detail__label', detail).textContent).toBe(NAME_LABEL);
    fireEvent.click(fold());
    expect(detail).not.toBeVisible();
    expect(queryElement('button.history__row', rows()[1])).toBeNull();
    expect(queryElement('.history__row', rows()[1])).not.toBeNull();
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
    const dialog = await openR1();
    const skeleton = getElement('.history__skeleton');
    await waitFor(() => expect(getElement('.skeleton__label', skeleton).textContent).toBe(t('historyLoading')));
    expect(skeleton).toHaveAttribute('role', 'status');
    expect(getElement('.history__list')).toHaveAttribute('aria-busy', 'true');
    expect(dialog).not.toHaveAttribute('aria-busy');
    expect(getElement('.history__list')).not.toBeVisible();
    held.resolve(ok(ENTRIES));
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(queryElement('.skeleton')).toBeNull();
    expect(getElement('.history__list')).toHaveAttribute('aria-busy', 'false');
  });

  it('says when the item has no history yet', async () => {
    await mount({ [R1]: ok({ entries: [] }) });
    await openR1();
    await waitFor(() => expect(status().textContent).toBe(t('historyEmpty')));
    expect(status()).not.toHaveClass('history__status--error');
  });

  it('says why it was not read, in the error tone', async () => {
    await mount({ [R1]: new Error('down') });
    await openR1();
    await waitFor(() => expect(status().textContent).toBe(`${t('notRespondingShort')}.`));
    expect(status()).toHaveClass('history__status--error');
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
    await waitForView();
    await openR1();

    expect(getElement('.history__hint').textContent).toBe(t('historySignIn'));
    expect(getElement('.history__hint')).toBeVisible();
  });

  it('the close button closes it and the focus goes back to where it was', async () => {
    await mount();
    const opener = getElement('.probe__history-r1');
    opener.focus();
    await openR1();
    expect(getElement('.history__close')).toHaveAccessibleName(t('close'));
    fireEvent.click(getElement('.history__close'));
    expect(queryElement('.dialog.history')).toBeNull();
    expect(opener).toHaveFocus();
  });

  it('Escape closes it', async () => {
    await mount();
    await openR1();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(queryElement('.dialog.history')).toBeNull();
  });

  it('leaving the page closes it and leaves nothing on the page', async () => {
    await mount();
    await openR1();
    act(() => dialogStack.cancelAll());
    expect(queryElement('.history')).toBeNull();
  });

  it('leaving the page with it over the book-details form closes both', async () => {
    const DetailsOpener = () => {
      const { open } = useDetails();

      return (
        <button type="button" className="probe__details" onClick={() => open('a', DetailsPurpose.Edit)}>
          details
        </button>
      );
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

    fireEvent.click(getElement('.probe__details'));
    await findElement('.dialog.details');
    fireEvent.click(getElement('.probe__history-r1'));
    await findElement('.dialog.history');
    act(() => dialogStack.cancelAll());
    await waitFor(() => expect(allElements('.dialog')).toEqual([]));
  });

  describe('asked again in place', () => {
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

      await waitForView();
      await openR1();
      await waitFor(() => expect(rows()).toHaveLength(2));
      act1();
      view = linked({ last: lastOf('2026-11-05T10:00:00Z') });
      fireEvent.click(getElement('.probe__recheck'));
      await waitFor(() => expect(reads).toBe(2));

      await act(() => new Promise((resolve) => {
        setTimeout(resolve, 0);
      }));
    };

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
      expect(getElement('.history__close')).toHaveFocus();
    });
  });
});
