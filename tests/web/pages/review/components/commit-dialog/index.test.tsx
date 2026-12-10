import {
  act, fireEvent, screen, waitFor, within,
} from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import dialogStack from '@hooks/dialog-stack';
import { ChangeState } from '@domain/sync';
import CommitDialog from '@pages/review/components/commit-dialog';
import {
  TWO_EDITS, conflict, edited, heldChange, statusChange, withChanges,
} from '../../../../support/commit-views';
import deferred from '../../../../support/deferred';
import { ok } from '../../../../support/fake-http';
import {
  SYNC, mountCommit, openCommit, sentTo,
} from '../../../../support/mount-commit';
import { press } from '../../../../support/review-probe';
import { linked } from '../../../../support/sync-views';

const PUSH = 'POST /api/books/a/push';
const UNDO = 'POST /api/books/a/sync/undo';

const mount = (view = TWO_EDITS, routes = {}) => mountCommit(<CommitDialog />, view, routes);

const list = () => screen.getByRole('listbox', { name: 'Your local changes' });
const option = (name: RegExp) => within(list()).getByRole('option', { name });
const pushButton = () => screen.getByRole('button', { name: /^Push/ });
const keyOnList = (key: string) => fireEvent.keyDown(list(), { key });

describe('the commit dialog', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('its frame', () => {
    it('is titled with the repository it pushes to', async () => {
      await mount();
      await openCommit();
      expect(screen.getByRole('dialog', { name: 'Push to Example Repository' })).toHaveClass('commit');
    });

    it('says it is loading until the changes asked on opening come', async () => {
      const late = deferred<RawAnswer>();
      let reads = 0;

      await mount(linked(), {
        [SYNC]: () => {
          reads += 1;

          return reads === 1 ? ok(linked()) : late.promise;
        },
      });

      await screen.findByText('sync view: here');
      press('open commit');
      expect(await screen.findByRole('status')).toHaveTextContent('Loading…');
      expect(screen.getByRole('status')).toHaveClass('skeleton', 'commit__skeleton');
      expect(document.querySelector('.commit__list')).toHaveAttribute('aria-busy', 'true');
      expect(screen.getByRole('status').closest('[aria-busy="true"]')).toBeNull();
      await act(async () => late.resolve(ok(linked())));
      expect(await screen.findByText('No local changes.')).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveClass('commit__empty');
      expect(document.querySelector('.skeleton')).toBeNull();
      expect(document.querySelector('.commit__list')).toHaveAttribute('aria-busy', 'false');
    });

    it('with no local change the focus is on its close button', async () => {
      await mount(linked());
      await openCommit();
      expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
    });

    it('the list takes the focus when it opens', async () => {
      await mount();
      await openCommit();
      expect(list()).toHaveFocus();
    });

    it('Cancel, the close button and Escape each close it', async () => {
      await mount();
      await openCommit();
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      await openCommit();
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      await openCommit();
      fireEvent.keyDown(list(), { key: 'Escape' });
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('leaving the page closes it and leaves nothing held', async () => {
      await mount();
      await openCommit();
      act(() => dialogStack.cancelAll());
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(dialogStack.anyShown).toBe(false);
      expect(screen.getByText('locked: no')).toBeInTheDocument();
    });

    it('lists the validator’s problems at the top', async () => {
      await mount(withChanges([edited('r1')], { problems: ['Record r1: no name'] }));
      await openCommit();
      expect(screen.getByText('Some local changes no longer fit the book in the repository:')).toBeInTheDocument();
      expect(screen.getByText('Record r1: no name')).toHaveClass('commit__problem');
    });

    it('says how many suggestions any push withdraws', async () => {
      await mount(linked({ withdrawals: 2 }));
      await openCommit();
      expect(screen.getByText('2 suggestions you took back will be withdrawn')).toBeInTheDocument();
      expect(pushButton()).toBeEnabled();
    });
  });

  describe('the list of changes', () => {
    it('is a listbox of the parts and their changes, each ticked to go', async () => {
      await mount();
      await openCommit();

      expect(within(list()).getAllByRole('option').map((row) => row.textContent)).toEqual([
        'Births (2)', '1 · Record r1Edited', '2 · Record r2Edited',
      ]);

      expect(option(/Record r1/)).toHaveAttribute('aria-checked', 'true');
    });

    it('the first row is selected and named as the list’s active one', async () => {
      await mount();
      await openCommit();
      const head = option(/Births/);
      expect(head).toHaveAttribute('aria-selected', 'true');
      expect(list()).toHaveAttribute('aria-activedescendant', head.id);
    });

    it('arrow keys, Home and End move the selection', async () => {
      await mount();
      await openCommit();
      keyOnList('ArrowDown');
      expect(option(/Record r1/)).toHaveAttribute('aria-selected', 'true');
      keyOnList('End');
      expect(option(/Record r2/)).toHaveAttribute('aria-selected', 'true');
      keyOnList('ArrowUp');
      expect(option(/Record r1/)).toHaveAttribute('aria-selected', 'true');
      keyOnList('Home');
      expect(option(/Births/)).toHaveAttribute('aria-selected', 'true');
    });

    it('Space ticks or unticks the selected row', async () => {
      await mount();
      await openCommit();
      keyOnList('ArrowDown');
      keyOnList(' ');
      expect(option(/Record r1/)).toHaveAttribute('aria-checked', 'false');
      expect(pushButton()).toHaveTextContent('Push 1 change');
    });

    it('a part’s tick ticks or unticks all its changes, and says when only some are', async () => {
      await mount();
      await openCommit();
      keyOnList('ArrowDown');
      keyOnList(' ');
      expect(option(/Births/)).toHaveAttribute('aria-checked', 'mixed');
      keyOnList('Home');
      keyOnList(' ');
      expect(option(/Births/)).toHaveAttribute('aria-checked', 'true');
    });

    it('clicking a row selects it and shows its change beside the list', async () => {
      await mount();
      await openCommit();
      fireEvent.click(option(/Record r2/));
      expect(option(/Record r2/)).toHaveAttribute('aria-selected', 'true');
      expect(document.querySelector('.commit__pane [data-item="edit:r2"]')).not.toBeNull();
      expect(list()).toHaveFocus();
    });

    it('clicking a row’s tick unticks it', async () => {
      await mount();
      await openCommit();
      const tick = option(/Record r2/).querySelector('.commit__tick')!;
      fireEvent.click(tick);
      expect(option(/Record r2/)).toHaveAttribute('aria-checked', 'false');
    });

    it('a part’s head shows what its tick does', async () => {
      await mount();
      await openCommit();

      expect(document.querySelector('.commit__pane')).toHaveTextContent(
        'BirthsIts tick ticks or unticks every change of this part at once.',
      );
    });

    it('a held change cannot be ticked and says why', async () => {
      await mount(withChanges([heldChange('r1'), edited('r2')]));
      await openCommit();
      const tick = option(/Record r1/).querySelector('.commit__tick')!;
      expect(tick).toBeDisabled();
      expect(tick).toHaveAttribute('title', expect.stringMatching(/^Not sent: /));
      expect(option(/Record r1/).querySelector('.commit__where--held')).not.toBeNull();
    });

    it('a status waits for every changed record of its part to be ticked, and says so', async () => {
      await mount(withChanges([edited('r1'), statusChange('p1')]));
      await openCommit();
      keyOnList('ArrowDown');
      keyOnList(' ');
      const status = option(/status/).querySelector('.commit__tick')!;
      expect(status).toBeDisabled();
      expect(status).toHaveAttribute('title', expect.stringMatching(/tick them first/));
    });

    it('a chip opens the dialog with its change selected', async () => {
      await mount();
      await openCommit('open at r2');
      expect(option(/Record r2/)).toHaveAttribute('aria-selected', 'true');
    });

    it('the row the selection moves to is brought into sight', async () => {
      await mount();
      await openCommit();
      vi.mocked(Element.prototype.scrollIntoView).mockClear();
      keyOnList('End');
      const scrolled = vi.mocked(Element.prototype.scrollIntoView).mock.contexts;
      expect(scrolled).toEqual([within(list()).getAllByRole('option').at(-1)]);
    });

    it('a new view while it is open keeps the ticks, the selection and the scroll', async () => {
      const later = { view: TWO_EDITS };
      await mount(TWO_EDITS, { 'POST /api/books/a/sync/check': () => ok(later.view) });
      await openCommit();
      later.view = withChanges([edited('r1'), edited('r2'), edited('r3')]);
      fireEvent.click(option(/Record r2/));
      keyOnList(' ');
      const scroller = document.querySelector('.commit__scroll')!;
      scroller.scrollTop = 40;
      vi.mocked(Element.prototype.scrollIntoView).mockClear();
      press('recheck');
      await waitFor(() => expect(within(list()).getAllByRole('option')).toHaveLength(5));
      expect(option(/Record r2/)).toHaveAttribute('aria-selected', 'true');
      expect(option(/Record r2/)).toHaveAttribute('aria-checked', 'false');
      expect(scroller.scrollTop).toBe(40);
      expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    });
  });

  describe('Push', () => {
    it('says how many changes it sends and sends only those ticked', async () => {
      const { http } = await mount(TWO_EDITS, { [PUSH]: ok(TWO_EDITS) });
      await openCommit();
      keyOnList('End');
      keyOnList(' ');
      expect(pushButton()).toHaveTextContent('Push 1 change');
      fireEvent.click(pushButton());
      expect(screen.queryByRole('dialog')).toBeNull();
      await waitFor(() => expect(sentTo(http, PUSH)).toEqual([{ only: ['record:r1'] }]));
    });

    it('the dialog draws Push disabled while nothing is ticked', async () => {
      await mount();
      await openCommit();
      keyOnList(' ');
      expect(pushButton()).toBeDisabled();
    });

    it('the dialog draws Push disabled while a conflict stands, and says why', async () => {
      await mount(withChanges([edited('r2')], { conflicts: [conflict('r1')] }));
      await openCommit();
      expect(pushButton()).toBeDisabled();
      expect(pushButton()).toHaveAttribute('title', 'Settle the conflicts first: a push waits for them');
    });

    it('the dialog draws every button waiting while an action runs', async () => {
      const late = deferred<RawAnswer>();
      await mount(TWO_EDITS, { [UNDO]: () => late.promise });
      await openCommit();
      fireEvent.click(option(/Record r1/));
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      await waitFor(() => expect(pushButton()).toBeDisabled());
      expect(screen.getByRole('dialog')).toHaveAttribute('aria-busy', 'true');
      expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
      expect(list()).toHaveFocus();
      await act(async () => late.resolve(ok(TWO_EDITS)));
      await waitFor(() => expect(pushButton()).toBeEnabled());
      expect(screen.getByRole('dialog')).toHaveAttribute('aria-busy', 'false');
    });

    it('a change waiting for a moderator is not listed', async () => {
      await mount(withChanges([edited('r1', { state: ChangeState.Waiting }), edited('r2')]));
      await openCommit();
      expect(within(list()).queryByRole('option', { name: /Record r1/ })).toBeNull();
    });
  });
});
