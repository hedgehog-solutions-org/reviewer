import { describe, expect, it } from 'vitest';
import BookDocument from '@domain/book';
import { PartTick } from '@models/commit/commit-selection';
import { RowPlace } from '@contexts/commit/commit-context';
import CommitChoices from '@contexts/commit/commit-choices';
import commitSheet from '@contexts/commit/commit-sheet';
import {
  TWO_EDITS, conflict, describedChange, edited, heldChange, statusChange, withChanges,
} from '../../support/commit-views';
import { registers } from '../../support/registers';
import { linked } from '../../support/sync-views';

const { parts } = new BookDocument(registers());
const PART_TITLE = 'Births';
const REFUSAL = 'Refused.';
const REPOSITORY_NAME = 'Example Repository';

const choicesOf = (view = TWO_EDITS, loaded = true): CommitChoices => {
  const choices = new CommitChoices('a');
  choices.see(view, parts);
  choices.loaded = loaded;

  return choices;
};

describe('commitSheet()', () => {
  it('the rows are the description, then each part’s head, its records and its status', () => {
    const sheet = commitSheet(choicesOf(withChanges([
      edited('r1'), statusChange('p1'), describedChange(), edited('r3'),
    ])), false);

    expect(sheet.rows.map((row) => [row.id, row.place])).toEqual([
      ['description', RowPlace.Description],
      ['head:p1', RowPlace.Part],
      ['record:r1', RowPlace.Record],
      ['part:p1', RowPlace.Status],
      ['head:p2', RowPlace.Part],
      ['record:r3', RowPlace.Record],
    ]);
  });

  it('a part’s head counts its changes and says whether all, some or none are ticked', () => {
    const choices = choicesOf();
    choices.tick('record:r1');
    const head = commitSheet(choices, false).rows[0];
    expect(head).toMatchObject({ count: 2, partTick: PartTick.Some, partTitle: PART_TITLE });
  });

  it('a held change cannot be ticked', () => {
    const row = commitSheet(choicesOf(withChanges([heldChange('r1')])), false).rows[1];
    expect(row).toMatchObject({ tickable: false, ticked: false });
  });

  it('a status waits for every changed record of its part to be ticked', () => {
    const choices = choicesOf(withChanges([edited('r1'), statusChange('p1')]));
    choices.tick('record:r1');
    const status = commitSheet(choices, false).rows.find((row) => row.id === 'part:p1');
    expect(status).toMatchObject({ tickable: false, waitsForRecords: true });
  });

  it('Push counts the ticked changes', () => {
    const sheet = commitSheet(choicesOf(), false);
    expect(sheet).toMatchObject({ count: 2, pushable: true });
  });

  it('nothing ticked disables Push', () => {
    const choices = choicesOf();
    choices.tick('head:p1');
    expect(commitSheet(choices, false)).toMatchObject({ count: 0, pushable: false });
  });

  it('suggestions to withdraw are enough to push', () => {
    const sheet = commitSheet(choicesOf(linked({ withdrawals: 2 })), false);
    expect(sheet).toMatchObject({ count: 0, withdrawals: 2, pushable: true });
  });

  it('a conflict standing disables Push', () => {
    const sheet = commitSheet(choicesOf(withChanges([edited('r2')], { conflicts: [conflict('r1')] })), false);
    expect(sheet).toMatchObject({ conflicted: true, pushable: false });
  });

  it('Push waits for the changes asked on opening', () => {
    expect(commitSheet(choicesOf(TWO_EDITS, false), false).pushable).toBe(false);
  });

  it('every button waits while an action runs', () => {
    const sheet = commitSheet(choicesOf(), true);
    expect(sheet.busy).toBe(true);
    expect(sheet.pushable).toBe(false);
    expect(sheet.cards['edit:r1']?.busy).toBe(true);
  });

  it('a refusal whose card is gone is said at the top', () => {
    const choices = choicesOf();
    choices.cards.fail('edit:r9', REFUSAL);
    expect(commitSheet(choices, false).orphans).toEqual([{ key: 'edit:r9', message: REFUSAL }]);
  });

  it('the title names the repository last known while no view is there', () => {
    const choices = choicesOf();
    choices.see(null, parts);
    expect(commitSheet(choices, false).repository).toBe(REPOSITORY_NAME);
  });
});
