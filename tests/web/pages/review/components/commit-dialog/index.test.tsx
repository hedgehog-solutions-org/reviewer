import { act, fireEvent, waitFor } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import dialogStack from '@hooks/dialog-stack';
import { CardAction } from '@contexts/commit';
import { useReview } from '@contexts/review';
import { ChangeState } from '@domain/sync';
import CommitDialog from '@pages/review/components/commit-dialog';
import {
  TWO_EDITS, conflict, edited, heldChange, pushedWith, statusChange, withChanges,
} from '../../../../support/commit-views';
import deferred from '../../../../support/deferred';
import {
  allElements, findElement, getElement, queryElement,
} from '../../../../support/elements';
import { ok } from '../../../../support/fake-http';
import {
  SYNC, mountCommit, openCommit, sentTo,
} from '../../../../support/mount-commit';
import { press } from '../../../../support/review-probe';
import { linked } from '../../../../support/sync-views';
import tipOf from '../../../../support/tips';
import { t, tc } from '../../../../support/words';

const PUSH = 'POST /api/books/a/push';
const UNDO = 'POST /api/books/a/sync/undo';
const REPOSITORY_NAME = 'Example Repository';
const PART_TITLE = 'Births';
const HEAD = 'head:p1';
const FIRST = 'record:r1';
const SECOND = 'record:r2';
const STATUS = 'part:p1';
const PROBLEM = 'Record r1: no name';
const VIEW_HERE = 'sync view: here';

const LockedProbe = () => <p className="probe__locked" hidden={!useReview().locked} />;

const mount = (view = TWO_EDITS, routes = {}) => mountCommit(
  <>
    <CommitDialog />
    <LockedProbe />
  </>,
  view,
  routes,
);

const dialog = () => getElement('.dialog.commit');
const list = () => getElement('.commit__list');
const rows = () => allElements('.commit__row');
const row = (id: string) => getElement(`.commit__row[data-row="${id}"]`);
const tickOf = (id: string) => getElement('.commit__tick', row(id));
const pushButton = () => getElement('.commit__push');
const undoButton = () => getElement(`.commit__card [data-action="${CardAction.Undo}"]`);
const keyOnList = (key: string) => fireEvent.keyDown(list(), { key });
const nameOf = (record: string) => edited(record).title;

describe('<CommitDialog>', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('its frame', () => {
    it('once opened it is titled with the repository it pushes to and lists the parts and their changes, each ticked to go, the first row selected, and takes the focus', async () => {
      await mount();
      await openCommit();
      expect(dialog()).toHaveAccessibleName(t('commitTitle', { repository: REPOSITORY_NAME }));
      expect(getElement('.commit__title').textContent).toBe(t('commitTitle', { repository: REPOSITORY_NAME }));
      expect(list()).toHaveAttribute('aria-label', t('commitList'));
      expect(rows().map((each) => each.dataset.row)).toEqual([HEAD, FIRST, SECOND]);
      expect(getElement('.commit__name', row(HEAD)).textContent).toBe(t('commitPartRow', { part: PART_TITLE, count: '2' }));
      expect(getElement('.commit__name', row(FIRST)).textContent).toBe(`1 · ${nameOf('r1')}`);
      expect(getElement('.commit__kind', row(FIRST)).textContent).toBe(t('changeEdit'));
      expect(getElement('.commit__name', row(SECOND)).textContent).toBe(`2 · ${nameOf('r2')}`);
      expect(row(FIRST)).toHaveAttribute('aria-checked', 'true');
      expect(row(HEAD)).toHaveAttribute('aria-selected', 'true');
      expect(list()).toHaveAttribute('aria-activedescendant', row(HEAD).id);
      expect(getElement('.commit__pane-title').textContent).toBe(PART_TITLE);
      expect(getElement('.commit__pane .commit__hint').textContent).toBe(t('commitPartHint'));
      expect(list()).toHaveFocus();
    });

    it('says it is loading until the changes asked on opening come, then that there are none, and with none the focus is on its close button', async () => {
      const late = deferred<RawAnswer>();
      let reads = 0;

      await mount(linked(), {
        [SYNC]: () => {
          reads += 1;

          return reads === 1 ? ok(linked()) : late.promise;
        },
      });

      await waitFor(() => expect(getElement('.commit-probe__view').textContent).toBe(VIEW_HERE));
      press('open commit');
      const skeleton = await findElement('.commit__skeleton');
      await waitFor(() => expect(getElement('.skeleton__label', skeleton).textContent).toBe(t('changesLoading')));
      expect(skeleton).toHaveAttribute('role', 'status');
      expect(list()).toHaveAttribute('aria-busy', 'true');
      expect(skeleton.closest('[aria-busy="true"]')).toBeNull();
      await act(async () => late.resolve(ok(linked())));
      await waitFor(() => expect(getElement('.commit__empty').textContent).toBe(t('changesNone')));
      expect(getElement('.commit__empty')).toHaveAttribute('role', 'status');
      expect(queryElement('.skeleton')).toBeNull();
      expect(list()).toHaveAttribute('aria-busy', 'false');
      expect(getElement('.commit__close')).toHaveFocus();
    });

    it('Cancel, the close button and Escape each close it', async () => {
      await mount();
      await openCommit();
      fireEvent.click(getElement('.commit__cancel'));
      expect(queryElement('.dialog.commit')).toBeNull();
      await openCommit();
      expect(getElement('.commit__close')).toHaveAccessibleName(t('close'));
      fireEvent.click(getElement('.commit__close'));
      expect(queryElement('.dialog.commit')).toBeNull();
      await openCommit();
      fireEvent.keyDown(list(), { key: 'Escape' });
      expect(queryElement('.dialog.commit')).toBeNull();
    });

    it('leaving the page closes it and leaves nothing held', async () => {
      await mount();
      await openCommit();
      act(() => dialogStack.cancelAll());
      expect(queryElement('.dialog.commit')).toBeNull();
      expect(dialogStack.anyShown).toBe(false);
      expect(getElement('.probe__locked')).not.toBeVisible();
    });

    it('lists the validator’s problems at the top', async () => {
      await mount(withChanges([edited('r1')], { problems: [PROBLEM] }));
      await openCommit();
      expect(getElement('.commit__problems-title').textContent).toBe(t('changesProblems'));
      expect(getElement('.commit__problem').textContent).toBe(PROBLEM);
    });

    it('says how many suggestions any push withdraws', async () => {
      await mount(linked({ withdrawals: 2 }));
      await openCommit();
      expect(getElement('.commit__withdrawn').textContent).toBe(tc(2, 'commitWithdrawn', { n: '2' }));
      expect(pushButton()).toBeEnabled();
    });
  });

  describe('the list of changes', () => {
    it('arrow keys, Home and End move the selection, and the row it moves to is brought into sight', async () => {
      await mount();
      await openCommit();
      keyOnList('ArrowDown');
      expect(row(FIRST)).toHaveAttribute('aria-selected', 'true');
      vi.mocked(Element.prototype.scrollIntoView).mockClear();
      keyOnList('End');
      expect(row(SECOND)).toHaveAttribute('aria-selected', 'true');
      expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts).toEqual([row(SECOND)]);
      keyOnList('ArrowUp');
      expect(row(FIRST)).toHaveAttribute('aria-selected', 'true');
      keyOnList('Home');
      expect(row(HEAD)).toHaveAttribute('aria-selected', 'true');
    });

    it('Space ticks or unticks the selected row, and a part’s tick ticks or unticks all its changes and says when only some are', async () => {
      await mount();
      await openCommit();
      keyOnList('ArrowDown');
      keyOnList(' ');
      expect(row(FIRST)).toHaveAttribute('aria-checked', 'false');
      expect(pushButton().textContent).toBe(tc(1, 'commitPush', { n: '1' }));
      expect(row(HEAD)).toHaveAttribute('aria-checked', 'mixed');
      keyOnList('Home');
      keyOnList(' ');
      expect(row(HEAD)).toHaveAttribute('aria-checked', 'true');
      expect(row(FIRST)).toHaveAttribute('aria-checked', 'true');
    });

    it('clicking a row selects it and shows its change beside the list', async () => {
      await mount();
      await openCommit();
      fireEvent.click(row(SECOND));
      expect(row(SECOND)).toHaveAttribute('aria-selected', 'true');
      expect(queryElement('.commit__pane [data-item="edit:r2"]')).not.toBeNull();
      expect(list()).toHaveFocus();
    });

    it('clicking a row’s tick unticks it', async () => {
      await mount();
      await openCommit();
      fireEvent.click(tickOf(SECOND));
      expect(row(SECOND)).toHaveAttribute('aria-checked', 'false');
    });

    it('a held change cannot be ticked and says why', async () => {
      await mount(withChanges([heldChange('r1'), edited('r2')]));
      await openCommit();
      expect(tickOf(FIRST)).toBeDisabled();
      expect(tipOf(tickOf(FIRST))).toBe(t('changeHeld', { reason: t('heldTooLarge') }));
      expect(queryElement('.commit__where--held', row(FIRST))).not.toBeNull();
    });

    it('a status waits for every changed record of its part to be ticked, and says so', async () => {
      await mount(withChanges([edited('r1'), statusChange('p1')]));
      await openCommit();
      keyOnList('ArrowDown');
      keyOnList(' ');
      expect(tickOf(STATUS)).toBeDisabled();
      expect(tipOf(tickOf(STATUS))).toBe(t('commitStatusFirst'));
    });

    it('a chip opens the dialog with its change selected', async () => {
      await mount();
      await openCommit('open at r2');
      expect(row(SECOND)).toHaveAttribute('aria-selected', 'true');
    });

    it('a new view while it is open keeps the ticks, the selection and the scroll', async () => {
      const later = { view: TWO_EDITS };
      await mount(TWO_EDITS, { 'POST /api/books/a/sync/check': () => ok(later.view) });
      await openCommit();
      later.view = withChanges([edited('r1'), edited('r2'), edited('r3')]);
      fireEvent.click(row(SECOND));
      keyOnList(' ');
      const scroller = getElement('.commit__scroll');
      scroller.scrollTop = 40;
      vi.mocked(Element.prototype.scrollIntoView).mockClear();
      press('recheck');
      await waitFor(() => expect(rows()).toHaveLength(5));
      expect(row(SECOND)).toHaveAttribute('aria-selected', 'true');
      expect(row(SECOND)).toHaveAttribute('aria-checked', 'false');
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
      expect(pushButton().textContent).toBe(tc(1, 'commitPush', { n: '1' }));
      fireEvent.click(pushButton());
      expect(queryElement('.dialog.commit')).toBeNull();
      await waitFor(() => expect(sentTo(http, PUSH)).toEqual([{ only: ['record:r1'] }]));
    });

    it('is disabled while nothing is ticked', async () => {
      await mount();
      await openCommit();
      keyOnList(' ');
      expect(pushButton()).toBeDisabled();
    });

    it('is disabled while a conflict stands, and says why', async () => {
      await mount(withChanges([edited('r2')], { conflicts: [conflict('r1')] }));
      await openCommit();
      expect(pushButton()).toBeDisabled();
      expect(tipOf(pushButton())).toBe(t('commitPushConflicts'));
    });

    it('every button waits while an action runs', async () => {
      const late = deferred<RawAnswer>();
      await mount(TWO_EDITS, { [UNDO]: () => late.promise });
      await openCommit();
      fireEvent.click(row(FIRST));
      fireEvent.click(undoButton());
      await waitFor(() => expect(pushButton()).toBeDisabled());
      expect(dialog()).toHaveAttribute('aria-busy', 'true');
      expect(undoButton()).toBeDisabled();
      expect(list()).toHaveFocus();
      await act(async () => late.resolve(ok(TWO_EDITS)));
      await waitFor(() => expect(pushButton()).toBeEnabled());
      expect(dialog()).toHaveAttribute('aria-busy', 'false');
    });

    it('a change waiting for a moderator is not listed', async () => {
      await mount(withChanges([edited('r1', { state: ChangeState.Waiting }), edited('r2')]));
      await openCommit();
      expect(rows().map((each) => each.dataset.row)).toEqual([HEAD, SECOND]);
    });
  });

  describe('the message of the push', () => {
    const PUSHED = pushedWith(TWO_EDITS, 1);
    const field = () => getElement<HTMLTextAreaElement>('.commit__message');
    const type = (text: string) => fireEvent.input(field(), { target: { value: text } });

    it('is a field that says in its placeholder that it is optional, and takes at most 500 characters', async () => {
      await mount();
      await openCommit();
      expect(field().placeholder).toBe(t('commitMessagePlaceholder'));
      expect(field()).toHaveAccessibleName(t('commitMessagePlaceholder'));
      expect(field().maxLength).toBe(500);
      expect(field().value).toBe('');
    });

    it('goes with the push as it was typed, line feeds kept and the white space around it cut', async () => {
      const { http } = await mount(TWO_EDITS, { [PUSH]: ok(PUSHED) });
      await openCommit();
      type('  Read again,\nagainst the scans \n');
      fireEvent.click(pushButton());

      await waitFor(() => expect(sentTo(http, PUSH)).toEqual([
        { only: [FIRST, SECOND], message: 'Read again,\nagainst the scans' },
      ]));
    });

    it('is not there to send when nothing was typed', async () => {
      const { http } = await mount(TWO_EDITS, { [PUSH]: ok(PUSHED) });
      await openCommit();
      fireEvent.click(pushButton());
      await waitFor(() => expect(sentTo(http, PUSH)).toEqual([{ only: [FIRST, SECOND] }]));
    });

    it('is still there when the dialog is opened again after it was cancelled', async () => {
      await mount();
      await openCommit();
      type('Not yet');
      fireEvent.click(getElement('.commit__cancel'));
      await waitFor(() => expect(queryElement('.dialog.commit')).toBeNull());
      await openCommit();
      expect(field().value).toBe('Not yet');
    });

    it('is still there when the push was refused, and empty once it was taken', async () => {
      let asks = 0;

      await mount(TWO_EDITS, {
        [PUSH]: () => {
          asks += 1;

          return asks === 1 ? { status: 422, payload: { error: 'no' } } : ok(PUSHED);
        },
      });

      await openCommit();
      type('Again');
      fireEvent.click(pushButton());
      await waitFor(() => expect(queryElement('.dialog.commit')).toBeNull());
      await waitFor(() => expect(asks).toBe(1));
      await openCommit();
      expect(field().value).toBe('Again');
      // WHY: the dialog can open again before the refused push is settled, with Push still off.
      await waitFor(() => expect(pushButton()).toBeEnabled());
      fireEvent.click(pushButton());
      await waitFor(() => expect(asks).toBe(2));
      await waitFor(() => expect(queryElement('.dialog.commit')).toBeNull());
      await openCommit();
      await waitFor(() => expect(field().value).toBe(''));
    });

    it('Enter in it makes a new line and does not push', async () => {
      const { http } = await mount(TWO_EDITS, { [PUSH]: ok(PUSHED) });
      await openCommit();
      field().focus();
      fireEvent.keyDown(field(), { key: 'Enter' });
      fireEvent.keyDown(field(), { key: ' ' });
      expect(sentTo(http, PUSH)).toEqual([]);
      expect(queryElement('.dialog.commit')).not.toBeNull();
    });
  });
});
