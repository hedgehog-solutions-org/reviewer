import { fireEvent, screen } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import Transcript from '@pages/review/components/transcript';
import LeaveDialog from '@pages/review/components/leave-dialog';
import mountReview from '../../../../support/mount-review';
import { press } from '../../../../support/review-probe';

const REFUSED = { status: 403, payload: { error: 'Read-only.' } };

const value = (container: Element) => (
  container.querySelector<HTMLElement>('.value[data-record="0"][data-key="fields.name"]')!
);

const asked = async () => {
  const ui = (
    <>
      <Transcript />
      <LeaveDialog />
    </>
  );

  const mounted = await mountReview(ui, { routes: { 'PUT /api/books/a': REFUSED } });
  fireEvent.click(mounted.container.querySelector('.part[data-part="p1"] .part__head')!);
  const typed = value(mounted.container);
  typed.focus();
  typed.replaceChildren('Ivan');
  press('choose b');
  await screen.findByRole('dialog', { name: 'This edit could not be saved' });

  return { ...mounted, typed };
};

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the leave dialog', () => {
  it('leaving a book with a value the server refuses asks to discard the edit or go back, saying why', async () => {
    await asked();
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveClass('dialog', 'dialog--leave');
    expect(dialog.querySelector('.dialog__reason')).toHaveTextContent('Read-only.');

    expect(screen.getByRole('button', { name: 'Discard the edit and continue' }))
      .toHaveClass('dialog__button', 'dialog__button--discard');

    expect(screen.getByRole('button', { name: 'Go back' }))
      .toHaveClass('dialog__button', 'dialog__button--primary');
  });

  it('discarding the edit puts back the saved text and goes on to the other book', async () => {
    const { typed } = await asked();
    fireEvent.click(screen.getByRole('button', { name: 'Discard the edit and continue' }));
    expect(await screen.findByText('book: b at 1')).toBeInTheDocument();
    expect(typed).toHaveTextContent('Ivan Petrenko');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('going back keeps the typed text in the value, with the focus, and stays in the book', async () => {
    const { typed } = await asked();
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(typed).toHaveTextContent('Ivan');
    expect(typed).not.toHaveTextContent('Petrenko');
    expect(document.activeElement).toBe(typed);
    expect(screen.getByText('book: a at 0')).toBeInTheDocument();
  });

  it('Escape goes back', async () => {
    const { typed } = await asked();
    fireEvent.keyDown(typed, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(typed).toHaveTextContent('Ivan');
    expect(screen.getByText('book: a at 0')).toBeInTheDocument();
  });

  it('a press on the dialog leaves the focus in the value', async () => {
    await asked();
    expect(fireEvent.mouseDown(screen.getByRole('button', { name: 'Go back' }))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
  });

  it('no key typed while it asks reaches the value', async () => {
    const { typed } = await asked();
    expect(fireEvent.keyDown(typed, { key: 'a' })).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
  });
});
