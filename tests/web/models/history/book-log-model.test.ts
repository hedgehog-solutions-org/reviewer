import { describe, expect, it } from 'vitest';

import BookDocument, { PartStatus } from '@domain/book';
import type { Part } from '@typings/book';
import { HistoryItem } from '@domain/history';
import type { LogEntry } from '@typings/history';
import { Translator } from '@i18n/translator';
import BookLogModel from '@models/history/book-log-model';
import { t } from '../../support/words';

const i18n = new Translator();

const PART: Part = {
  id: 'births',
  title: 'Births',
  status: PartStatus.Draft,
  fields: [{ key: 'child', label: { uk: 'Дитина' } }],
  records: [
    ...Array.from({ length: 14 }, (_, index) => ({
      id: `r${index + 1}`, no: String(index + 7), scans: [], fields: { child: `c${index + 1}` },
    })),
    { id: 'r15', scans: [], fields: { child: 'Дунай __Володя__' } },
  ],
};

const document = new BookDocument({ title: 'Book', parts: [PART] });

const model = (doc: BookDocument | null = document): BookLogModel => (
  new BookLogModel(doc, i18n, (iso) => `at ${iso}`));

const entry = (item: string, more: Partial<LogEntry> = {}): LogEntry => ({
  at: '2026-11-27T12:00:00.000Z', by: 'Ivan', action: 'changed', item, ...more,
});

describe('BookLogModel', () => {
  it('a record the document holds is its number, as its card shows it, and its title', () => {
    const row = model().row(entry(HistoryItem.Record, { record: 'r14', title: 'Дунай __Володя__' }));
    expect(row.about).toBe('20 · Дунай __Володя__');
    expect(row.no).toBe('20');
    expect(row.title).toBe('Дунай __Володя__');
    expect(row.inBook).toBe(true);
    expect(row.record).toBe('r14');
  });

  it('a held record with no number is its title alone, as the commit dialog titles it', () => {
    const row = model().row(entry(HistoryItem.Record, { record: 'r15' }));
    expect(row.about).toBe('Дунай __Володя__');
    expect(row.no).toBeNull();
    expect(row.title).toBe('Дунай __Володя__');
    expect(row.inBook).toBe(true);
  });

  it('a held record whose part has no field is titled by its id', () => {
    const bare = new BookDocument({
      parts: [{ id: 'p', fields: [], records: [{ id: 'q1', scans: [], fields: {} }] }],
    });

    expect(model(bare).row(entry(HistoryItem.Record, { record: 'q1' })).about).toBe('q1');
  });

  it('a record the document does not hold is its title alone, or says it is not in this copy', () => {
    const titled = model().row(entry(HistoryItem.Record, { record: 'zz', title: 'Дунай Володимир' }));
    expect(titled.about).toBe('Дунай Володимир');
    expect(titled.title).toBe('Дунай Володимир');
    expect(titled.no).toBeNull();
    expect(titled.inBook).toBe(false);
    const bare = model().row(entry(HistoryItem.Record, { record: 'zz' }));
    expect(bare.about).toBe(t('logRecordUnknown'));
    expect(bare.title).toBeNull();
    expect(bare.inBook).toBe(false);
    expect(model(null).row(entry(HistoryItem.Record, { record: 'r1' })).inBook).toBe(false);
  });

  it('a record entry with no record id is not in the book and has no number', () => {
    const row = model().row(entry(HistoryItem.Record));
    expect(row.record).toBeNull();
    expect(row.inBook).toBe(false);
    expect(row.no).toBeNull();
  });

  it("a status is its part: the document's title, else the part's id", () => {
    expect(model().row(entry(HistoryItem.Status, { part: 'births', title: 'Births' })).about).toBe(t('logStatus', { part: 'Births' }));
    expect(model().row(entry(HistoryItem.Status, { part: 'births' })).title).toBeNull();
    expect(model().row(entry(HistoryItem.Status, { part: 'x' })).about).toBe(t('logStatus', { part: 'x' }));
    expect(model().row(entry(HistoryItem.Status, { part: 'births' })).inBook).toBe(false);
    expect(model(null).row(entry(HistoryItem.Status, { part: 'births' })).about).toBe(t('logStatus', { part: 'births' }));
    expect(model().row(entry(HistoryItem.Status)).about).toBe(t('logStatus', { part: '' }));
  });

  it("a description entry says it is the book's description", () => {
    const row = model().row(entry(HistoryItem.Description));
    expect(row.about).toBe(t('logDescription'));
    expect(row.record).toBeNull();
  });

  it('an action and an item this version does not know are shown as they came', () => {
    const row = model().row(entry('shelf', { action: 'archived' }));
    expect(row.what).toBe('archived');
    expect(row.about).toBe('shelf');
    expect(row.inBook).toBe(false);
  });

  it('a row has its words, time, who and address', () => {
    const row = model().row(entry(HistoryItem.Description, { email: 'i@x.org', action: 'accepted' }));
    expect(row.what).toBe(t('historyAccepted'));
    expect(row.when).toBe('at 2026-11-27T12:00:00.000Z');
    expect(row.who).toBe('Ivan');
    expect(row.email).toBe('i@x.org');
    expect(model().row(entry(HistoryItem.Description)).email).toBeNull();
  });

  it('arrows, Home and End move the selection and stop at the ends', () => {
    expect(BookLogModel.move(0, 5, 'ArrowDown')).toBe(1);
    expect(BookLogModel.move(4, 5, 'ArrowDown')).toBe(4);
    expect(BookLogModel.move(0, 5, 'ArrowUp')).toBe(0);
    expect(BookLogModel.move(3, 5, 'ArrowUp')).toBe(2);
    expect(BookLogModel.move(2, 5, 'Home')).toBe(0);
    expect(BookLogModel.move(2, 5, 'End')).toBe(4);
  });

  it('a key that does not move the selection, or an empty list, gives no move', () => {
    expect(BookLogModel.move(2, 5, 'a')).toBeNull();
    expect(BookLogModel.move(0, 0, 'ArrowDown')).toBeNull();
  });

  it('the next page is wanted near the end of the list, or when it does not fill', () => {
    const near = { scrollTop: 800, clientHeight: 300, scrollHeight: 1200 };
    const far = { scrollTop: 0, clientHeight: 300, scrollHeight: 1200 };
    const short = { scrollTop: 0, clientHeight: 300, scrollHeight: 250 };
    expect(BookLogModel.wantsMore(near, 'c')).toBe(true);
    expect(BookLogModel.wantsMore(far, 'c')).toBe(false);
    expect(BookLogModel.wantsMore(short, 'c')).toBe(true);
    expect(BookLogModel.wantsMore(near, null)).toBe(false);
  });

  it('the next page is wanted at exactly the near distance from the end, not a pixel further', () => {
    const at = (left: number) => ({ scrollTop: 0, clientHeight: 300, scrollHeight: 300 + left });
    expect(BookLogModel.wantsMore(at(BookLogModel.NEAR), 'c')).toBe(true);
    expect(BookLogModel.wantsMore(at(BookLogModel.NEAR + 1), 'c')).toBe(false);
  });

  it('paging ends at an empty page, at a cursor that repeats, and at no cursor', () => {
    expect(BookLogModel.nextAfter(100, 'c2', 'c1')).toBe('c2');
    expect(BookLogModel.nextAfter(100, 'c2', null)).toBe('c2');
    expect(BookLogModel.nextAfter(0, 'c2', 'c1')).toBeNull();
    expect(BookLogModel.nextAfter(100, 'c1', 'c1')).toBeNull();
    expect(BookLogModel.nextAfter(100, null, 'c1')).toBeNull();
  });
});
