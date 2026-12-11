import { act, fireEvent, waitFor } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import { CardAction } from '@contexts/commit';
import { useReview } from '@contexts/review';
import { PartStatus } from '@domain/book';
import { ChangeKind, ChangeState, HeldCode } from '@domain/sync';
import { DetailsField } from '@models/details/details-model';
import type { SyncView } from '@typings/sync';
import DetailsDialog from '@pages/review/components/details-dialog';
import CommitDialog from '@pages/review/components/commit-dialog';
import {
  TWO_EDITS, conflict, describedChange, edited, withChanges,
} from '../../../../support/commit-views';
import { inputOf } from '../../../../support/details-fields';
import {
  allElements, findElement, getElement, queryElement,
} from '../../../../support/elements';
import { ok } from '../../../../support/fake-http';
import { mountCommit, openCommit, sentTo } from '../../../../support/mount-commit';
import { linked } from '../../../../support/sync-views';
import { t, tc } from '../../../../support/words';

const UNDO = 'POST /api/books/a/sync/undo';
const RESOLVE = 'POST /api/books/a/sync/resolve';
const SEND_AGAIN = 'POST /api/books/a/sync/send-again';
const REMOVE = 'POST /api/books/a/sync/remove';
const refused = (error: string): RawAnswer => ({ status: 422, payload: { code: 'bad', error } });
const REFUSAL = 'not now';
const REFUSAL_SAID = 'Not now.';
const NOTE = 'Wrong name';
const REJECTED = linked({ rejected: [{ record: 'r1', title: 'Record r1', note: NOTE }] });
const AFTER_VALUE = 'Ivan Petrenko';
const THEIRS = 'Theirs';
const NEW_DESCRIPTION_TITLE = 'Births of 1946';
const UNKNOWN_KIND = 'split';
const SHOWN_RECORD = 'r1';

const SUGGESTION = withChanges([edited('r1', {
  state: ChangeState.Rejected, heldCode: HeldCode.RejectedSuggestion, held: 'rejected',
})]);

const RecordProbe = () => <p className="probe__record">{useReview().record?.id ?? '-'}</p>;

const mount = (view: SyncView, routes = {}) => mountCommit(
  <>
    <CommitDialog />
    <RecordProbe />
  </>,
  view,
  routes,
);

const card = (key: string) => getElement(`.commit__card[data-item="${key}"]`);
const inCard = (key: string, action: CardAction) => getElement(`[data-action="${action}"]`, card(key));
const row = (id: string) => getElement(`.commit__row[data-row="${id}"]`);
const errorOf = (key: string) => getElement('.commit__error', card(key));

const atRecord = async (view: SyncView, routes = {}) => {
  const mounted = await mount(view, routes);
  await openCommit('open at r1');

  return mounted;
};

describe('<CommitDialog>', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('a change', () => {
    it('shows its record’s values before and now, only what changed until asked for all', async () => {
      await atRecord(TWO_EDITS);
      expect(getElement('.record-diff--pair', card('edit:r1')).textContent).toContain(AFTER_VALUE);
      const all = inCard('edit:r1', CardAction.Toggle);
      expect(all.textContent).toBe(t('showAllFields'));
      expect(all).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(all);
      expect(inCard('edit:r1', CardAction.Toggle).textContent).toBe(t('showChangedFields'));
      expect(inCard('edit:r1', CardAction.Toggle)).toHaveAttribute('aria-pressed', 'true');
    });

    it('Undo asks the server to put back what the repository has', async () => {
      const { http } = await atRecord(TWO_EDITS, { [UNDO]: ok(withChanges([edited('r2')])) });
      expect(inCard('edit:r1', CardAction.Undo)).toHaveAccessibleName(t('undo'));
      fireEvent.click(inCard('edit:r1', CardAction.Undo));
      await waitFor(() => expect(sentTo(http, UNDO)).toEqual([{ record: 'r1' }]));
    });

    it('an Undo refused says why on its card', async () => {
      await atRecord(TWO_EDITS, { [UNDO]: refused(REFUSAL) });
      fireEvent.click(inCard('edit:r1', CardAction.Undo));
      await waitFor(() => expect(errorOf('edit:r1').textContent).toBe(REFUSAL_SAID));
      expect(errorOf('edit:r1')).toHaveAttribute('role', 'alert');
    });

    it('its title shows its record in the transcript and closes the dialog', async () => {
      await atRecord(TWO_EDITS);
      fireEvent.click(inCard('edit:r1', CardAction.Select));
      expect(queryElement('.dialog.commit')).toBeNull();
      expect(getElement('.probe__record').textContent).toBe(SHOWN_RECORD);
    });

    it('a change of a kind this version does not know is a plain card with no Undo', async () => {
      await atRecord(withChanges([edited('r1', { kind: UNKNOWN_KIND })]));
      expect(getElement('.commit__kind', card('split:r1')).textContent).toBe(UNKNOWN_KIND);
      expect(queryElement(`[data-action="${CardAction.Undo}"]`, card('split:r1'))).toBeNull();
    });

    it('a held change says why it is held', async () => {
      await atRecord(withChanges([edited('r1', { heldCode: HeldCode.TooLarge, held: 'big' })]));
      expect(getElement('.commit__held', card('edit:r1')).textContent).toBe(t('changeHeld', { reason: t('heldTooLarge') }));
    });

    it('a status says what it was and what it is now', async () => {
      await mount(withChanges([{
        kind: ChangeKind.Status, part: 'p1', before: PartStatus.Draft, after: PartStatus.Done, state: ChangeState.Local, key: 'part:p1',
      }]));

      await openCommit();
      fireEvent.keyDown(getElement('.commit__list'), { key: 'End' });
      expect(getElement('.commit__status', card('status:p1')).textContent).toBe(`${t(PartStatus.Draft)} → ${t(PartStatus.Done)}`);
    });
  });

  it('two refusals of cards now gone, the same words, are each said at the top', async () => {
    const three = withChanges([edited('r1'), edited('r2'), edited('r3')]);
    const reads = [three, three, three, withChanges([edited('r3')])];

    await mount(three, {
      [UNDO]: refused(REFUSAL),
      'GET /api/books/a/sync': () => ok(reads.shift() ?? withChanges([edited('r3')])),
    });

    await openCommit('open at r1');
    fireEvent.click(inCard('edit:r1', CardAction.Undo));
    await waitFor(() => expect(errorOf('edit:r1').textContent).toBe(REFUSAL_SAID));
    fireEvent.click(row('record:r2'));
    fireEvent.click(inCard('edit:r2', CardAction.Undo));
    await waitFor(() => expect(allElements('.commit__error-line')).toHaveLength(2));

    expect(allElements('.commit__error-line').map((line) => line.textContent))
      .toEqual([REFUSAL_SAID, REFUSAL_SAID]);
  });

  describe('a rejected suggestion', () => {
    it('Send again asks first on the card, then sends it again', async () => {
      const { http } = await atRecord(SUGGESTION, { [SEND_AGAIN]: ok(SUGGESTION) });
      expect(inCard('edit:r1', CardAction.SendAgain)).toHaveAccessibleName(t('sendAgain'));
      fireEvent.click(inCard('edit:r1', CardAction.SendAgain));
      const question = getElement('.commit__confirm', card('edit:r1'));
      expect(getElement('.commit__confirm-text', question).textContent).toBe(t('sendAgainConfirm'));
      const confirm = getElement(`[data-action="${CardAction.ConfirmSendAgain}"]`, question);
      expect(confirm.textContent).toBe(t('sendAgain'));
      expect(confirm).toHaveFocus();
      fireEvent.click(confirm);
      await waitFor(() => expect(sentTo(http, SEND_AGAIN)).toEqual([{ record: 'r1' }]));
    });

    it('Send again turned down gives the focus back to its button', async () => {
      await atRecord(SUGGESTION);
      fireEvent.click(inCard('edit:r1', CardAction.SendAgain));
      fireEvent.click(inCard('edit:r1', CardAction.CancelSendAgain));
      expect(queryElement('.commit__confirm', card('edit:r1'))).toBeNull();
      expect(inCard('edit:r1', CardAction.SendAgain)).toHaveFocus();
    });
  });

  describe('a conflict', () => {
    const CONFLICTED = withChanges([edited('r2')], { conflicts: [conflict('r1')] });

    it('shows both sides and Keep mine resolves it keeping this copy’s record', async () => {
      const { http } = await mount(CONFLICTED, { [RESOLVE]: ok(withChanges([edited('r2')])) });
      await openCommit();
      expect(getElement('.commit__section-title').textContent).toBe(`⚠ ${tc(1, 'commitConflicts', { n: '1' })}`);
      expect(card('conflict:r1').textContent).toContain(THEIRS);
      fireEvent.click(inCard('conflict:r1', CardAction.KeepMine));
      await waitFor(() => expect(sentTo(http, RESOLVE)).toEqual([{ record: 'r1', keep: 'mine' }]));
    });

    it('Take theirs resolves it taking the repository’s record', async () => {
      const { http } = await mount(CONFLICTED, { [RESOLVE]: ok(withChanges([edited('r2')])) });
      await openCommit();
      fireEvent.click(inCard('conflict:r1', CardAction.TakeTheirs));
      await waitFor(() => expect(sentTo(http, RESOLVE)).toEqual([{ record: 'r1', keep: 'theirs' }]));
    });

    it('a chip of a conflict focuses its card', async () => {
      await mount(CONFLICTED);
      await openCommit('open at r1');
      expect(inCard('conflict:r1', CardAction.Select)).toHaveFocus();
    });

    it('a resolve refused says why on the conflict’s card', async () => {
      await mount(CONFLICTED, { [RESOLVE]: refused(REFUSAL) });
      await openCommit();
      fireEvent.click(inCard('conflict:r1', CardAction.KeepMine));
      await waitFor(() => expect(errorOf('conflict:r1').textContent).toBe(REFUSAL_SAID));
      expect(errorOf('conflict:r1')).toHaveAttribute('role', 'alert');
    });
  });

  describe('a rejected record', () => {
    it('is folded under how many were rejected until unfolded', async () => {
      await mount(REJECTED);
      await openCommit();
      const fold = getElement('.commit__fold');
      expect(fold.textContent).toBe(`▸ ✕ ${tc(1, 'commitRejected', { n: '1' })}`);
      expect(fold).toHaveAttribute('aria-expanded', 'false');
      fold.focus();
      fireEvent.click(fold);
      expect(getElement('.commit__note', card('rejected:r1')).textContent).toBe(NOTE);
      expect(fold).toHaveFocus();
    });

    it('a chip of it unfolds the rejected records at its card', async () => {
      await mount(REJECTED);
      await openCommit('open at r1');
      expect(inCard('rejected:r1', CardAction.Select)).toHaveFocus();
    });

    it('Remove asks first, then takes it out', async () => {
      const { http } = await mount(REJECTED, { [REMOVE]: ok(linked()) });
      await openCommit('open at r1');
      expect(inCard('rejected:r1', CardAction.Remove)).toHaveAccessibleName(t('rejectedRemove'));
      fireEvent.click(inCard('rejected:r1', CardAction.Remove));
      const question = getElement('.commit__confirm', card('rejected:r1'));
      expect(getElement('.commit__confirm-text', question).textContent).toBe(t('rejectedRemoveConfirm'));
      fireEvent.click(getElement(`[data-action="${CardAction.ConfirmRemove}"]`, question));
      await waitFor(() => expect(sentTo(http, REMOVE)).toEqual([{ record: 'r1' }]));
    });

    it('Edit closes the dialog and shows it in the transcript', async () => {
      await mount(REJECTED);
      await openCommit('open at r1');
      fireEvent.click(inCard('rejected:r1', CardAction.Edit));
      expect(queryElement('.dialog.commit')).toBeNull();
      expect(getElement('.probe__record').textContent).toBe(SHOWN_RECORD);
    });
  });

  describe('the book’s description', () => {
    it('shows what changed and Edit details opens the details form', async () => {
      const { http } = await mount(withChanges([describedChange()]));
      await openCommit();
      expect(card('description:').textContent).toContain(NEW_DESCRIPTION_TITLE);

      await act(async () => {
        fireEvent.click(inCard('description:', CardAction.EditDetails));
      });

      await waitFor(() => expect(sentTo(http, 'GET /api/books/a/details')).toHaveLength(1));
    });

    const withDetails = async () => {
      const mounted = await mountCommit(
        <>
          <CommitDialog />
          <DetailsDialog />
        </>,
        withChanges([describedChange()]),
        { 'PUT /api/books/a/details': ok({ version: 'v2' }) },
      );

      await openCommit();
      const button = inCard('description:', CardAction.EditDetails);
      button.focus();

      await act(async () => {
        fireEvent.click(button);
      });

      const form = await findElement('.dialog.details');
      await waitFor(() => expect(form.contains(document.activeElement)).toBe(true));

      return { ...mounted, form };
    };

    it('after Edit details is cancelled the focus is inside the commit dialog', async () => {
      const { form } = await withDetails();

      await act(async () => {
        fireEvent.click(getElement('.details__cancel', form));
      });

      const commit = getElement('.dialog.commit');
      await waitFor(() => expect(commit.contains(document.activeElement)).toBe(true));
    });

    it('after Edit details is saved the focus is inside the commit dialog', async () => {
      const { form, user } = await withDetails();
      await user.type(inputOf(DetailsField.File, form), '5');
      await user.click(getElement('.details__save', form));
      await waitFor(() => expect(allElements('.dialog')).toHaveLength(1));
      const commit = getElement('.dialog.commit');
      await waitFor(() => expect(commit.contains(document.activeElement)).toBe(true));
    });
  });
});
