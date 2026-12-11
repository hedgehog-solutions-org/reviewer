import { describe, expect, it } from 'vitest';
import BookDocument from '@domain/book';
import { ChangeState } from '@domain/sync';
import { CommitFocus } from '@contexts/commit/commit-context';
import CommitChoices from '@contexts/commit/commit-choices';
import {
  TWO_EDITS, conflict, edited, statusChange, withChanges,
} from '../../support/commit-views';
import { registers } from '../../support/registers';
import { linked } from '../../support/sync-views';

const { parts } = new BookDocument(registers());

const TITLE = 'Record r1';
const NOTE = 'No';

const seen = (view = TWO_EDITS): CommitChoices => {
  const choices = new CommitChoices('a');
  choices.see(view, parts);

  return choices;
};

describe('CommitChoices', () => {
  it('the first row is selected when the changes are first shown', () => {
    expect(seen().selected).toBe('head:p1');
  });

  it('every change that can be sent is ticked at first', () => {
    expect(seen().selection?.keys).toEqual(['record:r1', 'record:r2']);
  });

  it('what was unticked stays unticked when a new view of the changes arrives', () => {
    const choices = seen();
    choices.tick('record:r1');
    choices.see(withChanges([edited('r1'), edited('r2'), edited('r3')]), parts);
    expect(choices.selection?.keys).toEqual(['record:r2', 'record:r3']);
  });

  it('the row selected stays selected when a new view of the changes arrives', () => {
    const choices = seen();
    choices.select('record:r2');
    choices.see(withChanges([edited('r1'), edited('r2'), edited('r3')]), parts);
    expect(choices.selected).toBe('record:r2');
  });

  it('when the selected row goes, the one after it is selected', () => {
    const choices = seen();
    choices.select('record:r1');
    choices.see(withChanges([edited('r2')]), parts);
    expect(choices.selected).toBe('record:r2');
  });

  it('a part’s row ticks or unticks every change of the part at once', () => {
    const choices = seen();
    choices.tick('head:p1');
    expect(choices.selection?.keys).toEqual([]);
    choices.tick('head:p1');
    expect(choices.selection?.keys).toEqual(['record:r1', 'record:r2']);
  });

  it('selecting a row brings the focus back to the list', () => {
    const choices = seen();
    choices.select('record:r2');
    expect(choices.focus.target).toBe(CommitFocus.Home);
  });

  it('pointing at a listed change selects its row', () => {
    const choices = seen();
    choices.reveal({ record: 'r2' });
    expect(choices.selected).toBe('record:r2');
    expect(choices.focus.target).toBe(CommitFocus.Home);
  });

  it('pointing at a part’s status selects its row', () => {
    const choices = seen(withChanges([edited('r1'), statusChange('p1')]));
    choices.reveal({ part: 'p1' });
    expect(choices.selected).toBe('part:p1');
  });

  it('pointing at a conflict focuses its card', () => {
    const choices = seen(linked({ conflicts: [conflict('r1')] }));
    choices.reveal({ record: 'r1' });
    expect(choices.focus).toMatchObject({ target: CommitFocus.Card, key: 'conflict:r1' });
  });

  it('pointing at a rejected record unfolds the rejected records and focuses its card', () => {
    const choices = seen(linked({ rejected: [{ record: 'r1', title: TITLE, note: NOTE }] }));
    choices.reveal({ record: 'r1' });
    expect(choices.rejectedOpen).toBe(true);
    expect(choices.focus).toMatchObject({ target: CommitFocus.Card, key: 'rejected:r1' });
  });

  it('pointing at what has no change here changes nothing', () => {
    const choices = seen();
    choices.reveal({ record: 'r3' });
    expect(choices.selected).toBe('head:p1');
    expect(choices.focus.target).toBe(CommitFocus.None);
  });

  it('a card is found by its key among the conflicts, the rejected records and the changes', () => {
    const choices = seen(withChanges([edited('r2', { state: ChangeState.Local })], {
      conflicts: [conflict('r1')],
    }));

    expect(choices.item('conflict:r1')).toMatchObject({ record: 'r1' });
    expect(choices.item('edit:r2')).toMatchObject({ key: 'edit:r2' });
    expect(choices.item('edit:r9')).toBeUndefined();
  });
});
