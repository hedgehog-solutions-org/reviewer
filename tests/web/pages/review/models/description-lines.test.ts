import { describe, expect, it } from 'vitest';

import { PartStatus } from '@domain/book';
import type { Part } from '@typings/book';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import DescriptionLines from '@pages/review/models/description-lines';
import { t } from '../../../support/words';

const part = (id: string, title: string): Part => ({
  id, title, status: PartStatus.Draft, fields: [{ key: 'child', label: { uk: 'Дитина', en: 'Child' } }], records: [],
});

const PARTS: readonly Part[] = [part('deaths', 'Смерті'), part('births', 'Народження')];
const en = new Translator();
const uk = new Translator(Language.Ukrainian);

describe('DescriptionLines', () => {
  it('the keys of the header that differ, labelled as the details form labels them', () => {
    const lines = DescriptionLines.of(
      { title: 'Книга', authors: [{ name: 'Олена' }], yearTo: 1946 },
      { title: 'Метрична книга', authors: [{ name: 'Олена' }, { name: 'Марія' }] },
      PARTS,
      en,
    );

    expect(lines.rows.map((row) => [row.label, row.before, row.after])).toEqual([
      [t('detailsLabelTitle'), 'Книга', 'Метрична книга'],
      [t('detailsSectionAuthors'), 'Олена', 'Олена, Марія'],
      [t('detailsLabelYearTo'), '1946', '—'],
    ]);

    expect(lines.words).toEqual([]);
  });

  it('a part’s definition by its title; parts added, dropped and put in another order in words', () => {
    const lines = DescriptionLines.of(
      {
        parts: {
          births: { title: 'Народженя' },
          marriages: { id: 'marriages', title: 'Шлюби', fields: [] },
        },
        partOrder: ['births', 'marriages'],
      },
      {
        parts: {
          births: { title: 'Народження', place: 'Домоткань' },
          deaths: { id: 'deaths', title: 'Смерті', fields: [{ key: 'name', label: { en: 'Name' } }] },
        },
        partOrder: ['deaths', 'births'],
      },
      PARTS,
      en,
    );

    expect(lines.rows.map((row) => [row.label, row.before, row.after])).toEqual([
      [`Народження · ${t('detailsLabelTitle')}`, 'Народженя', 'Народження'],
      [`Народження · ${t('detailsLabelPlace')}`, '—', 'Домоткань'],
    ]);

    expect(lines.words).toEqual([
      t('descriptionPartAdded', { part: 'Смерті' }),
      t('descriptionPartDropped', { part: 'Шлюби' }),
    ]);
  });

  it('parts put in another order (and nothing else) are said with the new order', () => {
    const lines = DescriptionLines.of(
      { partOrder: ['births', 'deaths'] },
      { partOrder: ['deaths', 'births'] },
      PARTS,
      uk,
    );

    expect(lines.rows).toEqual([]);
    expect(lines.words).toEqual([uk.t('descriptionPartsOrder', { parts: 'Смерті, Народження' })]);
  });

  it('a part’s fields are said by their labels; a value this version does not know, as text', () => {
    const lines = DescriptionLines.of(
      { parts: { births: { fields: [{ key: 'child', label: { en: 'Child' } }] } }, 'x-note': 'a' },
      { parts: { births: { fields: [{ key: 'child', label: { en: 'Child' } }, { key: 'mother', label: { en: 'Mother' } }] } } },
      PARTS,
      en,
    );

    expect(lines.rows.map((row) => [row.label, row.before, row.after])).toEqual([
      ['x-note', 'a', '—'],
      ['Народження · Fields', 'Child', 'Child, Mother'],
    ]);
  });

  it('a field whose label is not an object is said as text', () => {
    const lines = DescriptionLines.of(
      { parts: { births: { fields: [] } } },
      { parts: { births: { fields: [{ key: 'child', label: 'Child' }] } } },
      PARTS,
      en,
    );

    expect(lines.rows.map((row) => row.after)).toEqual(['{"key":"child","label":"Child"}']);
  });

  it('a part with no title is named by its id in the words about it', () => {
    const lines = DescriptionLines.of(
      { parts: {} },
      { parts: { baptisms: { id: 'baptisms', fields: [] } } },
      PARTS,
      en,
    );

    expect(lines.words).toEqual([t('descriptionPartAdded', { part: 'baptisms' })]);
  });

  it('a header with nothing that differs says nothing', () => {
    const lines = DescriptionLines.of({}, {}, PARTS, en);
    expect(lines).toEqual({ rows: [], words: [] });
  });

  it('a description that is not an object is read as empty', () => {
    const lines = DescriptionLines.of(null, 'x', PARTS, en);
    expect(lines).toEqual({ rows: [], words: [] });
  });

  it('parts that keep their order among themselves are not said to be reordered', () => {
    const lines = DescriptionLines.of(
      { partOrder: ['births', 'deaths'] },
      { partOrder: ['births', 'marriages', 'deaths'] },
      PARTS,
      en,
    );

    expect(lines.words).toEqual([]);
  });
});
