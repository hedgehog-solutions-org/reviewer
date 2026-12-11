import { fireEvent, waitFor } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { HistoryProvider } from '@contexts/history';
import { DetailsField } from '@models/details/details-model';
import HistoryDialog from '@pages/review/components/history-dialog';
import DetailsDialog from '@pages/review/components/details-dialog';
import { details } from '../../../../support/book-details';
import { inputOf } from '../../../../support/details-fields';
import {
  allElements, findElement, getElement, queryElement,
} from '../../../../support/elements';
import { ok } from '../../../../support/fake-http';
import mountDetails from '../../../../support/mount-details';
import { linked } from '../../../../support/sync-views';
import { t } from '../../../../support/words';

const DESCRIPTION_HISTORY = 'GET /api/books/a/description/history';
const TITLE = details().header.title;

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

  const form = await findElement('.dialog.details');
  await waitFor(() => expect(inputOf(DetailsField.Title, form)).toHaveFocus());

  return { ...mounted, form };
};

const lineIn = (form: HTMLElement) => getElement<HTMLButtonElement>('.details__last', form);

describe('<DetailsDialog>', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => vi.restoreAllMocks());

  it('opens the history of the book\'s description over the form', async () => {
    const { form, http } = await opened();
    fireEvent.click(lineIn(form));
    const history = await findElement('.dialog.history');
    expect(getElement('.history__title', history).textContent).toBe(t('historyOfDescription'));
    expect(history).toHaveAccessibleName(t('historyOfDescription'));
    expect(allElements('.dialog')).toEqual([form, history]);
    expect(http.calls.filter((call) => `${call.method} ${call.path}` === DESCRIPTION_HISTORY)).toHaveLength(1);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  });

  it('Escape closes the history alone, and the focus goes back to the line', async () => {
    const { form } = await opened();
    fireEvent.click(lineIn(form));
    await findElement('.dialog.history');
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(queryElement('.dialog.history')).toBeNull();
    expect(getElement('.dialog.details')).toBe(form);
    expect(lineIn(form)).toHaveFocus();
  });

  it('the form keeps what was typed and asks nothing when the history closes', async () => {
    const { form, user } = await opened();
    await user.type(inputOf(DetailsField.Title, form), '!');
    fireEvent.click(lineIn(form));
    await findElement('.dialog.history');
    fireEvent.click(getElement('.history__close'));
    expect(inputOf(DetailsField.Title, form)).toHaveValue(`${TITLE}!`);
    expect(getElement('.details__discard', form)).not.toBeVisible();
  });
});
