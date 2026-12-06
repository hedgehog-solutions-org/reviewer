import { describe, expect, it } from 'vitest';

import CommitDialogState from '@models/commit/commit-dialog-state';

describe('CommitDialogState', () => {
  it('one action at a time for the whole dialog: every card waits while one runs', () => {
    const state = new CommitDialogState();
    expect(state.begin('edit:r1', false)).toBe(true);
    expect(state.actingKey).toBe('edit:r1');
    expect(state.card('edit:r1', false).busy).toBe(true);
    expect(state.card('add:r2', false).busy).toBe(true);
    expect(state.begin('add:r2', false)).toBe(false);
    expect(state.actingKey).toBe('edit:r1');
    state.end();
    expect(state.card('add:r2', false).busy).toBe(false);
    expect(state.begin('add:r2', false)).toBe(true);
  });

  it('no action from the dialog while the bar’s pull, push or publication runs', () => {
    const state = new CommitDialogState();
    expect(state.card('edit:r1', true).busy).toBe(true);
    expect(state.begin('edit:r1', true)).toBe(false);
    expect(state.actingKey).toBeNull();
  });

  it('closing the dialog forgets its errors and unfolded cards, never the action running', () => {
    const state = new CommitDialogState();
    state.toggle('edit:r1');
    state.fail('add:r2', 'There is no change to undo there.');
    expect(state.begin('edit:r1', false)).toBe(true);
    state.closed();
    expect(state.card('edit:r1', false).expanded).toBe(false);
    expect(state.card('add:r2', false).error).toBeNull();
    expect(state.begin('add:r2', false)).toBe(false);
    expect(state.actingKey).toBe('edit:r1');
  });

  it('an action asked again clears its card’s error; a toggle folds and unfolds', () => {
    const state = new CommitDialogState();
    state.fail('edit:r1', 'No.');
    expect(state.card('edit:r1', false).error).toBe('No.');
    expect(state.begin('edit:r1', false)).toBe(true);
    expect(state.card('edit:r1', false).error).toBeNull();
    state.toggle('edit:r1');
    expect(state.card('edit:r1', false).expanded).toBe(true);
    state.toggle('edit:r1');
    expect(state.card('edit:r1', false).expanded).toBe(false);
  });

  it('an error whose card is gone is shown at the dialog’s top', () => {
    const state = new CommitDialogState();
    state.fail('edit:r1', 'One.');
    state.fail('add:r2', 'Two.');
    expect(state.orphans(['edit:r1', 'remove:r3'])).toEqual([{ key: 'add:r2', message: 'Two.' }]);
    expect(state.orphans(['edit:r1', 'add:r2'])).toEqual([]);
  });

  it('two cards gone with the same refusal are each said, by their own key', () => {
    const state = new CommitDialogState();
    state.fail('edit:r1', 'Not now.');
    state.fail('edit:r2', 'Not now.');

    expect(state.orphans([])).toEqual([
      { key: 'edit:r1', message: 'Not now.' }, { key: 'edit:r2', message: 'Not now.' },
    ]);
  });

  it('Send again asks once, on its card; an action or closing the dialog forgets the question', () => {
    const state = new CommitDialogState();
    expect(state.card('rejected:r1', false).confirming).toBe(false);
    state.confirm('rejected:r1');
    expect(state.card('rejected:r1', false).confirming).toBe(true);
    expect(state.card('edit:r2', false).confirming).toBe(false);
    state.cancel('rejected:r1');
    expect(state.card('rejected:r1', false).confirming).toBe(false);
    state.confirm('rejected:r1');
    expect(state.begin('rejected:r1', false)).toBe(true);
    expect(state.card('rejected:r1', false).confirming).toBe(false);
    state.end();
    state.confirm('rejected:r1');
    state.closed();
    expect(state.card('rejected:r1', false).confirming).toBe(false);
  });

  it('Remove asks too, apart from Send again: one question at a time', () => {
    const state = new CommitDialogState();
    state.confirm('rejected:r1', true);
    expect([state.card('rejected:r1', false).removing, state.card('rejected:r1', false).confirming]).toEqual([true, false]);
    state.confirm('rejected:r1');
    expect([state.card('rejected:r1', false).removing, state.card('rejected:r1', false).confirming]).toEqual([false, true]);
    state.confirm('rejected:r2', true);
    expect(state.card('rejected:r1', false).confirming).toBe(false);
    state.cancel('rejected:r2');
    expect(state.card('rejected:r2', false).removing).toBe(false);
  });

  it('cancelling the question of another card leaves the asking card asking', () => {
    const state = new CommitDialogState();
    state.confirm('rejected:r1');
    state.cancel('rejected:r2');
    expect(state.card('rejected:r1', false).confirming).toBe(true);
  });

  it('asking again on a card clears its earlier refusal', () => {
    const state = new CommitDialogState();
    state.fail('rejected:r1', 'No.');
    state.confirm('rejected:r1');
    expect(state.card('rejected:r1', false).error).toBeNull();
  });
});
