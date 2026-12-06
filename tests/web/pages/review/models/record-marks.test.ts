import { describe, expect, it } from 'vitest';

import {
  ChangeKind, ChangeState, HeldCode, Review,
} from '@domain/sync';
import type {
  Change, Conflict, ItemReview, SyncView,
} from '@typings/sync';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import ChangeTones, { ChangeMark, ChangeTone } from '@models/commit/change-tones';
import LocalChangesModel from '@models/commit/local-changes-model';
import RecordMarks from '@pages/review/models/record-marks';
import { LOCAL, linked as linkedView } from '../../../support/sync-views';

const i18n = new Translator();

const linked = (more: Partial<SyncView> = {}): SyncView => linkedView({ revision: 4, ...more });

const change = (record: string, state: ChangeState, more: Partial<Change> = {}): Change => ({
  kind: ChangeKind.Edit, record, part: 'births', title: record, state, key: `record:${record}`, ...more,
});

const conflict = (record: string): Conflict => ({
  record, part: 'births', title: record, mine: null, theirs: null,
});

const marks = (more: Partial<SyncView>): RecordMarks => new RecordMarks(linked(more), i18n);

describe('record-marks', () => {
  it('a record with no change, and every record of a local book or of no view, has no chip', () => {
    expect(marks({}).forRecord('r1')).toBe(null);
    expect(marks({ changes: [change('r2', ChangeState.Local)] }).forRecord('r1')).toBe(null);
    const local = new RecordMarks({ ...LOCAL, changes: [change('r1', ChangeState.Local)] }, i18n);
    expect(local.forRecord('r1')).toBe(null);
    expect(new RecordMarks(null, i18n).forRecord('r1')).toBe(null);
    expect(new RecordMarks(null, i18n).forPart('births')).toBe(null);
  });

  it('a local edit, move or add has no chip: its coloured edge says it', () => {
    const view = marks({
      changes: [
        change('r1', ChangeState.Local),
        change('r2', ChangeState.Local, { kind: ChangeKind.Add }),
        change('r3', ChangeState.Local, { kind: ChangeKind.Moved }),
        {
          kind: ChangeKind.Status, part: 'births', key: 'part:births', state: ChangeState.Local,
        },
      ],
    });

    expect(view.forRecord('r1')).toBe(null);
    expect(view.forRecord('r2')).toBe(null);
    expect(view.forRecord('r3')).toBe(null);
    expect(view.forPart('births')).toBe(null);
    expect(Object.values(ChangeMark).includes('changed' as ChangeMark)).toBe(false);
    expect(Object.values(ChangeMark).includes('new' as ChangeMark)).toBe(false);
  });

  it('a waiting suggestion has no chip: its amber edge says it', () => {
    const view = marks({
      changes: [
        change('w', ChangeState.Waiting),
        change('a', ChangeState.Waiting, { kind: ChangeKind.Add }),
        {
          kind: ChangeKind.Status, part: 'deaths', key: 'part:deaths', state: ChangeState.Waiting,
        },
      ],
    });

    expect(view.forRecord('w')).toBe(null);
    expect(view.forRecord('a')).toBe(null);
    expect(view.forPart('deaths')).toBe(null);
  });

  it('a sent change is rejected or outdated as its state says', () => {
    const view = marks({
      changes: [
        change('o', ChangeState.Outdated),
        change('x', ChangeState.Rejected),
      ],
    });

    expect(view.forRecord('o')?.kind).toBe(ChangeMark.Outdated);
    expect(view.forRecord('o')?.title).toBe('Another change in the repository came first');
    expect(view.forRecord('x')?.kind).toBe(ChangeMark.Rejected);
    expect(view.forRecord('x')?.title).toBe('It was turned down: change it and push again, or undo it');
  });

  it("a rejected change has the moderator's note as its title", () => {
    const view = marks({ changes: [change('r1', ChangeState.Rejected, { note: 'The date is 1846, not 1848.' })] });

    expect(view.forRecord('r1')).toEqual({
      kind: ChangeMark.Rejected, label: 'suggestion rejected', title: 'The date is 1846, not 1848.',
    });
  });

  it('a held change is held back, with why it is held as its title', () => {
    const view = marks({
      changes: [change('r1', ChangeState.Local, {
        kind: ChangeKind.Moved, heldCode: HeldCode.CannotMove,
      })],
    });

    const mark = view.forRecord('r1');
    expect(mark?.kind).toBe(ChangeMark.Held);
    expect(mark?.label).toBe('held back');
    expect(mark?.title).toBe('Not sent: only its author can move a record that is not reviewed; the order stays here');

    const rejected = marks({
      changes: [change('r1', ChangeState.Rejected, { note: 'no', heldCode: HeldCode.OtherAccount })],
    });

    expect(rejected.forRecord('r1')?.kind).toBe(ChangeMark.Held);
    expect(rejected.forRecord('r1')?.title).toBe('Not sent: made under another account on this computer: sign in as that account to send it');
  });

  it('a conflict takes precedence over every change of its record', () => {
    const view = marks({
      changes: [change('r1', ChangeState.Rejected, { note: 'no' }), change('r2', ChangeState.Local)],
      conflicts: [conflict('r1'), conflict('r3')],
    });

    expect(view.forRecord('r1')?.kind).toBe(ChangeMark.Conflict);
    expect(view.forRecord('r1')?.title).toBe('Changed here and in the repository: choose which to keep');
    expect(view.forRecord('r3')?.kind).toBe(ChangeMark.Conflict);
    expect(view.forRecord('r2')).toBe(null);
  });

  it('of two changes of one record, the one that needs the person first is shown', () => {
    const view = marks({
      changes: [
        change('r1', ChangeState.Rejected, { note: 'no' }),
        change('r1', ChangeState.Local, { kind: ChangeKind.Moved, heldCode: HeldCode.CannotMove }),
        change('r2', ChangeState.Outdated),
        change('r2', ChangeState.Local, { kind: ChangeKind.Moved }),
      ],
    });

    expect(view.forRecord('r1')?.kind).toBe(ChangeMark.Held);
    expect(view.forRecord('r2')?.kind).toBe(ChangeMark.Outdated);
  });

  it('a kind or a state from a newer server, a removed record and the description give no chip', () => {
    const view = marks({
      changes: [
        change('r1', ChangeState.Local, { kind: 'split' }),
        change('r2', 'archived' as ChangeState),
        change('r3', ChangeState.Local, { kind: ChangeKind.Remove }),
        { kind: ChangeKind.Description, key: 'description', state: ChangeState.Local },
        {
          kind: ChangeKind.Status, part: 'deaths', key: 'part:deaths', state: 'archived',
        },
        {
          kind: 'renamed', part: 'marriages', key: 'part:marriages', state: ChangeState.Local,
        },
      ],
    });

    expect(view.forRecord('r1')).toBe(null);
    expect(view.forRecord('r2')).toBe(null);
    expect(view.forRecord('r3')).toBe(null);
    expect(view.forPart('deaths')).toBe(null);
    expect(view.forPart('marriages')).toBe(null);
  });

  it("a part's status change marks its heading, in its state; a record's change does not", () => {
    const view = marks({
      changes: [
        {
          kind: ChangeKind.Status, part: 'births', key: 'part:births', state: ChangeState.Local,
        },
        {
          kind: ChangeKind.Status, part: 'deaths', key: 'part:deaths', state: ChangeState.Waiting,
        },
        {
          kind: ChangeKind.Status, part: 'marriages', key: 'part:marriages', state: ChangeState.Rejected, note: 'not yet',
        },
        change('r9', ChangeState.Local, { part: 'other' }),
      ],
    });

    expect(view.forPart('births')).toBe(null);
    expect(view.forPart('deaths')).toBe(null);
    expect(view.forPart('marriages')?.title).toBe('not yet');
    expect(view.forPart('marriages')?.label).toBe('suggestion rejected');
    expect(view.forPart('other')).toBe(null);
    expect(view.forRecord('births')).toBe(null);
  });

  it('the chips are in the tones of the commit dialog’s badges of the same state; a waiting change has none', () => {
    expect(ChangeTones.of(ChangeMark.Rejected)).toBe(ChangeTone.Error);
    expect(ChangeTones.of(ChangeMark.Outdated)).toBe(ChangeTone.Muted);
    expect(ChangeTones.of(ChangeMark.Conflict)).toBe(ChangeTone.Conflict);

    const panel = new LocalChangesModel(linked({
      changes: [
        change('r1', ChangeState.Waiting),
        change('r2', ChangeState.Rejected),
        change('r3', ChangeState.Outdated),
      ],
    }), []);

    const items = [...panel.rejectedSuggestions, ...panel.groups.flatMap((group) => group.items)];

    expect(items.map((item) => item.tone)).toEqual([
      ChangeTone.Error, null, ChangeTone.Muted,
    ]);
  });

  it('a chip finds its item in the panel: the conflict before the change, a part by its status', () => {
    const panel = new LocalChangesModel(linked({
      changes: [
        change('r1', ChangeState.Local),
        change('r2', ChangeState.Local),
        {
          kind: ChangeKind.Status, part: 'births', key: 'part:births', state: ChangeState.Local,
        },
      ],
      conflicts: [conflict('r1')],
    }), []);

    const items = [...panel.conflicts, ...panel.groups.flatMap((group) => group.items)];
    expect(LocalChangesModel.keyFor(items, { record: 'r1' })).toBe('conflict:r1');
    expect(LocalChangesModel.keyFor(items, { record: 'r2' })).toBe('edit:r2');
    expect(LocalChangesModel.keyFor(items, { part: 'births' })).toBe('status:births');
    expect(LocalChangesModel.keyFor(items, { record: 'r9' })).toBe(null);
  });

  const waiting = (author: string, own: boolean): ItemReview => ({
    state: Review.Waiting, author, own,
  });

  const reviewed = (
    records: Record<string, ItemReview | null>,
    parts: Record<string, ItemReview> = {},
  ) => ({
    review: { records, parts, description: null },
  });

  it("the repository's review shows when nothing local does: another's not reviewed; one's own has no chip", () => {
    const view = marks(reviewed({ r1: waiting('Olena', false), r2: waiting('Olena', true) }));

    expect(view.forRecord('r1')).toEqual({
      kind: ChangeMark.NotReviewed, label: 'not reviewed', title: 'Not reviewed yet; written by Olena',
    });

    expect(view.forRecord('r2')).toBe(null);

    const uk = new RecordMarks(
      linked(reviewed({ r1: waiting('Olena', false), r2: waiting('Olena', true) })),
      new Translator(Language.Ukrainian),
    );

    expect(uk.forRecord('r1')?.label).toBe('не перевірено');
    expect(uk.forRecord('r2')).toBe(null);
  });

  it('a stronger mark still shows on an own waiting record; a change here gives none', () => {
    const view = marks({
      ...reviewed({ r1: waiting('Olena', true), r2: waiting('Olena', true) }),
      changes: [change('r1', ChangeState.Local)],
      conflicts: [conflict('r2')],
    });

    expect(view.forRecord('r1')).toBe(null);
    expect(view.forRecord('r2')?.kind).toBe(ChangeMark.Conflict);
  });

  it('a book the repository removed shows no review: only what is changed here', () => {
    const view = marks({
      ...reviewed({ r1: waiting('Olena', true) }),
      bookRemoved: { note: 'Дублікат.' },
      changes: [change('r2', ChangeState.Waiting)],
    });

    expect(view.forRecord('r1')).toBe(null);
    expect(view.forRecord('r2')).toBe(null);
  });

  it('an accepted record has no chip; one whose review is not known yet says so, quietly', () => {
    const view = marks(reviewed({ unknown: null }));
    expect(view.forRecord('accepted')).toBe(null);

    expect(view.forRecord('unknown')).toEqual({
      kind: ChangeMark.NotKnown, label: 'review not known yet', title: 'Pull to bring the book up to date',
    });

    expect(ChangeTones.of(ChangeMark.NotKnown)).toBe(ChangeTone.Muted);
    const ukrainian = new Translator(Language.Ukrainian);
    const uk = new RecordMarks(linked(reviewed({ unknown: null })), ukrainian);
    expect(uk.forRecord('unknown')?.label).toBe('перевірка ще невідома');
    const changed = marks({ ...reviewed({ unknown: null }), changes: [change('unknown', ChangeState.Local)] });
    expect(changed.forRecord('unknown')?.kind).toBe(ChangeMark.NotKnown);
  });

  it('a change sent and not confirmed yet is sent, not held back', () => {
    const view = marks({
      changes: [change('r1', ChangeState.Local, { heldCode: HeldCode.Awaiting })],
    });

    expect(view.forRecord('r1')).toEqual({
      kind: ChangeMark.Sent, label: 'sent', title: 'Sent, not confirmed yet: pull to confirm it',
    });

    expect(ChangeTones.of(ChangeMark.Sent)).toBe(ChangeTone.Muted);
    const sent = linked({ changes: [change('r1', ChangeState.Local, { heldCode: HeldCode.Awaiting })] });
    const uk = new RecordMarks(sent, new Translator(Language.Ukrainian));
    expect(uk.forRecord('r1')?.label).toBe('надіслано');
  });

  it('a change held without a code is held back all the same, with the plain reason', () => {
    const view = marks({ changes: [change('r1', ChangeState.Local, { held: 'some newer reason' })] });
    expect(view.forRecord('r1')?.kind).toBe(ChangeMark.Held);
    expect(view.forRecord('r1')?.title).toBe('Not sent: it cannot be sent as it is');
  });

  it("an own rejected record is rejected, the moderator's note its title and its note; another's is not shown", () => {
    const note = 'Такого запису на скані немає.';

    const view = marks(reviewed({
      mine: {
        state: Review.Rejected, author: 'Olena', own: true, note,
      },
      theirs: {
        state: Review.Rejected, author: 'Bohdan', own: false, note,
      },
      silent: { state: Review.Rejected, author: 'Olena', own: true },
    }));

    expect(view.forRecord('mine')).toEqual({ kind: ChangeMark.RecordRejected, label: 'rejected', title: note });
    expect(view.noteOf('mine')).toBe(note);
    expect(view.forRecord('theirs')).toBe(null);
    expect(view.noteOf('theirs')).toBe(null);
    expect(view.forRecord('silent')?.title).toBe('It was rejected: change it and push it again, or remove it');

    const reworked = marks({
      ...reviewed({
        mine: {
          state: Review.Rejected, author: 'Olena', own: true, note,
        },
      }),
      changes: [change('mine', ChangeState.Local)],
    });

    expect(reworked.forRecord('mine')?.kind).toBe(ChangeMark.RecordRejected);
    expect(reworked.noteOf('mine')).toBe(note);
  });

  it('a review this version does not know is shown as it comes, in no tone of its own', () => {
    const view = marks(reviewed({ r1: { state: 'archived', author: null, own: false } }));

    expect(view.forRecord('r1')).toEqual({
      kind: ChangeMark.Unknown, label: 'archived', title: 'In the repository: archived',
    });

    expect(ChangeTones.of(ChangeMark.Unknown)).toBe(ChangeTone.Muted);
  });

  it('one chip a record: conflict, held, sent, suggestion rejected, outdated, then the review', () => {
    const all = (id: string): Change[] => [
      change(id, ChangeState.Outdated),
      change(id, ChangeState.Rejected, { kind: ChangeKind.Moved }),
      change(id, ChangeState.Waiting, { kind: ChangeKind.Moved }),
      change(id, ChangeState.Local, { kind: ChangeKind.Moved, heldCode: HeldCode.Awaiting }),
      change(id, ChangeState.Local, { kind: ChangeKind.Moved, heldCode: HeldCode.Behind }),
    ];

    const order = [ChangeMark.Conflict, ChangeMark.Held, ChangeMark.Sent,
      ChangeMark.Rejected, ChangeMark.Outdated, ChangeMark.NotReviewed];

    const view = marks({
      ...reviewed({
        c: waiting('O', true),
        h: waiting('O', true),
        l: waiting('O', true),
        x: waiting('O', true),
        o: waiting('O', true),
        n: waiting('O', false),
      }),
      changes: [
        ...all('c'), ...all('h'), ...all('l').slice(0, 4), ...all('x').slice(0, 2),
        ...all('o').slice(0, 1),
      ],
      conflicts: [conflict('c')],
    });

    expect(['c', 'h', 'l', 'x', 'o', 'n'].map((id) => view.forRecord(id)?.kind)).toEqual(order);
  });

  it("a part's status not reviewed marks its heading, another's even when changed here", () => {
    const view = marks({
      ...reviewed({}, { births: waiting('Olena', true), deaths: waiting('Bohdan', false) }),
      changes: [{
        kind: ChangeKind.Status, part: 'deaths', key: 'part:deaths', state: ChangeState.Local,
      }],
    });

    expect(view.forPart('births')).toBe(null);
    expect(view.forPart('deaths')?.kind).toBe(ChangeMark.NotReviewed);
    const theirs = marks(reviewed({}, { births: waiting('Bohdan', false) }));
    expect(theirs.forPart('births')?.label).toBe('not reviewed');
  });

  it('the chips of the review are quiet: not reviewed pending, rejected in the error tone', () => {
    expect(ChangeTones.of(ChangeMark.NotReviewed)).toBe(ChangeTone.Pending);
    expect(ChangeTones.of(ChangeMark.RecordRejected)).toBe(ChangeTone.Error);
    expect(ChangeTones.of(ChangeMark.Held)).toBe(ChangeTone.Notice);
  });

  it('a suggestion a moderator rejected, held for it, reads as rejected (as the panel says), not held', () => {
    const view = marks({
      changes: [change('r1', ChangeState.Rejected, { note: 'Ні.', heldCode: HeldCode.RejectedSuggestion })],
    });

    expect(view.forRecord('r1')).toEqual({ kind: ChangeMark.Rejected, label: 'suggestion rejected', title: 'Ні.' });
  });

  it('a rejected suggestion held for it wins over a change sent of the same record', () => {
    const view = marks({
      changes: [
        change('r1', ChangeState.Local, { kind: ChangeKind.Moved, heldCode: HeldCode.Awaiting }),
        change('r1', ChangeState.Rejected, { note: 'Ні.', heldCode: HeldCode.RejectedSuggestion }),
        change('r2', ChangeState.Rejected, { note: 'Ні.', heldCode: HeldCode.RejectedSuggestion }),
        change('r2', ChangeState.Local, { kind: ChangeKind.Moved, heldCode: HeldCode.Awaiting }),
      ],
    });

    expect(view.forRecord('r1')?.kind).toBe(ChangeMark.Rejected);
    expect(view.forRecord('r2')?.kind).toBe(ChangeMark.Rejected);
  });
});
