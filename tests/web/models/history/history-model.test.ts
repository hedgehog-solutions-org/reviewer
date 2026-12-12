import { describe, expect, it } from 'vitest';

import { PartStatus } from '@domain/book';
import type { Entry, Part } from '@typings/book';
import { HistoryItem } from '@domain/history';
import type { HistoryEntry } from '@typings/history';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import HistoryModel from '@models/history/history-model';
import { t } from '../../support/words';

const record = (id: string, child?: string, no?: string) => ({
  id, scans: [], fields: child === undefined ? {} : { child }, ...no === undefined ? {} : { no },
});

const PART: Part = {
  id: 'births',
  title: 'Народження',
  status: PartStatus.Draft,
  fields: [{ key: 'child', label: { uk: 'Дитина' } }],
  records: [
    record('r1', 'Іваненко Іван', '11'),
    record('r2', 'Дунай __Володя__', '13'),
    record('r3', undefined, '14'),
    record('r4', 'Слабко Ганна'),
  ],
};

const ENTRIES: readonly Entry[] = PART.records.map((found) => ({ part: PART, record: found }));

const entry = (action: string, more: Partial<HistoryEntry> = {}): HistoryEntry => ({
  at: '2026-11-27T12:00:00.000Z', by: 'Olena', email: 'olena@example.org', action, ...more,
});

describe('HistoryModel', () => {
  it('entries are listed newest first, the repository gave them oldest first', () => {
    const rows = HistoryModel.rows([
      entry('created', { by: 'a' }), entry('changed', { by: 'b' }), entry('accepted', { by: 'c' }),
    ]);

    expect(rows.map((row) => row.entry.by)).toEqual(['c', 'b', 'a']);
  });

  it('listing does not reorder the list it was given', () => {
    const given = [entry('created', { by: 'a' }), entry('changed', { by: 'b' })];
    HistoryModel.rows(given);
    expect(given.map((one) => one.by)).toEqual(['a', 'b']);
  });

  it('a row unfolds when it has a version, a note or a diff', () => {
    const rows = HistoryModel.rows([
      entry('created'),
      entry('changed', { version: 2 }),
      entry('rejected', { note: 'No scan' }),
      entry('suggested', { diff: [{ path: 'date', after: '1946' }] }),
      entry('approved', { note: '', diff: [] }),
    ]);

    expect(rows.map((row) => row.unfolds)).toEqual([false, true, true, true, false]);
  });

  it('a suggestion is quiet, the rest are not', () => {
    const rows = HistoryModel.rows([entry('created'), entry('suggested')]);
    expect(rows.map((row) => row.suggested)).toEqual([true, false]);
  });

  it('what happened is said in the interface\'s words, in each language', () => {
    const actions = ['created', 'changed', 'suggested', 'approved', 'accepted', 'rejected', 'withdrawn', 'outdated', 'removed'];

    const said = (i18n: Translator) => (
      actions.map((action) => HistoryModel.action(entry(action), i18n)));

    expect(said(new Translator())).toHaveLength(9);
    expect(new Set(said(new Translator())).size).toBe(9);
    expect(said(new Translator(Language.Ukrainian))).not.toEqual(said(new Translator()));
  });

  it('an approval or acceptance by the author themself says so', () => {
    const en = new Translator();

    expect(HistoryModel.action(entry('approved', { selfApproved: true }), en))
      .toBe(t('historyApprovedOwn'));

    expect(HistoryModel.action(entry('accepted', { selfApproved: true }), en))
      .toBe(t('historyAcceptedOwn'));

    expect(HistoryModel.action(entry('approved', { selfApproved: false }), en))
      .toBe(t('historyApproved'));

    expect(HistoryModel.action(entry('changed', { selfApproved: true }), en))
      .toBe(t('historyChanged'));
  });

  it('an action this version does not know is shown as it came', () => {
    expect(HistoryModel.action(entry('archived'), new Translator())).toBe('archived');
  });

  it('a moment is told in the interface\'s language, and one that cannot be read, as it came', () => {
    const en = HistoryModel.when('2026-11-27T12:00:00.000Z', new Translator());
    const uk = HistoryModel.when('2026-11-27T12:00:00.000Z', new Translator(Language.Ukrainian));
    expect(en).toContain('2026');
    expect(uk).toContain('2026');
    expect(uk).not.toBe(en);
    expect(HistoryModel.when('last Tuesday', new Translator())).toBe('last Tuesday');
  });

  it('a record is titled by its number, as its card shows it, and its first field', () => {
    expect(HistoryModel.heading({ item: HistoryItem.Record, id: 'r2' }, ENTRIES, [PART])).toEqual({
      key: 'historyOfRecord',
      values: { title: '13 · Дунай __Володя__' },
      record: { no: '13', title: 'Дунай __Володя__' },
    });
  });

  it('a record with no number is titled by its first field alone, as the commit dialog titles it', () => {
    const heading = HistoryModel.heading({ item: HistoryItem.Record, id: 'r4' }, ENTRIES, [PART]);
    expect(heading.values?.title).toBe('Слабко Ганна');
    expect(heading.record).toEqual({ no: null, title: 'Слабко Ганна' });
  });

  it('a record with no first field is titled by its id; one the copy does not hold, by its id alone', () => {
    expect(HistoryModel.heading({ item: HistoryItem.Record, id: 'r3' }, ENTRIES, [PART]).values?.title).toBe('14 · r3');
    const unknown = HistoryModel.heading({ item: HistoryItem.Record, id: 'zz' }, ENTRIES, [PART]);
    expect(unknown.values?.title).toBe('zz');
    expect(unknown.record).toBeUndefined();
  });

  it('a record asked for with no id is titled by an empty id', () => {
    expect(HistoryModel.heading({ item: HistoryItem.Record, id: null }, ENTRIES, [PART]).values?.title).toBe('');
  });

  it("a part's status by the part's title, the title being its id when it has none", () => {
    expect(HistoryModel.heading({ item: HistoryItem.Status, id: 'births' }, ENTRIES, [PART])).toEqual({
      key: 'historyOfStatus', values: { part: 'Народження' },
    });

    expect(HistoryModel.heading({ item: HistoryItem.Status, id: 'x' }, ENTRIES, [PART]).values?.part).toBe('x');
    const bare: Part = { id: 'p', fields: [], records: [] };
    expect(HistoryModel.heading({ item: HistoryItem.Status, id: 'p' }, [], [bare]).values?.part).toBe('p');
    expect(HistoryModel.heading({ item: HistoryItem.Status, id: null }, [], []).values?.part).toBe('');
  });

  it("the description's has no title to name", () => {
    expect(HistoryModel.heading({ item: HistoryItem.Description, id: null }, ENTRIES, [PART]))
      .toEqual({ key: 'historyOfDescription' });
  });
});
