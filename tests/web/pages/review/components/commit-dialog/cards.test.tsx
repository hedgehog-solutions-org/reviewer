import {
  act, fireEvent, screen, waitFor, within,
} from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import { ChangeKind, ChangeState, HeldCode } from '@domain/sync';
import type { SyncView } from '@typings/sync';
import DetailsDialog from '@pages/review/components/details-dialog';
import CommitDialog from '@pages/review/components/commit-dialog';
import {
  TWO_EDITS, conflict, describedChange, edited, withChanges,
} from '../../../../support/commit-views';
import { ok } from '../../../../support/fake-http';
import { mountCommit, openCommit, sentTo } from '../../../../support/mount-commit';
import { linked } from '../../../../support/sync-views';

const UNDO = 'POST /api/books/a/sync/undo';
const RESOLVE = 'POST /api/books/a/sync/resolve';
const SEND_AGAIN = 'POST /api/books/a/sync/send-again';
const REMOVE = 'POST /api/books/a/sync/remove';
const refused = (error: string): RawAnswer => ({ status: 422, payload: { code: 'bad', error } });
const REJECTED = linked({ rejected: [{ record: 'r1', title: 'Record r1', note: 'Wrong name' }] });

const SUGGESTION = withChanges([edited('r1', {
  state: ChangeState.Rejected, heldCode: HeldCode.RejectedSuggestion, held: 'rejected',
})]);

const mount = (view: SyncView, routes = {}) => mountCommit(<CommitDialog />, view, routes);
const card = (key: string) => document.querySelector<HTMLElement>(`[data-item="${key}"]`)!;
const inCard = (key: string, name: string | RegExp) => within(card(key)).getByRole('button', { name });

const atRecord = async (view: SyncView, routes = {}) => {
  const mounted = await mount(view, routes);
  await openCommit('open at r1');

  return mounted;
};

describe('the cards of the commit dialog', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('a change', () => {
    it('shows its record’s values before and now, only what changed until asked for all', async () => {
      await atRecord(TWO_EDITS);
      const diff = card('edit:r1').querySelector('.record-diff--pair')!;
      expect(within(diff as HTMLElement).getByText('Ivan Petrenko')).toBeInTheDocument();
      const all = inCard('edit:r1', 'Show all fields');
      expect(all).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(all);
      expect(inCard('edit:r1', 'Only what changed')).toHaveAttribute('aria-pressed', 'true');
    });

    it('Undo asks the server to put back what the repository has', async () => {
      const { http } = await atRecord(TWO_EDITS, { [UNDO]: ok(withChanges([edited('r2')])) });
      fireEvent.click(inCard('edit:r1', 'Undo'));
      await waitFor(() => expect(sentTo(http, UNDO)).toEqual([{ record: 'r1' }]));
    });

    it('an Undo refused says why on its card', async () => {
      await atRecord(TWO_EDITS, { [UNDO]: refused('not now') });
      fireEvent.click(inCard('edit:r1', 'Undo'));
      expect(await within(card('edit:r1')).findByRole('alert')).toHaveTextContent('Not now.');
    });

    it('its title shows its record in the transcript and closes the dialog', async () => {
      await atRecord(TWO_EDITS);
      fireEvent.click(inCard('edit:r1', 'Record r1'));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByText('record: r1')).toBeInTheDocument();
    });

    it('a change of a kind this version does not know is a plain card with no Undo', async () => {
      await atRecord(withChanges([edited('r1', { kind: 'split' })]));
      expect(card('split:r1')).toHaveTextContent('split');
      expect(within(card('split:r1')).queryByRole('button', { name: 'Undo' })).toBeNull();
    });

    it('a held change says why it is held', async () => {
      await atRecord(withChanges([edited('r1', { heldCode: HeldCode.TooLarge, held: 'big' })]));
      expect(card('edit:r1').querySelector('.commit__held')).toHaveTextContent(/^Not sent: /);
    });

    it('a status says what it was and what it is now', async () => {
      await mount(withChanges([{
        kind: ChangeKind.Status, part: 'p1', before: 'draft', after: 'done', state: ChangeState.Local, key: 'part:p1',
      }]));

      await openCommit();
      fireEvent.keyDown(screen.getByRole('listbox'), { key: 'End' });
      expect(card('status:p1').querySelector('.commit__status')).toHaveTextContent('→');
    });
  });

  it('two refusals of cards now gone, the same words, are each said at the top', async () => {
    const three = withChanges([edited('r1'), edited('r2'), edited('r3')]);
    const reads = [three, three, three, withChanges([edited('r3')])];

    await mount(three, {
      [UNDO]: refused('not now'),
      'GET /api/books/a/sync': () => ok(reads.shift() ?? withChanges([edited('r3')])),
    });

    await openCommit('open at r1');
    fireEvent.click(inCard('edit:r1', 'Undo'));
    await within(card('edit:r1')).findByRole('alert');
    fireEvent.click(screen.getByRole('option', { name: /Record r2/ }));
    fireEvent.click(inCard('edit:r2', 'Undo'));
    await waitFor(() => expect(document.querySelectorAll('.commit__error-line')).toHaveLength(2));

    expect(Array.from(document.querySelectorAll('.commit__error-line'), (line) => line.textContent))
      .toEqual(['Not now.', 'Not now.']);
  });

  describe('a rejected suggestion', () => {
    it('Send again asks first on the card, then sends it again', async () => {
      const { http } = await atRecord(SUGGESTION, { [SEND_AGAIN]: ok(SUGGESTION) });
      fireEvent.click(inCard('edit:r1', 'Send again'));
      const question = within(card('edit:r1')).getByRole('group');
      expect(question).toHaveTextContent('The earlier note stays with it.');
      expect(within(question).getByRole('button', { name: 'Send again' })).toHaveFocus();
      fireEvent.click(within(question).getByRole('button', { name: 'Send again' }));
      await waitFor(() => expect(sentTo(http, SEND_AGAIN)).toEqual([{ record: 'r1' }]));
    });

    it('Send again turned down gives the focus back to its button', async () => {
      await atRecord(SUGGESTION);
      fireEvent.click(inCard('edit:r1', 'Send again'));
      fireEvent.click(within(card('edit:r1')).getByRole('button', { name: 'Cancel' }));
      expect(within(card('edit:r1')).queryByRole('group')).toBeNull();
      expect(inCard('edit:r1', 'Send again')).toHaveFocus();
    });
  });

  describe('a conflict', () => {
    const CONFLICTED = withChanges([edited('r2')], { conflicts: [conflict('r1')] });

    it('shows both sides and Keep mine resolves it keeping this copy’s record', async () => {
      const { http } = await mount(CONFLICTED, { [RESOLVE]: ok(withChanges([edited('r2')])) });
      await openCommit();
      expect(screen.getByRole('heading', { name: /1 conflict/ })).toBeInTheDocument();
      expect(within(card('conflict:r1')).getByText('Theirs')).toBeInTheDocument();
      fireEvent.click(inCard('conflict:r1', 'Keep mine'));
      await waitFor(() => expect(sentTo(http, RESOLVE)).toEqual([{ record: 'r1', keep: 'mine' }]));
    });

    it('Take theirs resolves it taking the repository’s record', async () => {
      const { http } = await mount(CONFLICTED, { [RESOLVE]: ok(withChanges([edited('r2')])) });
      await openCommit();
      fireEvent.click(inCard('conflict:r1', 'Take theirs'));
      await waitFor(() => expect(sentTo(http, RESOLVE)).toEqual([{ record: 'r1', keep: 'theirs' }]));
    });

    it('a chip of a conflict focuses its card', async () => {
      await mount(CONFLICTED);
      await openCommit('open at r1');
      expect(inCard('conflict:r1', 'Record r1')).toHaveFocus();
    });

    it('a resolve refused says why on the conflict’s card', async () => {
      await mount(CONFLICTED, { [RESOLVE]: refused('not now') });
      await openCommit();
      fireEvent.click(inCard('conflict:r1', 'Keep mine'));
      expect(await within(card('conflict:r1')).findByRole('alert')).toHaveTextContent('Not now.');
    });
  });

  describe('a rejected record', () => {
    it('is folded under how many were rejected until unfolded', async () => {
      await mount(REJECTED);
      await openCommit();
      const fold = screen.getByRole('button', { name: /1 of your records was rejected/ });
      expect(fold).toHaveAttribute('aria-expanded', 'false');
      fold.focus();
      fireEvent.click(fold);
      expect(card('rejected:r1')).toHaveTextContent('Wrong name');
      expect(fold).toHaveFocus();
    });

    it('a chip of it unfolds the rejected records at its card', async () => {
      await mount(REJECTED);
      await openCommit('open at r1');
      expect(inCard('rejected:r1', 'Record r1')).toHaveFocus();
    });

    it('Remove asks first, then takes it out', async () => {
      const { http } = await mount(REJECTED, { [REMOVE]: ok(linked()) });
      await openCommit('open at r1');
      fireEvent.click(inCard('rejected:r1', 'Remove'));
      const question = within(card('rejected:r1')).getByRole('group');
      fireEvent.click(within(question).getByRole('button', { name: 'Remove' }));
      await waitFor(() => expect(sentTo(http, REMOVE)).toEqual([{ record: 'r1' }]));
    });

    it('Edit closes the dialog and shows it in the transcript', async () => {
      await mount(REJECTED);
      await openCommit('open at r1');
      fireEvent.click(inCard('rejected:r1', 'Edit'));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByText('record: r1')).toBeInTheDocument();
    });
  });

  describe('the book’s description', () => {
    it('shows what changed and Edit details opens the details form', async () => {
      const { http } = await mount(withChanges([describedChange()]));
      await openCommit();
      const described = card('description:');
      expect(described).toHaveTextContent('Births of 1946');

      await act(async () => {
        fireEvent.click(inCard('description:', 'Book details'));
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
      const button = inCard('description:', 'Book details');
      button.focus();

      await act(async () => {
        fireEvent.click(button);
      });

      const form = await screen.findByRole('dialog', { name: /details/i });
      await waitFor(() => expect(form.contains(document.activeElement)).toBe(true));

      return { ...mounted, form };
    };

    it('after Edit details is cancelled the focus is inside the commit dialog', async () => {
      const { form } = await withDetails();

      await act(async () => {
        fireEvent.click(within(form).getByRole('button', { name: 'Cancel' }));
      });

      const commit = screen.getByRole('dialog', { name: 'Push to Example Repository' });
      await waitFor(() => expect(commit.contains(document.activeElement)).toBe(true));
    });

    it('after Edit details is saved the focus is inside the commit dialog', async () => {
      const { form, user } = await withDetails();
      await user.type(within(form).getByRole('textbox', { name: 'File' }), '5');
      await user.click(within(form).getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1));
      const commit = screen.getByRole('dialog', { name: 'Push to Example Repository' });
      await waitFor(() => expect(commit.contains(document.activeElement)).toBe(true));
    });
  });
});
