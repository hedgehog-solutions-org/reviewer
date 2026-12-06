import { describe, expect, it } from 'vitest';

import { PartStatus } from '@domain/book';
import type { Part } from '@typings/book';
import {
  ChangeKind, ChangeState, Goes, HeldCode,
} from '@domain/sync';
import type {
  Change, Conflict, MovedFrom, SyncView,
} from '@typings/sync';
import { ChangeTone } from '@models/commit/change-tones';
import LocalChangesModel, { ChangeBadge } from '@models/commit/local-changes-model';
import type { ChangeGroup } from '@typings/local-changes-model';
import { linked } from '../../support/sync-views';

const FIELDS = [{ key: 'child', label: { uk: 'Дитина' } }];

const content = (id: string, child: string) => ({
  id, type: 'birth', year: 1946, scans: [], fields: { child },
});

const part = (id: string, title: string, ids: readonly string[]): Part => ({
  id,
  title,
  status: PartStatus.Draft,
  fields: FIELDS,
  records: ids.map((record) => content(record, record)),
});

const PARTS: readonly Part[] = [
  part('births', 'Народження', ['r1', 'r2']),
  part('deaths', 'Смерті', ['r3']),
];

const VIEW: SyncView = linked({ revision: 3 });

const change = (kind: ChangeKind | string, more: Partial<Change> = {}): Change => ({
  kind, record: 'r1', part: 'births', title: 'r1', state: ChangeState.Local, key: `record:${more.record ?? 'r1'}`, ...more,
});

const status = (more: Partial<Change> = {}): Change => ({
  kind: ChangeKind.Status, part: 'births', key: `part:${more.part ?? 'births'}`, title: 'Народження', state: ChangeState.Local, ...more,
});

const model = (more: Partial<SyncView>, parts: readonly Part[] = PARTS): LocalChangesModel => (
  new LocalChangesModel({ ...VIEW, ...more }, parts));

describe('LocalChangesModel', () => {
  it('nothing changed: the panel is empty', () => {
    const empty = model({});
    expect(empty.empty).toBe(true);
    expect(empty.conflicts).toEqual([]);
    expect(empty.groups).toEqual([]);
    expect(empty.problems).toEqual([]);
  });

  it('changes are grouped by part in the document’s order, each in the view’s order', () => {
    const panel = model({
      changes: [
        change(ChangeKind.Edit, { record: 'r3', part: 'deaths', title: 'Смерть' }),
        status({ before: 'draft', after: 'done' }),
        change(ChangeKind.Edit, { record: 'r1', title: 'Іван' }),
        change(ChangeKind.Remove, { record: 'gone', part: 'old', title: 'Старий' }),
      ],
    });

    expect(panel.empty).toBe(false);

    expect(panel.groups.map((group) => [group.part, group.title])).toEqual([
      ['births', 'Народження'], ['deaths', 'Смерті'], ['old', 'old'],
    ]);

    expect(panel.groups[0]?.items.map((item) => item.title)).toEqual(['Народження', 'Іван']);
    expect(panel.groups[0]?.items.map((item) => item.fields)).toEqual([FIELDS, FIELDS]);
    expect(panel.groups[2]?.items[0]?.fields).toEqual([]);
  });

  it('each kind has its label, and an undo of its record or of its part’s status', () => {
    const panel = model({
      changes: [
        change(ChangeKind.Edit),
        change(ChangeKind.Add, { record: 'new1' }),
        change(ChangeKind.Remove, { record: 'gone' }),
        status(),
        change(ChangeKind.Moved, { record: 'r2', heldCode: HeldCode.CannotMove }),
      ],
    });

    const items = panel.groups[0]?.items ?? [];

    expect(items.map((item) => item.kindLabel)).toEqual([
      'changeEdit', 'changeAdd', 'changeRemove', 'changeStatus', 'changeMoved',
    ]);

    expect(items.map((item) => item.undo)).toEqual([
      { record: 'r1' }, { record: 'new1' }, { record: 'gone' }, { part: 'births' }, { record: 'r2' },
    ]);

    expect(items.map((item) => item.held)).toEqual([null, null, null, null, HeldCode.CannotMove]);
  });

  it('a record edited and moved gets two changes, each with its own key', () => {
    const panel = model({ changes: [change(ChangeKind.Edit), change(ChangeKind.Moved)] });
    const items = panel.groups[0]?.items ?? [];
    expect(items).toHaveLength(2);
    expect(new Set(items.map((item) => item.key)).size).toBe(2);
  });

  it('a change’s state is its badge: none while local or waiting; a rejected one has its note; an outdated one says to pull', () => {
    const panel = model({
      changes: [
        change(ChangeKind.Edit, { record: 'r1' }),
        change(ChangeKind.Edit, { record: 'r2', state: ChangeState.Waiting }),
        change(ChangeKind.Edit, {
          record: 'r3', state: ChangeState.Rejected, note: 'Не так на скані.', heldCode: HeldCode.RejectedSuggestion,
        }),
        change(ChangeKind.Edit, { record: 'r4', state: ChangeState.Outdated }),
        change(ChangeKind.Add, {
          record: 'r5',
          state: ChangeState.Outdated,
          note: 'this id was removed from the book and cannot be used again',
          heldCode: HeldCode.RemovedId,
        }),
      ],
    });

    const items = [...(panel.groups[0]?.items ?? []), ...panel.rejectedSuggestions];
    items.splice(2, 0, ...items.splice(4, 1));

    expect(items.map((item) => item.badge)).toEqual([
      null, null, ChangeBadge.Rejected, ChangeBadge.Outdated, ChangeBadge.Outdated,
    ]);

    expect(items.map((item) => item.badgeLabel)).toEqual([
      null, null, 'markSuggestionRejected', 'stateOutdated', 'stateOutdated',
    ]);

    expect(items.map((item) => item.badgeTitle)).toEqual([
      null, null, 'stateRejectedTitle', 'stateOutdatedTitle', 'stateOutdatedTitle',
    ]);

    expect(items.map((item) => item.note)).toEqual([null, null, 'Не так на скані.', null, null]);
    expect(items.map((item) => item.hint)).toEqual([null, null, null, 'stateOutdatedHint', null]);
  });

  it('a change can be selected when its record (or its part) is in the book', () => {
    const panel = model({
      changes: [
        change(ChangeKind.Edit, { record: 'r1' }),
        change(ChangeKind.Remove, { record: 'gone' }),
        status({ part: 'deaths' }),
        status({ part: 'old' }),
      ],
    });

    const items = panel.groups.flatMap((group) => group.items);

    expect(items.map((item) => [item.key, item.selectable])).toEqual([
      ['edit:r1', true], ['remove:gone', false], ['status:deaths', true], ['status:old', false],
    ]);
  });

  it('conflicts come first, with their part’s fields; a record removed here cannot be selected', () => {
    const conflicts: Conflict[] = [
      {
        record: 'r1', part: 'births', title: 'Іван', mine: content('r1', 'Іван'), theirs: content('r1', 'Іванко'),
      },
      {
        record: 'r9', part: 'deaths', title: 'Їхнє', mine: null, theirs: content('r9', 'Їхнє'),
      },
      {
        record: 'r8', part: null, title: 'r8', mine: null, theirs: null,
      },
    ];

    const changes = [change(ChangeKind.Edit, { heldCode: HeldCode.Conflict })];
    const panel = model({ conflicts, changes });
    expect(panel.empty).toBe(false);

    const shown = panel.conflicts.map((item) => (
      [item.key, item.record, item.title, item.selectable]));

    expect(shown).toEqual([
      ['conflict:r1', 'r1', 'Іван', true], ['conflict:r9', 'r9', 'Їхнє', false], ['conflict:r8', 'r8', 'r8', false],
    ]);

    expect(panel.conflicts.map((item) => item.fields)).toEqual([FIELDS, FIELDS, []]);
    expect(panel.conflicts[1]?.mine).toBeNull();
    expect(panel.groups.length).toBe(1);
  });

  it('the validator’s problems are listed above the changes, which may be none', () => {
    const panel = model({ problems: ['parts[0].records[1]: no is not text'] });
    expect(panel.problems).toEqual(['parts[0].records[1]: no is not text']);
    expect(panel.empty).toBe(true);
  });

  it('a kind or a state this version does not know is shown plainly: no badge, and no Undo', () => {
    const panel = model({
      changes: [
        change('split', { record: 'r1' }),
        change(ChangeKind.Edit, { record: 'r2', state: 'parked' }),
        change(ChangeKind.Edit, { record: 'r3' }),
      ],
    });

    const items = panel.groups[0]?.items ?? [];
    expect(items.map((item) => item.kindLabel)).toEqual([null, 'changeEdit', 'changeEdit']);
    expect(items.map((item) => item.badge)).toEqual([null, null, null]);
    expect(items.map((item) => item.badgeLabel)).toEqual([null, null, null]);
    expect(items.map((item) => item.undoable)).toEqual([false, false, true]);
    expect(items.map((item) => item.hint)).toEqual([null, null, null]);
  });

  it('the book’s description changed: its own group before the parts, undone as the description', () => {
    const description: Change = {
      kind: ChangeKind.Description,
      key: 'description',
      before: { title: 'Метрична книга', yearFrom: 1946 },
      after: { title: 'Метрична книга с. Домоткань', yearFrom: 1946 },
      state: ChangeState.Local,
    };

    const panel = model({ changes: [change(ChangeKind.Edit), description] });
    expect(panel.empty).toBe(false);

    expect(panel.description.map((item) => [item.key, item.undoable, item.selectable])).toEqual([
      ['description:', true, false],
    ]);

    expect(panel.description[0]?.undo).toEqual({ description: true });
    expect(panel.description[0]?.kindLabel).toBe('changeDescription');
    expect(panel.groups.map((group) => group.part)).toEqual(['births']);
    expect(panel.groups[0]?.items.length).toBe(1);
  });

  it('a held description says why', () => {
    const description: Change = {
      kind: ChangeKind.Description, key: 'description', before: {}, after: { title: 'x' }, state: ChangeState.Local, heldCode: HeldCode.Behind,
    };

    expect(model({ changes: [description] }).description[0]?.held).toBe(HeldCode.Behind);
  });

  it('a refusal the repository gives every time is said on its change, with its problems', () => {
    const refusal = { code: 'invalid_document', message: 'The record does not fit its part.', problems: ['fields.x: unknown'] };
    const panel = model({ changes: [change(ChangeKind.Edit, { refusal }), change(ChangeKind.Edit, { record: 'r2', refusal: null })] });
    expect(panel.groups[0]?.items.map((item) => item.refusal)).toEqual([refusal, null]);
  });

  it('a moved record says where it is now: after which record, or first, and in which part', () => {
    const parts = [part('births', 'Народження', ['r1', 'r2']), part('deaths', 'Смерті', ['r3'])];

    const numbered = parts.map((found) => ({
      ...found, records: found.records.map((record, n) => ({ ...record, no: String(n + 12) })),
    }));

    const panel = model({
      changes: [
        change(ChangeKind.Moved, { record: 'r2' }),
        change(ChangeKind.Moved, { record: 'r3', part: 'deaths' }),
        change(ChangeKind.Moved, { record: 'gone' }),
      ],
    }, numbered);

    const items = panel.groups.flatMap((group) => group.items);

    expect(items.map((item) => item.moved)).toEqual([
      { key: 'changeMovedAfter', values: { record: '№ 12', part: 'Народження' } },
      null,
      { key: 'changeMovedFirst', values: { part: 'Смерті' } },
    ]);

    expect(items[0]?.undoTitle).toBe('undoMovedTitle');
  });

  it('own rejected records: with the note, their text here, Send again while unchanged', () => {
    const panel = model({
      rejected: [
        { record: 'r1', title: 'Іван', note: 'Такого запису немає.' },
        { record: 'r2', title: 'Петро', note: null },
      ],
      changes: [change(ChangeKind.Edit, { record: 'r2', goes: Goes.Direct })],
    });

    const shown = panel.rejected.map((item) => [
      item.key, item.record, item.title, item.note, item.sendAgain,
    ]);

    expect(shown).toEqual([
      ['rejected:r1', 'r1', 'Іван', 'Такого запису немає.', { record: 'r1' }],
      ['rejected:r2', 'r2', 'Петро', null, null],
    ]);

    expect(panel.rejected[0]?.content).toEqual(content('r1', 'r1'));
    expect(panel.rejected[0]?.selectable).toBe(true);
    expect(panel.rejected[1]?.change?.key).toBe('edit:r2');
    expect(panel.groups).toEqual([]);
    expect(panel.empty).toBe(false);
    expect(model({ rejected: [{ record: 'r1', title: 'Іван', note: null }] }).empty).toBe(false);
  });

  it('rejected suggestions are listed with the rejected records; Send again names what to send', () => {
    const panel = model({
      changes: [
        change(ChangeKind.Edit, { state: ChangeState.Rejected, note: 'Ні.', heldCode: HeldCode.RejectedSuggestion }),
        status({ state: ChangeState.Rejected, note: 'Ще ні.', heldCode: HeldCode.RejectedSuggestion }),
        change(ChangeKind.Edit, { record: 'r2', state: ChangeState.Rejected, note: 'Ні.' }),
        {
          kind: ChangeKind.Description,
          key: 'description',
          before: {},
          after: { title: 'x' },
          state: ChangeState.Rejected,
          heldCode: HeldCode.RejectedSuggestion,
        },
      ],
    });

    expect(panel.rejectedSuggestions.map((item) => [item.key, item.sendAgain])).toEqual([
      ['edit:r1', { record: 'r1' }], ['status:births', { part: 'births' }], ['edit:r2', null],
    ]);

    expect(panel.groups).toEqual([]);
    expect(panel.description[0]?.sendAgain).toEqual({ description: true });
  });

  it('a conflict with a record another account wrote and a moderator rejected names its author', () => {
    const panel = model({
      conflicts: [{
        record: 'r1', part: 'births', title: 'r1', mine: content('r1', 'a'), theirs: null, rejectedAuthor: 'Богдан',
      }],
    });

    expect(panel.conflicts[0]?.rejectedAuthor).toBe('Богдан');
    expect(panel.conflicts[0]?.keepMineNote).toBeNull();
  });

  it('a conflict over a record the repository removed: keeping mine adds it again as a new record', () => {
    const panel = model({
      conflicts: [
        {
          record: 'r1', part: 'births', title: 'r1', mine: content('r1', 'a'), theirs: null,
        },
        {
          record: 'r2', part: 'births', title: 'r2', mine: content('r2', 'a'), theirs: content('r2', 'b'),
        },
      ],
    });

    expect(panel.conflicts.map((item) => item.keepMineNote)).toEqual(['conflictKeepMineReadd', null]);
  });

  it('suggestions of this account from another copy of the book: said on top, none when absent', () => {
    expect(model({}).elsewhere).toBe(0);
    expect(model({ elsewhere: 2 }).elsewhere).toBe(2);
  });

  it('a change whose push replaces a suggestion sent from another copy says so', () => {
    const items = model({
      changes: [
        change(ChangeKind.Edit, { record: 'r1', replacesElsewhere: true }),
        change(ChangeKind.Edit, { record: 'r2' }),
      ],
    }).groups[0]?.items ?? [];

    expect(items.map((item) => item.replacesElsewhere)).toEqual([true, false]);
  });

  it('an own rejected record unchanged here can be removed; once removed, its removal is its change', () => {
    const panel = model({
      rejected: [
        { record: 'r1', title: 'Іван', note: 'Дубль.' },
        { record: 'r2', title: 'Петро', note: null },
        { record: 'gone', title: 'gone', note: null },
      ],
      changes: [
        change(ChangeKind.Edit, { record: 'r2', goes: Goes.Direct }),
        change(ChangeKind.Remove, { record: 'gone', goes: Goes.Direct }),
      ],
    });

    expect(panel.rejected.map((item) => [item.record, item.removable])).toEqual([
      ['r1', true], ['r2', false], ['gone', false],
    ]);

    expect(panel.rejected[2]?.change?.key).toBe('remove:gone');
    expect(panel.rejected[2]?.change?.undoable).toBe(true);
    expect(panel.groups).toEqual([]);
  });

  it('a moved record says where it was and where it is now', () => {
    const parts = [part('births', 'Народження', ['r1', 'r2', 'r3']), part('deaths', 'Смерті', ['r4', 'r5'])];

    const moved = (record: string, from?: MovedFrom): ChangeGroup | undefined => (
      model({ changes: [change(ChangeKind.Moved, from ? { record, from } : { record })] }, parts)
        .groups[0]);

    expect(moved('r3', { part: 'births', after: 'r4' })?.items[0]?.moved).toEqual({
      key: 'changeMovedWithin', values: { from: 'r4', record: 'r2' },
    });

    expect(moved('r1', { part: 'births', after: 'r2' })?.items[0]?.moved).toEqual({
      key: 'changeMovedWithinFirst', values: { from: 'r2' },
    });

    expect(moved('r2', { part: 'births', after: null })?.items[0]?.moved).toEqual({
      key: 'changeMovedFromFirst', values: { record: 'r1' },
    });

    expect(moved('r5', { part: 'births', after: 'r1' })?.items[0]?.moved).toEqual({
      key: 'changeMovedFromPart', values: { from: 'Народження', record: 'r4', part: 'Смерті' },
    });

    expect(moved('r4', { part: 'births', after: 'r1' })?.items[0]?.moved).toEqual({
      key: 'changeMovedFromPartFirst', values: { from: 'Народження', part: 'Смерті' },
    });

    expect(moved('r2', undefined)?.items[0]?.moved).toEqual({
      key: 'changeMovedAfter', values: { record: 'r1', part: 'Народження' },
    });
  });

  it('a change says why a push holds it by its code, by a code this version does not know, or by none', () => {
    const codes = [HeldCode.Behind, HeldCode.Conflict, 'later'];

    const panel = model({
      changes: [
        ...codes.map((code, n) => change(ChangeKind.Edit, { record: `r${n}`, heldCode: code })),
        change(ChangeKind.Edit, { record: 'r9', held: 'a reason of a newer server' }),
        change(ChangeKind.Edit, { record: 'r8' }),
      ],
    });

    const items = panel.groups.flatMap((group) => group.items);
    expect(items.map((item) => item.held)).toEqual([HeldCode.Behind, HeldCode.Conflict, 'later', '', null]);
  });

  it('a held outdated change says to pull only when it is not held', () => {
    const items = model({
      changes: [
        change(ChangeKind.Edit, { record: 'r1', state: ChangeState.Outdated, heldCode: HeldCode.Behind }),
        change(ChangeKind.Edit, { record: 'r2', state: ChangeState.Outdated, held: 'newer' }),
        change(ChangeKind.Edit, { record: 'r3', state: ChangeState.Outdated }),
      ],
    }).groups[0]?.items ?? [];

    expect(items.map((item) => item.hint)).toEqual([null, null, 'stateOutdatedHint']);
  });

  it('a badge is drawn in the tone of the same state’s chip in the transcript', () => {
    const items = model({
      changes: [
        change(ChangeKind.Edit, { record: 'r1', state: ChangeState.Outdated }),
        change(ChangeKind.Edit, { record: 'r2' }),
      ],
    }).groups[0]?.items ?? [];

    expect(items.map((item) => item.tone)).toEqual([ChangeTone.Muted, null]);
    const rejected = model({ changes: [change(ChangeKind.Edit, { state: ChangeState.Rejected })] });
    expect(rejected.rejectedSuggestions[0]?.tone).toBe(ChangeTone.Error);
  });

  it('a note that is not the reason it is held is kept as the moderator’s note', () => {
    const items = model({
      changes: [
        change(ChangeKind.Edit, { record: 'r1', note: 'Дубль.', heldCode: HeldCode.Behind }),
        change(ChangeKind.Add, { record: 'r2', note: 'same', heldCode: HeldCode.NoPart }),
      ],
    }).groups[0]?.items ?? [];

    expect(items.map((item) => item.note)).toEqual(['Дубль.', null]);
  });

  it('a part with no title is headed by its id', () => {
    const untitled: Part = { ...part('baptisms', '', ['r7']), title: undefined };
    const panel = model({ changes: [change(ChangeKind.Edit, { record: 'r7', part: 'baptisms' })] }, [untitled]);
    expect(panel.groups.map((group) => group.title)).toEqual(['baptisms']);
  });

  it('a moved record in a part with no title is placed by the part’s id', () => {
    const untitled: Part = { ...part('baptisms', '', ['r7', 'r8']), title: undefined };
    const panel = model({ changes: [change(ChangeKind.Moved, { record: 'r7', part: 'baptisms' })] }, [untitled]);
    expect(panel.groups[0]?.items[0]?.moved).toEqual({ key: 'changeMovedFirst', values: { part: 'baptisms' } });
  });

  it('a moved record says where it was by the number of the record it followed, or by its id without one', () => {
    const numbered = [{
      ...part('births', 'Народження', ['r1', 'r2', 'r3']),
      records: [
        { ...content('r1', 'a'), no: '5' },
        { ...content('r2', 'b') },
        { ...content('r3', 'c'), no: '7' },
      ],
    }];

    const moved = (record: string, after: string) => model({
      changes: [change(ChangeKind.Moved, { record, from: { part: 'births', after } })],
    }, numbered).groups[0]?.items[0]?.moved;

    expect(moved('r3', 'r1')).toEqual({ key: 'changeMovedWithin', values: { from: '№ 5', record: 'r2' } });
    expect(moved('r1', 'r2')).toEqual({ key: 'changeMovedWithinFirst', values: { from: 'r2' } });
  });

  it('a moved record that was first and still is has no place to say', () => {
    const items = model({
      changes: [change(ChangeKind.Moved, { record: 'r1', from: { part: 'births', after: null } })],
    }).groups[0]?.items ?? [];

    expect(items[0]?.moved).toBeNull();
  });

  it('a change of a kind this version does not know is not a rejected suggestion even when rejected', () => {
    const panel = model({ changes: [change('split', { state: ChangeState.Rejected })] });
    expect(panel.rejectedSuggestions).toEqual([]);
    expect(panel.groups[0]?.items).toHaveLength(1);
  });

  it('a change of a kind this version does not know is not shown with a rejected record of its id', () => {
    const panel = model({
      rejected: [{ record: 'r1', title: 'r1', note: null }],
      changes: [change('split', { record: 'r1' })],
    });

    expect(panel.rejected[0]?.change).toBeNull();
    expect(panel.rejected[0]?.sendAgain).toEqual({ record: 'r1' });
  });

  it('suggestions from another copy are counted only when there are some', () => {
    expect(model({ elsewhere: 0 }).elsewhere).toBe(0);
    expect(model({ elsewhere: -1 }).elsewhere).toBe(0);
  });

  it('a chip finds the item of its record, its conflict first, or of its part’s status', () => {
    const panel = model({
      changes: [change(ChangeKind.Edit, { record: 'r1' }), status({ part: 'deaths' })],
      conflicts: [{
        record: 'r1', part: 'births', title: 'r1', mine: null, theirs: null,
      }],
    });

    const all = [...panel.conflicts, ...panel.groups.flatMap((group) => group.items)];
    expect(LocalChangesModel.keyFor(all, { record: 'r1' })).toBe('conflict:r1');
    expect(LocalChangesModel.keyFor(all, { part: 'deaths' })).toBe('status:deaths');
    expect(LocalChangesModel.keyFor(all, { record: 'r9' })).toBeNull();
    expect(LocalChangesModel.keyFor(all, { part: 'births' })).toBeNull();
  });
});
