import { describe, expect, it } from 'vitest';

import { ChangeKind, ChangeState, HeldCode } from '@domain/sync';
import type { Change } from '@typings/sync';
import CommitSelection, { PartTick } from '@models/commit/commit-selection';

const record = (kind: ChangeKind | string, id: string, more: Partial<Change> = {}): Change => ({
  kind, record: id, part: 'births', title: id, state: ChangeState.Local, key: `record:${id}`, ...more,
});

const status: Change = {
  kind: ChangeKind.Status, part: 'births', title: 'Births', state: ChangeState.Local, key: 'part:births',
};

const description: Change = {
  kind: ChangeKind.Description, before: {}, after: { title: 'x' }, state: ChangeState.Local, key: 'description',
};

const CHANGES: readonly Change[] = [
  record(ChangeKind.Edit, 'r1'),
  record(ChangeKind.Add, 'n1'),
  status,
  description,
  record(ChangeKind.Edit, 'r9', { heldCode: HeldCode.Behind }),
];

describe('CommitSelection', () => {
  it('at first everything sendable is ticked, in the changes’ order; a held change is not and cannot be', () => {
    const selection = new CommitSelection(CHANGES);
    expect(selection.keys).toEqual(['record:r1', 'record:n1', 'part:births', 'description']);
    expect(selection.count).toBe(4);
    expect(selection.isTicked('record:r9')).toBe(false);
    expect(selection.canTick('record:r9')).toBe(false);
    selection.toggle('record:r9');
    expect(selection.isTicked('record:r9')).toBe(false);
  });

  it('unticking a record unticks its part’s status, which cannot be ticked until the record is again', () => {
    const selection = new CommitSelection(CHANGES);
    selection.toggle('record:r1');
    expect(selection.isTicked('record:r1')).toBe(false);
    expect(selection.isTicked('part:births')).toBe(false);
    expect(selection.canTick('part:births')).toBe(false);
    selection.toggle('part:births');
    expect(selection.isTicked('part:births')).toBe(false);
    expect(selection.keys).toEqual(['record:n1', 'description']);
    selection.toggle('record:r1');
    expect(selection.canTick('part:births')).toBe(true);
    expect(selection.isTicked('part:births')).toBe(false);
    selection.toggle('part:births');
    expect(selection.keys).toEqual(['record:r1', 'record:n1', 'part:births', 'description']);
  });

  it('a status that waits for its records says so; a held change or a waiting one does not wait', () => {
    const selection = new CommitSelection([
      ...CHANGES,
      record(ChangeKind.Edit, 'r2', { state: ChangeState.Waiting }),
    ]);

    expect(selection.waitsForRecords('part:births')).toBe(false);
    selection.toggle('record:n1');
    expect(selection.waitsForRecords('part:births')).toBe(true);
    expect(selection.waitsForRecords('record:r9')).toBe(false);
    expect(selection.waitsForRecords('record:r2')).toBe(false);
    expect(selection.waitsForRecords('record:n1')).toBe(false);
  });

  it('a held change never holds its part’s status back', () => {
    const selection = new CommitSelection(CHANGES);
    expect(selection.canTick('part:births')).toBe(true);
    expect(selection.isTicked('part:births')).toBe(true);
  });

  it('a part’s tick: from all it clears its records and status, from none or some it ticks them all', () => {
    const selection = new CommitSelection(CHANGES);
    expect(selection.partState('births')).toBe(PartTick.All);
    selection.togglePart('births');
    expect(selection.partState('births')).toBe(PartTick.None);
    expect(selection.keys).toEqual(['description']);
    selection.togglePart('births');
    expect(selection.partState('births')).toBe(PartTick.All);
    selection.toggle('record:n1');
    expect(selection.partState('births')).toBe(PartTick.Some);
    selection.togglePart('births');
    expect(selection.partState('births')).toBe(PartTick.All);
    expect(selection.keys).toEqual(['record:r1', 'record:n1', 'part:births', 'description']);
    expect(selection.partState('deaths')).toBe(PartTick.None);
  });

  it('a part’s tick can be used only when the part has a change a push can send', () => {
    const selection = new CommitSelection([
      ...CHANGES,
      record(ChangeKind.Edit, 'r4', { part: 'deaths', heldCode: HeldCode.Behind }),
    ]);

    expect(selection.canTickPart('births')).toBe(true);
    expect(selection.canTickPart('deaths')).toBe(false);
    expect(selection.canTickPart('marriages')).toBe(false);
  });

  it('a waiting change (sent already) is never sent', () => {
    const waiting = record(ChangeKind.Edit, 'r2', { state: ChangeState.Waiting });
    const selection = new CommitSelection([...CHANGES, waiting]);
    expect(selection.keys.includes('record:r2')).toBe(false);
    expect(selection.canTick('record:r2')).toBe(false);
  });

  it('a record edited and moved is one choice; rejected and outdated changes go again', () => {
    const selection = new CommitSelection([
      record(ChangeKind.Edit, 'r1'),
      record(ChangeKind.Moved, 'r1'),
      record(ChangeKind.Edit, 'r2', { state: ChangeState.Rejected }),
      record(ChangeKind.Edit, 'r3', { state: ChangeState.Outdated }),
      record(ChangeKind.Edit, 'r4', { held: 'a reason of a newer server' }),
    ]);

    expect(selection.keys).toEqual(['record:r1', 'record:r2', 'record:r3']);
    selection.toggle('record:r1');
    expect(selection.keys).toEqual(['record:r2', 'record:r3']);
  });

  it('a record of another part does not hold a status back', () => {
    const selection = new CommitSelection([
      record(ChangeKind.Edit, 'r5', { part: 'deaths' }),
      status,
    ]);

    selection.toggle('record:r5');
    expect(selection.canTick('part:births')).toBe(true);
    expect(selection.keys).toEqual(['part:births']);
  });

  it('drawn again from a new view: what was unticked stays so, what is gone drops out, what is new is ticked', () => {
    const selection = new CommitSelection(CHANGES);
    selection.toggle('record:n1');

    const after = selection.next([
      record(ChangeKind.Add, 'n1'),
      status,
      record(ChangeKind.Edit, 'r7'),
    ]);

    expect(after.keys).toEqual(['record:r7']);
    expect(after.isTicked('record:n1')).toBe(false);
    expect(after.isTicked('part:births')).toBe(false);
    expect(after.canTick('part:births')).toBe(false);
    after.toggle('record:n1');
    after.toggle('part:births');
    expect(after.keys).toEqual(['record:n1', 'part:births', 'record:r7']);
  });

  it('a change in a state this version does not know is never ticked, and cannot be', () => {
    const selection = new CommitSelection([
      record(ChangeKind.Edit, 'r1'),
      record(ChangeKind.Edit, 'r2', { state: 'parked' }),
    ]);

    expect(selection.keys).toEqual(['record:r1']);
    expect(selection.canTick('record:r2')).toBe(false);
  });

  it('a change held for a reason a server gave without a code is not ticked', () => {
    const selection = new CommitSelection([
      record(ChangeKind.Edit, 'r1', { held: 'a reason of a newer server' }),
    ]);

    expect(selection.isTicked('record:r1')).toBe(false);
    expect(selection.canTick('record:r1')).toBe(false);
  });

  it('a change held for a code this version does not know is not ticked', () => {
    const selection = new CommitSelection([record(ChangeKind.Edit, 'r1', { heldCode: 'later' })]);
    expect(selection.isTicked('record:r1')).toBe(false);
  });

  it('the description is ticked on its own and does not hold a part’s status back', () => {
    const selection = new CommitSelection([description, status]);
    selection.toggle('description');
    expect(selection.keys).toEqual(['part:births']);
    expect(selection.canTick('part:births')).toBe(true);
  });

  it('a change of a kind this version does not know can be ticked as a record of its part', () => {
    const selection = new CommitSelection([record('split', 'r1')]);
    expect(selection.keys).toEqual(['record:r1']);
    expect(selection.canTickPart('births')).toBe(true);
  });
});
