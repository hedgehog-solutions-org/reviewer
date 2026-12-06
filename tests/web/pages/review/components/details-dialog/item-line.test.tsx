import {
  fireEvent, screen, waitFor, within,
} from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { HistoryProvider } from '@contexts/history';
import HistoryDialog from '@pages/review/components/history-dialog';
import DetailsDialog from '@pages/review/components/details-dialog';
import { ok } from '../../../../support/fake-http';
import mountDetails from '../../../../support/mount-details';
import { linked } from '../../../../support/sync-views';

const DESCRIPTION_HISTORY = 'GET /api/books/a/description/history';

const LINE = {
  at: '2026-11-27T10:00:00Z', action: 'changed', by: 'Ivan P.', email: 'ivan@example.org',
};

const VIEW = linked({ written: { records: {}, parts: {}, description: LINE } });

const opened = async () => {
  const mounted = await mountDetails(
    <HistoryProvider>
      <DetailsDialog />
      <HistoryDialog />
    </HistoryProvider>,
    { view: VIEW, routes: { [DESCRIPTION_HISTORY]: ok({ entries: [LINE] }) } },
  );

  const form = await screen.findByRole('dialog', { name: 'Book details' });
  await waitFor(() => expect(within(form).getAllByRole('textbox', { name: 'Title' })[0]).toHaveFocus());

  return { ...mounted, form };
};

const lineIn = (form: HTMLElement) => form.querySelector<HTMLButtonElement>('.details__last')!;

describe('the description\'s last line in the details form', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => vi.restoreAllMocks());

  it('opens the history of the book\'s description over the form', async () => {
    const { form, http } = await opened();
    fireEvent.click(lineIn(form));
    const history = await screen.findByRole('dialog', { name: 'History of the book’s description' });
    expect(Array.from(document.body.querySelectorAll('.dialog'))).toEqual([form, history]);
    expect(http.calls.filter((call) => `${call.method} ${call.path}` === DESCRIPTION_HISTORY)).toHaveLength(1);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  });

  it('Escape closes the history alone, and the focus goes back to the line', async () => {
    const { form } = await opened();
    fireEvent.click(lineIn(form));
    await screen.findByRole('dialog', { name: 'History of the book’s description' });
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'History of the book’s description' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Book details' })).toBe(form);
    expect(lineIn(form)).toHaveFocus();
  });

  it('the form keeps what was typed and asks nothing when the history closes', async () => {
    const { form, user } = await opened();
    const title = within(form).getAllByRole('textbox', { name: 'Title' })[0]!;
    await user.type(title, '!');
    fireEvent.click(lineIn(form));
    await screen.findByRole('dialog', { name: 'History of the book’s description' });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(title).toHaveValue('Тестова книга!');
    expect(form.querySelector('.details__discard')).not.toBeVisible();
  });
});
