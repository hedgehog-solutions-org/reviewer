import { describe, expect, it } from 'vitest';
import { ChangeKind, ChangeState, Review } from '@domain/sync';
import type { SyncView } from '@typings/sync';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import { ChangeMark } from '@models/commit/change-tones';
import DrawnMarks, { NO_MARKS } from '@pages/review/models/drawn-marks';
import { LocalEdgeKind } from '@pages/review/models/local-edges';
import { linked } from '../../../support/sync-views';

const i18n = new Translator();
const dates = (iso: string) => iso.slice(0, 10);
const IDS = Array.from({ length: 50 }, (_, n) => `r${n}`);
const CREATED = { at: '2026-11-27T10:00:00.000Z', by: 'Олена', action: 'created' };
const ALL_CREATED = Object.fromEntries(IDS.map((id) => [id, CREATED]));

const BEFORE = linked({
  last: { records: ALL_CREATED, parts: {}, description: null },
  written: { records: ALL_CREATED, parts: {}, description: null },
});

const editedR7 = (view: SyncView): SyncView => ({
  ...view,
  changes: [{
    kind: ChangeKind.Edit, record: 'r7', key: 'record:r7', part: 'births', state: ChangeState.Local,
  }],
  changedHere: { records: ['r7'], parts: [], description: false },
});

const changed = (
  drawn: DrawnMarks,
  before: SyncView,
  after: SyncView,
  { words = i18n, book = 'a' }: { words?: Translator; book?: string } = {},
) => {
  const first = drawn.of(before, i18n, dates, 'a');
  const shown = IDS.map((id) => first.record(id));
  const next = drawn.of(after, words, dates, book);

  return IDS.filter((id, n) => next.record(id) !== shown[n]);
};

describe('what is drawn on each card and heading', () => {
  it('a view that changes one record changes the marks of that one card only', () => {
    expect(changed(new DrawnMarks(), BEFORE, editedR7(BEFORE))).toEqual(['r7']);
  });

  it('the same view again changes no card', () => {
    expect(changed(new DrawnMarks(), BEFORE, BEFORE)).toEqual([]);
  });

  it('a chip, a line, a note and an edge are told apart', () => {
    const drawn = new DrawnMarks();
    const marks = drawn.of(editedR7(BEFORE), i18n, dates, 'a').record('r7');
    expect(marks.edge?.kind).toBe(LocalEdgeKind.Changed);
    expect(marks.line?.text).toContain('2026-11-27');
    expect(marks.mark).toBeNull();
    expect(marks.note).toBeNull();
  });

  it('a moderator\'s note on a rejected record of this account is drawn with it', () => {
    const view = linked({
      review: {
        records: {
          r1: {
            state: Review.Rejected, author: 'M', own: true, note: 'Ні.',
          },
        },
        parts: {},
        description: null,
      },
    });

    const marks = new DrawnMarks().of(view, i18n, dates, 'a').record('r1');
    expect(marks.mark?.kind).toBe(ChangeMark.RecordRejected);
    expect(marks.note).toBe('Ні.');
  });

  it('a note that changes changes the card', () => {
    const rejected = (note: string): SyncView => linked({
      review: {
        records: {
          r1: {
            state: Review.Rejected, author: 'M', own: true, note,
          },
        },
        parts: {},
        description: null,
      },
    });

    const drawn = new DrawnMarks();
    const before = drawn.of(rejected('Ні.'), i18n, dates, 'a').record('r1');
    expect(drawn.of(rejected('Ні'), i18n, dates, 'a').record('r1')).not.toBe(before);
  });

  it('a part\'s heading has the chip, line and edge of its status', () => {
    const view = linked({
      changes: [{
        kind: ChangeKind.Status, part: 'p1', key: 'part:p1', state: ChangeState.Rejected,
      }],
      changedHere: { records: [], parts: ['p1'], description: false },
      written: { records: {}, parts: { p1: CREATED }, description: null },
    });

    const marks = new DrawnMarks().of(view, i18n, dates, 'a').part('p1');
    expect(marks.mark?.kind).toBe(ChangeMark.Rejected);
    expect(marks.edge?.kind).toBe(LocalEdgeKind.Changed);
    expect(marks.line).not.toBeNull();
  });

  it('a record the repository says nothing of is drawn with no chip, line, note or edge', () => {
    expect(new DrawnMarks().of(BEFORE, i18n, dates, 'a').record('elsewhere')).toBe(NO_MARKS);
  });

  it('no view draws nothing on any card or heading', () => {
    const marks = new DrawnMarks().of(null, i18n, dates, 'a');
    expect(marks.record('r1')).toBe(NO_MARKS);
    expect(marks.part('p1')).toBe(NO_MARKS);
  });

  it('another language draws every card again', () => {
    const ukrainian = new Translator(Language.Ukrainian);
    expect(changed(new DrawnMarks(), BEFORE, BEFORE, { words: ukrainian })).toEqual(IDS);
  });

  it('the marks of a book left are not kept for the book opened next', () => {
    expect(changed(new DrawnMarks(), BEFORE, BEFORE, { book: 'b' })).toEqual(IDS);
  });
});
