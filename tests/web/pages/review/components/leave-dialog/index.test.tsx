import { fireEvent, waitFor } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import Transcript from '@pages/review/components/transcript';
import LeaveDialog from '@pages/review/components/leave-dialog';
import {
  findElement, getElement, queryElement,
} from '../../../../support/elements';
import mountReview, { BOOK_A_OPEN } from '../../../../support/mount-review';
import { press } from '../../../../support/review-probe';
import { t } from '../../../../support/words';

const REASON = 'Read-only.';
const REFUSED = { status: 403, payload: { error: REASON } };
const SAVED = 'Ivan Petrenko';
const TYPED = 'Ivan';
const BOOK_B_OPEN = 'book: b at 1';
const DISCARD = '.leave__discard';
const GO_BACK = '.leave__back';

const value = (container: Element) => getElement('.value[data-record="0"][data-key="fields.name"]', container);
const openBook = () => getElement('.review-probe__book').textContent;

const asked = async () => {
  const ui = (
    <>
      <Transcript />
      <LeaveDialog />
    </>
  );

  const mounted = await mountReview(ui, { routes: { 'PUT /api/books/a': REFUSED } });
  fireEvent.click(getElement('.part[data-part="p1"] .part__head', mounted.container));
  const typed = value(mounted.container);
  typed.focus();
  typed.replaceChildren(TYPED);
  press('choose b');
  await findElement('.dialog--leave');

  return { ...mounted, typed };
};

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('<LeaveDialog>', () => {
  it('leaving a book with a value the server refuses asks, saying why, and discarding the edit puts back the saved text and goes on to the other book', async () => {
    const { typed } = await asked();
    expect(getElement('.dialog__reason', getElement('.dialog--leave')).textContent).toBe(REASON);
    expect(getElement('.dialog--leave')).toHaveAccessibleName(t('leaveTitle'));
    expect(getElement(DISCARD)).toHaveClass('dialog__button', 'dialog__button--discard');
    expect(getElement(DISCARD)).toHaveAccessibleName(t('leaveDiscard'));
    expect(getElement(GO_BACK)).toHaveClass('dialog__button', 'dialog__button--primary');
    expect(getElement(GO_BACK)).toHaveAccessibleName(t('leaveStay'));
    fireEvent.click(getElement(DISCARD));
    await waitFor(() => expect(openBook()).toBe(BOOK_B_OPEN));
    expect(typed.textContent).toBe(SAVED);
    expect(queryElement('.dialog--leave')).toBeNull();
  });

  it('going back keeps the typed text in the value, with the focus, and stays in the book', async () => {
    const { typed } = await asked();
    fireEvent.click(getElement(GO_BACK));
    expect(queryElement('.dialog--leave')).toBeNull();
    expect(typed.textContent).toBe(TYPED);
    expect(document.activeElement).toBe(typed);
    expect(openBook()).toBe(BOOK_A_OPEN);
  });

  it('Escape goes back', async () => {
    const { typed } = await asked();
    fireEvent.keyDown(typed, { key: 'Escape' });
    expect(queryElement('.dialog--leave')).toBeNull();
    expect(typed.textContent).toBe(TYPED);
    expect(openBook()).toBe(BOOK_A_OPEN);
  });

  it('while it asks, a press on it leaves the focus in the value and no key typed reaches the value', async () => {
    const { typed } = await asked();
    expect(fireEvent.mouseDown(getElement(GO_BACK))).toBe(false);
    expect(fireEvent.keyDown(typed, { key: 'a' })).toBe(false);
    fireEvent.click(getElement(GO_BACK));
  });
});
