import {
  act, screen, waitFor, within,
} from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import dialogStack from '@hooks/dialog-stack';
import DetailsDialog from '@pages/review/components/details-dialog';
import { details, onDisk } from '../../../../support/book-details';
import deferred from '../../../../support/deferred';
import { ok } from '../../../../support/fake-http';
import mountDetails, {
  type DetailsMount, READ, SAVE, dialog, sent,
} from '../../../../support/mount-details';
import { linked } from '../../../../support/sync-views';

const mount = (options: DetailsMount = {}) => mountDetails(<DetailsDialog />, options);
const field = (name: string) => within(dialog()).getAllByRole('textbox', { name })[0] as HTMLElement;
const button = (name: string) => within(dialog()).getByRole('button', { name });

const opened = async (options: DetailsMount = {}) => {
  const mounted = await mount(options);
  await waitFor(() => expect(field('Title')).toHaveFocus());

  return mounted;
};

const conflict: RawAnswer = { status: 409, payload: { error: 'book file changed on disk' } };

describe('the book-details form', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('opening', () => {
    it('shows the book\'s details, the focus on its title', async () => {
      await opened();
      expect(screen.getByRole('dialog', { name: 'Book details' })).toBeInTheDocument();
      expect(field('Title')).toHaveValue('Тестова книга');
      expect(field('Fonds')).toHaveValue('Р-6508');
      expect(field('Languages (the main one first)')).toHaveValue('uk, ru');
    });

    it('says Loading over the shape of its fields, and shows no field, while the details are being read', async () => {
      const late = deferred<RawAnswer>();
      await mount({ routes: { [READ]: () => late.promise } });
      expect(within(dialog()).getByRole('status')).toHaveTextContent('Loading…');
      expect(within(dialog()).getByRole('status')).toHaveClass('skeleton', 'details__skeleton');
      expect(within(dialog()).getByRole('status').closest('[aria-busy="true"]')).toBeNull();
      expect(within(dialog()).queryByRole('textbox')).toBeNull();
      expect(button('Save')).toBeDisabled();
      late.resolve(ok(details()));
      await waitFor(() => expect(field('Title')).toHaveFocus());
      expect(within(dialog()).queryByRole('status')).toBeNull();
    });

    it('shows the keys the form never writes as text', async () => {
      await opened();
      expect(within(dialog()).getByText('id b1 · spec 1.0 · created 2026-11-20 · updated 2026-11-21')).toBeInTheDocument();
    });

    it('says before publishing that the details are checked, with Continue offered at once', async () => {
      await opened({ opener: 'publish' });
      expect(screen.getByRole('dialog', { name: 'Check the book’s details before publishing' })).toBeInTheDocument();
      expect(button('Continue')).toBeEnabled();
    });

    it('offers Save once something is changed', async () => {
      const { user } = await opened();
      expect(button('Save')).toBeDisabled();
      await user.type(field('File'), '5');
      expect(button('Save')).toBeEnabled();
    });
  });

  describe('what the form says of the values', () => {
    it('says a problem beside the field typed into, which is marked so', async () => {
      const { user } = await opened();
      await user.clear(field('Title'));
      const title = field('Title').closest('.details__field');
      expect(title).toHaveClass('details__field--invalid');
      expect(within(title as HTMLElement).getByRole('alert')).toHaveTextContent('Required');
      expect(field('Title')).toHaveAttribute('aria-invalid', 'true');
    });

    it('a year that is not a whole number cannot be saved', async () => {
      const { user, http } = await opened();
      await user.clear(field('From (year)'));
      await user.type(field('From (year)'), 'abc');
      await user.click(field('File'));
      await user.click(button('Save'));
      expect(within(dialog()).getByText('Not saved: correct what is marked.')).toBeVisible();
      expect(field('From (year)')).toHaveFocus();
      expect(sent(http)).toEqual([]);
    });

    it('Enter in a field saves the details', async () => {
      const { user, http } = await opened({ routes: { [SAVE]: ok({ version: 'v2' }) } });
      await user.type(field('File'), '5{Enter}');
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(sent(http)).toHaveLength(1);
    });

    it('says a refusal of the validator beside what it names, the rest at the top', async () => {
      const refusal = { error: 'invalid', problems: ['place: too odd', 'something else'] };
      const { user } = await opened({ routes: { [SAVE]: { status: 422, payload: refusal } } });
      await user.type(field('File'), '5');
      await user.click(button('Save'));
      await within(dialog()).findByText('Not saved: the book would not pass the validator.');
      const place = field('Place').closest('.details__field') as HTMLElement;
      expect(within(place).getByRole('alert')).toHaveTextContent('place: too odd');
      expect(dialog().querySelector('.details__problems')).toHaveTextContent('something else');
      expect(field('Place')).toHaveFocus();
    });
  });

  describe('saving', () => {
    it('nothing can be typed or cancelled while the details are being saved', async () => {
      const late = deferred<RawAnswer>();
      const { user } = await opened({ routes: { [SAVE]: () => late.promise } });
      await user.type(field('File'), '5');
      await user.click(button('Save'));
      const saving = await within(dialog()).findByRole('button', { name: 'Saving…' });
      expect(saving).toBeDisabled();
      expect(saving.querySelector('.spinner')).toHaveAttribute('aria-hidden', 'true');
      expect(button('Cancel')).toBeDisabled();
      expect(dialog().querySelector('.details__body')).toHaveAttribute('inert');
      expect(button('Add an author')).toBeDisabled();
      late.resolve(ok({ version: 'v2' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('a file changed on disk offers Reload, focused, which keeps what was typed', async () => {
      let reads = 0;

      const { user, http } = await opened({
        routes: {
          [SAVE]: conflict,
          [READ]: () => {
            reads += 1;

            return ok(reads === 1 ? details() : onDisk({ title: 'Інша' }));
          },
        },
      });

      await user.clear(field('Title'));
      await user.type(field('Title'), 'Нова');
      await user.click(button('Save'));
      await waitFor(() => expect(button('Reload')).toHaveFocus());
      expect(button('Save')).toBeDisabled();
      await user.click(button('Reload'));
      await waitFor(() => expect(field('Title')).toHaveFocus());
      expect(field('Title')).toHaveValue('Нова');
      const title = field('Title').closest('.details__field') as HTMLElement;
      expect(within(title).getByText('Changed on disk too: the file has “Інша”')).toBeVisible();
      expect(dialog().querySelector('.details__top')).toHaveClass('details__top--notice');
      expect(http.calls.filter((call) => `${call.method} ${call.path}` === READ)).toHaveLength(2);
    });
  });

  describe('leaving', () => {
    it('Escape closes the form at once when nothing was changed', async () => {
      const { user } = await opened();
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('Escape with changes asks to discard them, and Escape again keeps editing where it was', async () => {
      const { user } = await opened();
      await user.type(field('File'), '5');
      await user.keyboard('{Escape}');
      expect(within(dialog()).getByText('Discard the changes?')).toBeVisible();
      expect(button('Keep editing')).toHaveFocus();
      expect(within(dialog()).queryByRole('button', { name: 'Save' })).toBeNull();
      await user.keyboard('{Escape}');
      expect(within(dialog()).getByText('Discard the changes?')).not.toBeVisible();
      expect(field('File')).toHaveFocus();
    });

    it('Cancel with changes asks too, and Discard closes the form unsaved', async () => {
      const { user, http } = await opened();
      await user.type(field('File'), '5');
      await user.click(button('Cancel'));
      await user.click(button('Discard'));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(sent(http)).toEqual([]);
    });

    it('leaving the page with changes closes the form without asking, as cancelled', async () => {
      const { user, http } = await opened();
      await user.type(field('File'), '5');
      act(() => dialogStack.cancelAll());
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(sent(http)).toEqual([]);
    });

    it('Keep editing goes back to the form', async () => {
      const { user } = await opened();
      await user.type(field('File'), '5');
      await user.click(button('Cancel'));
      await user.click(button('Keep editing'));
      expect(within(dialog()).getByText('Discard the changes?')).not.toBeVisible();
      expect(button('Save')).toBeVisible();
    });
  });

  describe('the parts and the scan source', () => {
    it('a part\'s place shows the book\'s place when it has none', async () => {
      await opened();
      const births = dialog().querySelector('[data-part="births"]') as HTMLElement;
      expect(within(births).getByRole('textbox', { name: 'Place' })).toHaveAttribute('placeholder', 'Домоткань');
      expect(within(births).getByText('Fields: Ім’я')).toBeInTheDocument();
    });

    it('keeps the scan source under More, open when the book has one', async () => {
      await opened({
        read: details({ header: { ...details().header, scanSource: { name: 'FS' } } }),
      });

      const more = dialog().querySelector('.details__more') as HTMLElement;
      expect(more).toHaveAttribute('open');
      expect(within(more).getByRole('textbox', { name: 'Name' })).toHaveValue('FS');
    });

    it('opens More to show what was refused there', async () => {
      const refusal = { error: 'invalid', problems: ['scanSource: bad'] };
      const { user } = await opened({ routes: { [SAVE]: { status: 422, payload: refusal } } });
      expect(dialog().querySelector('.details__more')).not.toHaveAttribute('open');
      await user.type(field('File'), '5');
      await user.click(button('Save'));
      await within(dialog()).findByText('scanSource: bad');
      expect(dialog().querySelector('.details__more')).toHaveAttribute('open');
    });
  });

  describe('the description\'s last line', () => {
    const view = linked({
      written: {
        records: {},
        parts: {},
        description: {
          at: '2026-11-27T10:00:00Z', action: 'changed', by: 'Ivan P.', email: 'ivan@example.org',
        },
      },
      changedHere: { records: [], parts: [], description: true },
    });

    it('is shown under the title of a book of a repository, in the colour of a change made here', async () => {
      await opened({ view });
      const line = dialog().querySelector('.details__written') as HTMLElement;
      expect(line).toBeVisible();
      expect(line).toHaveClass('details__written--changed');
      expect(within(line).getByText(/Ivan P\./)).toBeInTheDocument();
    });

    it('is not shown before publishing', async () => {
      await opened({ view, opener: 'publish' });
      expect(dialog().querySelector('.details__written')).not.toBeVisible();
    });
  });
});
