import { describe, expect, it } from 'vitest';

import { ChangeKind, ChangeState, HeldCode } from '@domain/sync';
import type { Change, SyncView } from '@typings/sync';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import LocalEdges, { LocalEdgeKind } from '@pages/review/models/local-edges';
import { LOCAL, linked } from '../../../support/sync-views';

const en = new Translator();
const uk = new Translator(Language.Ukrainian);

const edges = (more: Partial<SyncView>, i18n = en): LocalEdges => (
  new LocalEdges(linked(more), i18n));

const HERE = {
  changedHere: { records: ['r1', 'n1'], parts: ['births'], description: true },
  changes: [
    {
      kind: ChangeKind.Edit, record: 'r1', key: 'record:r1', state: ChangeState.Local,
    },
    {
      kind: ChangeKind.Add, record: 'n1', key: 'record:n1', state: ChangeState.Local,
    },
    {
      kind: ChangeKind.Status, part: 'births', key: 'part:births', state: ChangeState.Local,
    },
    { kind: ChangeKind.Description, key: 'description', state: ChangeState.Local },
  ] as Change[],
};

describe('local-edges', () => {
  it('a record changed here has the changed edge, one added here the new edge, each with its meaning', () => {
    const view = edges(HERE);
    expect(view.forRecord('r1')).toEqual({ kind: LocalEdgeKind.Changed, title: 'Changed here, not sent yet' });
    expect(view.forRecord('n1')).toEqual({ kind: LocalEdgeKind.New, title: 'Added here, not sent yet' });
    expect(edges(HERE, uk).forRecord('r1')?.title).toBe('Змінено тут, ще не надіслано');
    expect(edges(HERE, uk).forRecord('n1')?.title).toBe('Додано тут, ще не надіслано');
    expect(view.forRecord('r2')).toBe(null);
  });

  it("a part's status and the description changed here have the changed edge", () => {
    const view = edges(HERE);
    expect(view.forPart('births')?.kind).toBe(LocalEdgeKind.Changed);
    expect(view.forPart('deaths')).toBe(null);
    expect(view.forDescription()?.kind).toBe(LocalEdgeKind.Changed);
    expect(edges({}).forDescription()).toBe(null);
  });

  it('a change sent and not confirmed yet has no edge (its chip says sent)', () => {
    const view = edges({
      changes: [{
        kind: ChangeKind.Edit, record: 'r1', key: 'record:r1', state: ChangeState.Local, heldCode: HeldCode.Awaiting,
      }],
    });

    expect(view.forRecord('r1')).toBe(null);
  });

  it('a local book and no view have no edges', () => {
    const local = new LocalEdges({ ...LOCAL, ...HERE }, en);
    expect(local.forRecord('r1')).toBe(null);
    expect(local.forPart('births')).toBe(null);
    expect(local.forDescription()).toBe(null);
    expect(new LocalEdges(null, en).forRecord('r1')).toBe(null);
  });

  it('this account\'s waiting suggestion has the suggested edge; changed again here, changed wins', () => {
    const view = edges({
      changedHere: { records: ['r2'], parts: [], description: false },
      changes: [
        {
          kind: ChangeKind.Edit, record: 'r1', key: 'record:r1', state: ChangeState.Waiting,
        },
        {
          kind: ChangeKind.Edit, record: 'r2', key: 'record:r2', state: ChangeState.Waiting,
        },
        {
          kind: ChangeKind.Edit, record: 'r2', key: 'record:r2', state: ChangeState.Local,
        },
        {
          kind: ChangeKind.Status, part: 'births', key: 'part:births', state: ChangeState.Waiting,
        },
        { kind: ChangeKind.Description, key: 'description', state: ChangeState.Waiting },
        {
          kind: ChangeKind.Edit, record: 'r3', key: 'record:r3', state: ChangeState.Rejected,
        },
      ] as Change[],
    });

    expect(view.forRecord('r1')).toEqual({ kind: LocalEdgeKind.Suggested, title: 'Your suggestion waits to be reviewed' });
    expect(view.forRecord('r2')?.kind).toBe(LocalEdgeKind.Changed);
    expect(view.forPart('births')?.kind).toBe(LocalEdgeKind.Suggested);
    expect(view.forDescription()?.kind).toBe(LocalEdgeKind.Suggested);
    expect(view.forRecord('r3')).toBe(null);

    expect(edges({
      changes: [{
        kind: ChangeKind.Edit, record: 'r1', key: 'record:r1', state: ChangeState.Waiting,
      }],
    }, uk)
      .forRecord('r1')?.title).toBe('Ваша пропозиція чекає на розгляд');
  });

  it('a waiting suggestion that is also held keeps the suggested edge', () => {
    const view = edges({
      changes: [{
        kind: ChangeKind.Edit, record: 'r1', key: 'record:r1', state: ChangeState.Waiting, heldCode: HeldCode.Behind,
      }] as Change[],
    });

    expect(view.forRecord('r1')?.kind).toBe(LocalEdgeKind.Suggested);
  });

  it('a waiting suggestion of a kind this version does not know still gives its record the suggested edge', () => {
    const view = edges({
      changes: [{
        kind: 'split', record: 'r1', key: 'record:r1', state: ChangeState.Waiting,
      }],
    });

    expect(view.forRecord('r1')?.kind).toBe(LocalEdgeKind.Suggested);
  });

  it('a waiting suggestion to remove a record gives it no edge', () => {
    const view = edges({
      changes: [{
        kind: ChangeKind.Remove, record: 'r1', key: 'record:r1', state: ChangeState.Waiting,
      }],
    });

    expect(view.forRecord('r1')).toBe(null);
  });

  it('a change of a state this version does not know gives no suggested edge', () => {
    const view = edges({
      changes: [{
        kind: ChangeKind.Edit, record: 'r1', key: 'record:r1', state: 'archived',
      }],
    });

    expect(view.forRecord('r1')).toBe(null);
  });

  it('a waiting suggestion of a part status and of the description give their edges', () => {
    const view = edges({
      changes: [
        {
          kind: ChangeKind.Status, part: 'births', key: 'part:births', state: ChangeState.Waiting,
        },
        { kind: ChangeKind.Description, key: 'description', state: ChangeState.Waiting },
      ],
    });

    expect(view.forPart('births')?.kind).toBe(LocalEdgeKind.Suggested);
    expect(view.forDescription()?.kind).toBe(LocalEdgeKind.Suggested);
  });

  it('a rejected change has no edge', () => {
    const view = edges({
      changes: [{
        kind: ChangeKind.Edit, record: 'r1', key: 'record:r1', state: ChangeState.Rejected,
      }],
    });

    expect(view.forRecord('r1')).toBe(null);
  });
});
