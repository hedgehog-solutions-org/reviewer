import { describe, expect, it } from 'vitest';

import { PartStatus } from '@domain/book';
import type { Part } from '@typings/book';
import { HistoryItem } from '@domain/history';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import DiffLines from '@models/history/diff-lines';
import { t } from '../../support/words';
import { tu } from '../../support/ukrainian-words';

const PART_TITLE = 'Народження';
const CHILD = { uk: 'Дитина', en: 'Child' };

const PARTS: readonly Part[] = [{
  id: 'births',
  title: PART_TITLE,
  status: PartStatus.Draft,
  fields: [{ key: 'child', label: CHILD }],
  records: [],
}];

const en = new Translator();
const uk = new Translator(Language.Ukrainian);

const shown = (rows: ReturnType<typeof DiffLines.rows>) => (
  rows.map((row) => [row.label, row.before, row.after]));

describe('DiffLines', () => {
  it("a record's field is labelled by its part's field, in the interface's language", () => {
    const labels = DiffLines.labeller(HistoryItem.Record, 'births', PARTS, en);

    expect(shown(DiffLines.rows([
      { path: 'fields.child', before: 'Дунай __Володя__', after: 'Дунай Володимир' },
    ], labels))).toEqual([[CHILD.en, 'Дунай __Володя__', 'Дунай Володимир']]);

    const ukLabels = DiffLines.labeller(HistoryItem.Record, 'births', PARTS, uk);
    expect(ukLabels('fields.child')).toBe(CHILD.uk);
    expect(ukLabels('date')).toBe(tu('recordDate'));
  });

  it('a field the part does not have, and a key of a record this version does not know, are shown as they come', () => {
    const labels = DiffLines.labeller(HistoryItem.Record, 'births', PARTS, en);
    expect(labels('fields.father')).toBe('father');
    expect(labels('x-shelf')).toBe('x-shelf');
    expect(DiffLines.labeller(HistoryItem.Record, null, PARTS, en)('fields.child')).toBe('child');
  });

  it('a side the key is absent on is “—”: a date added, a date removed, a removal’s every key', () => {
    const labels = DiffLines.labeller(HistoryItem.Record, 'births', PARTS, en);

    expect(shown(DiffLines.rows([
      { path: 'date', after: '11.01.1946' },
      { path: 'date', before: '11.01.1946' },
      { path: 'scans', before: ['a1', 'a2'] },
      { path: 'year', before: 1946, after: 1947 },
    ], labels))).toEqual([
      [t('recordDate'), '—', '11.01.1946'],
      [t('recordDate'), '11.01.1946', '—'],
      [t('recordScans'), 'a1, a2', '—'],
      [t('recordYear'), '1946', '1947'],
    ]);

    const [row] = DiffLines.rows([{ path: 'date', after: 'x' }], labels);
    expect(row?.key).toBe('date');
    expect(DiffLines.absent(row?.before ?? '')).toBe(true);
    expect(DiffLines.absent(row?.after ?? '')).toBe(false);
  });

  it('every row is a changed one with no hint', () => {
    const [row] = DiffLines.rows([{ path: 'year', before: 1, after: 2 }], (path) => path);
    expect(row).toMatchObject({ changed: true, hint: null });
  });

  it('a value the caller words is shown in those words, one it passes is shown as text, and an absent side is not asked', () => {
    const asked: string[] = [];

    const rows = DiffLines.rows(
      [{ path: 'a', before: 1 }, { path: 'b', before: 2, after: 3 }],
      (path) => path,
      (path, value) => {
        asked.push(`${path}:${String(value)}`);

        return path === 'a' ? 'one' : null;
      },
    );

    expect(shown(rows)).toEqual([['a', 'one', '—'], ['b', '2', '3']]);
    expect(asked).toEqual(['a:1', 'b:2', 'b:3']);
  });

  it('a value is shown as text: plain values as they are, a list of them joined, anything else as compact JSON', () => {
    const rows = DiffLines.rows([
      { path: 'a', before: true, after: null },
      { path: 'b', before: [1, 'x', false], after: [{ k: 1 }] },
      { path: 'c', before: { k: [1] }, after: undefined },
      { path: 'd', before: [null] },
    ], (path) => path);

    expect(shown(rows)).toEqual([
      ['a', 'true', ''],
      ['b', '1, x, false', '[{"k":1}]'],
      ['c', '{"k":[1]}', ''],
      ['d', '', '—'],
    ]);
  });

  it("a part's status in the interface's words", () => {
    const labels = DiffLines.labeller(HistoryItem.Status, 'births', PARTS, en);

    expect(
      shown(DiffLines.rows([{ path: 'status', before: 'done', after: 'draft' }], labels, DiffLines.values(en))),
    ).toEqual([[t('changeStatus'), t('done'), t('draft')]]);

    expect(
      shown(DiffLines.rows([{ path: 'status', before: 'archived' }], labels, DiffLines.values(uk))),
    ).toEqual([[t('changeStatus'), 'archived', '—']]);

    expect(labels('x-other')).toBe('x-other');
  });

  it('the description: a header key, a key of a part, a part, the parts’ order; anything else as it comes', () => {
    const labels = DiffLines.labeller(HistoryItem.Description, null, PARTS, en);

    expect(shown(DiffLines.rows([
      { path: 'title', before: 'Книга', after: 'Метрична книга' },
      { path: 'parts.births.title', before: 'Народженя', after: 'Народження' },
      { path: 'parts.deaths', after: { id: 'deaths', title: 'Смерті' } },
      { path: 'parts', before: ['births'], after: ['births', 'deaths'] },
      { path: 'x-source', before: 'a' },
      { path: 'parts.gone.place', before: 'Село' },
    ], labels, DiffLines.values(en, PARTS)))).toEqual([
      [t('detailsLabelTitle'), 'Книга', 'Метрична книга'],
      [`${PART_TITLE} · ${t('detailsLabelTitle')}`, 'Народженя', PART_TITLE],
      [t('diffPart', { part: 'deaths' }), '—', 'Смерті'],
      [t('detailsSectionParts'), PART_TITLE, `${PART_TITLE}, deaths`],
      ['x-source', 'a', '—'],
      [`gone · ${t('detailsLabelPlace')}`, 'Село', '—'],
    ]);

    const ukLabels = DiffLines.labeller(HistoryItem.Description, null, PARTS, uk);
    expect(ukLabels('parts.births.yearFrom')).toBe(`${PART_TITLE} · ${tu('detailsLabelYearFrom')}`);
    expect(ukLabels('authors')).toBe(tu('detailsSectionAuthors'));
    expect(ukLabels('fields.child')).toBe('fields.child');
  });

  it('a key of a part this version does not know is shown after the part, as it comes', () => {
    const labels = DiffLines.labeller(HistoryItem.Description, null, PARTS, en);
    expect(labels('parts.births.x-shelf.deep')).toBe(`${PART_TITLE} · x-shelf.deep`);
  });

  it('a part with no title in the document is named by its id', () => {
    const bare: readonly Part[] = [{ id: 'p', fields: [], records: [] }];
    const labels = DiffLines.labeller(HistoryItem.Description, null, bare, en);
    expect(labels('parts.p.title')).toBe(`p · ${t('detailsLabelTitle')}`);
    expect(DiffLines.values(en, bare)('parts', ['p'])).toBe('p');
  });

  it('authors are named, and a part is said by its title, never as raw data', () => {
    const labels = DiffLines.labeller(HistoryItem.Description, null, PARTS, en);
    const values = DiffLines.values(en, PARTS);

    expect(shown(DiffLines.rows([
      { path: 'authors', before: [{ name: 'Олена', role: 'transcriber' }], after: [{ name: 'Олена' }, { name: 'Марія' }] },
      { path: 'partOrder', before: ['births', 'gone'], after: ['gone', 'births'] },
      { path: 'parts.births', before: { title: 'Народження', fields: [] } },
      { path: 'parts.untitled', after: { fields: [] } },
    ], labels, values))).toEqual([
      [t('detailsSectionAuthors'), 'Олена', 'Олена, Марія'],
      ['partOrder', `${PART_TITLE}, gone`, `gone, ${PART_TITLE}`],
      [t('diffPart', { part: PART_TITLE }), PART_TITLE, '—'],
      [t('diffPart', { part: 'untitled' }), '—', 'untitled'],
    ]);

    const record = DiffLines.labeller(HistoryItem.Record, 'births', PARTS, en);

    expect(shown(DiffLines.rows([{ path: 'part', before: 'births', after: 'deaths' }], record, values))).toEqual([
      [t('recordPart'), PART_TITLE, 'deaths'],
    ]);
  });

  it('an author with no name, and a part id that is not text, are shown as text', () => {
    const values = DiffLines.values(en, PARTS);
    expect(values('authors', [{ role: 'x' }, 'Ольга', { name: 3 }])).toBe('{"role":"x"}, Ольга, {"name":3}');
    expect(values('parts', [7, null])).toBe('7, ');
    expect(values('authors', 'Ольга')).toBeNull();
    expect(values('parts', 'births')).toBeNull();
    expect(values('year', 1946)).toBeNull();
    expect(values('parts.births', 'text')).toBeNull();
    expect(values('parts.births', null)).toBeNull();
  });
});
