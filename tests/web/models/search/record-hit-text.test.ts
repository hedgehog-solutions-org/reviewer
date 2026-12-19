import { describe, expect, it } from 'vitest';

import { RecordType } from '@domain/book';
import { Match } from '@domain/search';
import type { RecordHit } from '@typings/repository';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import RecordHitText from '@models/search/record-hit-text';
import SearchFold from '@models/search/search-fold';
import { t } from '../../support/words';
import { tu } from '../../support/ukrainian-words';

const dates = (iso: string): string => `<${iso.slice(0, 10)}>`;

const hit = (book: string, record: string, more: Partial<RecordHit> = {}): RecordHit => ({
  book: {
    id: book, title: `Книга ${book}`, place: 'Домоткань', yearFrom: 1946, yearTo: 1950,
  },
  part: { id: 'births', title: 'Народження' },
  record: {
    id: record, no: '12', date: '11.01.1946', type: 'birth', year: 1946,
  },
  values: [
    { key: 'child', label: { uk: 'Дитина', en: 'Child' }, value: 'Бугай Марія' },
    { key: 'father', label: { uk: 'Батько', en: 'Father' }, value: '~~Бугай~~ Іван' },
    { key: 'mother', label: 'Мати', value: 'Ганна' },
  ],
  review: 'accepted',
  last: { at: '2026-11-27T10:00:00.000Z', by: 'Марія Коваленко', action: 'accepted' },
  written: {
    at: '2026-11-26T09:00:00.000Z', by: 'Іван', action: 'changed', email: 'ivan_petrenko_longname@example.org',
  },
  ...more,
});

const english = new RecordHitText(new Translator(), dates);

describe('RecordHitText', () => {
  it('a hit\'s row has its number and date for a headline, and its type apart, with its word', () => {
    const lines = english.lines(hit('b1', 'r1'), []);
    expect(lines.headline).toBe('№ 12 · 11.01.1946');
    expect([lines.type, lines.typeWord]).toEqual([RecordType.Birth, t('recordTypeBirth')]);
  });

  it('a record of no type, or of one that is none of the three, is of the other type', () => {
    const typeOf = (type?: string) => english.lines(hit('b1', 'r1', {
      record: type === undefined ? { id: 'r1' } : { id: 'r1', type },
    }), []);

    expect([typeOf(), typeOf('census'), typeOf('other')].map((lines) => [lines.type, lines.typeWord]))
      .toEqual(Array.from({ length: 3 }, () => [RecordType.Other, t('recordTypeOther')]));

    expect(typeOf('death').type).toBe(RecordType.Death);
  });

  it('at a looser match a value whose word only fits is matched, and the hit is close', () => {
    const lines = english.lines(hit('b1', 'r1'), SearchFold.words('ганни'), Match.Typos);
    expect(lines.values.filter((value) => value.matched).map((value) => value.value)).toEqual(['Ганна']);
    expect(lines.close).toBe(true);
    expect(english.lines(hit('b1', 'r1'), SearchFold.words('ганни')).values[0]?.matched).toBe(false);
  });

  it('a hit with every word asked found as typed is not close, though another word only fits', () => {
    const lines = english.lines(hit('b1', 'r1'), SearchFold.words('бугай ган'), Match.LongShot);
    expect(lines.close).toBe(false);
    expect(english.lines(hit('b1', 'r1'), SearchFold.words('бугаи')).close).toBe(false);
  });

  it('a hit\'s row shows the values the search matched first, doubt marks kept as written', () => {
    const lines = english.lines(hit('b1', 'r1'), SearchFold.words('іван'));

    expect(lines.values.map((value) => [value.label, value.value, value.matched])).toEqual([
      ['Father', '~~Бугай~~ Іван', true],
      ['Child', 'Бугай Марія', false],
      ['Мати', 'Ганна', false],
    ]);
  });

  it('a hit says who wrote it as a card does, with no address', () => {
    const lines = english.lines(hit('b1', 'r1'), []);
    expect(lines.last).toBe(`<2026-11-26> · ${t('lineWordChanged')} · Іван`);
    expect(JSON.stringify(lines)).not.toContain('@');
  });

  it('a hit that was accepted is reviewed, and is identified by its book and record', () => {
    const lines = english.lines(hit('b1', 'r1'), []);
    expect(lines.notReviewed).toBe(false);
    expect(lines.key).toBe('b1/r1');
    expect(RecordHitText.key(hit('b2', 'r7'))).toBe('b2/r7');
  });

  it('a label is in the interface\'s language, else English, else the first', () => {
    const uk = new RecordHitText(new Translator(Language.Ukrainian), dates);

    const lines = uk.lines(hit('b1', 'r1', {
      values: [
        { key: 'a', label: { uk: 'Дитина', en: 'Child' }, value: 'x' },
        { key: 'b', label: { en: 'Father', pl: 'Ojciec' }, value: 'y' },
        { key: 'c', label: { pl: 'Matka' }, value: 'z' },
      ],
    }), []);

    expect(lines.values.map((value) => value.label)).toEqual(['Дитина', 'Father', 'Matka']);
  });

  it('a record\'s type is named in the page\'s language', () => {
    const uk = new RecordHitText(new Translator(Language.Ukrainian), dates);
    expect(uk.lines(hit('b1', 'r1'), []).typeWord).toBe(tu('recordTypeBirth'));
  });

  it('a record with no date says its year instead', () => {
    const lines = english.lines(hit('b1', 'r1', { record: { id: 'r1', year: 1947 } }), []);
    expect(lines.headline).toBe('1947');
  });

  it('a record with no number, date, year or type has an empty headline', () => {
    expect(english.lines(hit('b1', 'r1', { record: { id: 'r1' } }), []).headline).toBe('');
  });

  it('a record still waiting for review says it is not reviewed', () => {
    expect(english.lines(hit('b1', 'r1', { review: 'waiting' }), []).notReviewed).toBe(true);
  });

  it('a record whose review state is unknown or rejected is not called not reviewed', () => {
    expect(english.lines(hit('b1', 'r1', { review: 'archived' }), []).notReviewed).toBe(false);
    expect(english.lines(hit('b1', 'r1', { review: 'rejected' }), []).notReviewed).toBe(false);
  });

  it('hits are grouped by book in the answer\'s order, a book seen again starting a new group', () => {
    const groups = RecordHitText.groups([hit('b1', 'r1'), hit('b1', 'r2'), hit('b2', 'r3'), hit('b1', 'r4')]);

    expect(groups.map((group) => [group.book.id, group.hits.map((one) => one.record.id)])).toEqual([
      ['b1', ['r1', 'r2']], ['b2', ['r3']], ['b1', ['r4']],
    ]);
  });

  it('no hits make no groups', () => {
    expect(RecordHitText.groups([])).toEqual([]);
  });

  it('a book\'s heading is its title, then its place and years', () => {
    expect(RecordHitText.heading(hit('b1', 'r1').book)).toEqual({
      title: 'Книга b1', detail: 'Домоткань · 1946–1950',
    });
  });

  it('a book with no title is headed by its id, and one of a single year names that year', () => {
    expect(RecordHitText.heading({
      id: 'b3', title: '', place: '', yearFrom: 1946, yearTo: 1946,
    })).toEqual({ title: 'b3', detail: '1946' });
  });

  it('a book of this computer is headed by its name where it has no title, with the years it gives', () => {
    expect(RecordHitText.headingOf({ title: '', place: 'Домоткань', yearFrom: 1946 }, 'births/1946'))
      .toEqual({ title: 'births/1946', detail: 'Домоткань · 1946' });

    expect(RecordHitText.headingOf({ title: 'Книга', place: '' }, 'x')).toEqual({ title: 'Книга', detail: '' });
  });

  it('a hit of this computer has its lines under the key it is given, with no review and no last line', () => {
    const { book, ...found } = hit('b1', 'r1', { review: 'waiting' });

    const local = {
      ...found, folder: '/books', name: 'own', book: { title: book.title, place: book.place },
    };

    const lines = english.localLines(local, 'the key', SearchFold.words('Бугай'));
    expect(lines.key).toBe('the key');
    expect(lines.notReviewed).toBe(false);
    expect(lines.last).toBe('');
    expect(lines.headline).toBe(english.lines(hit('b1', 'r1'), []).headline);
    expect(lines.values.filter((value) => value.matched).map((value) => value.key)).toEqual(['child', 'father']);
  });

  describe('a hit stays one compact row', () => {
    const many = hit('b1', 'r1', {
      values: ['Бугай Марія', 'Бугай Іван', 'Ганна', 'Петро', 'Хома', 'Іван Сидоренко'].map((value, n) => ({
        key: `k${n}`, label: `L${n}`, value,
      })),
    });

    const shown = (query: string): string[] => english.lines(many, SearchFold.words(query)).values
      .map((value) => value.value);

    it('the matched value, then the headline value, then the next, three in all', () => {
      expect(shown('ганна')).toEqual(['Ганна', 'Бугай Марія', 'Бугай Іван']);
    });

    it('the headline value is not shown twice when it was matched', () => {
      expect(shown('бугай')).toEqual(['Бугай Марія', 'Бугай Іван', 'Ганна']);
    });

    it('matched values come before the others', () => {
      expect(shown('іван')).toEqual(['Бугай Іван', 'Іван Сидоренко', 'Бугай Марія']);
    });

    it('a match is the start of a word, and a one-letter search matches every word it starts', () => {
      expect(shown('а')).toEqual(['Бугай Марія', 'Бугай Іван', 'Ганна']);
    });

    it('every value the search matched is shown, however many', () => {
      const all = hit('b1', 'r1', {
        values: ['Іван', 'Іван Петро', 'Іванна', 'Іванко'].map((value, n) => ({ key: `k${n}`, label: `L${n}`, value })),
      });

      expect(english.lines(all, SearchFold.words('іван')).values).toHaveLength(4);
    });

    it('a hit with fewer values than three shows them all', () => {
      const two = hit('b1', 'r1', { values: many.values.slice(0, 2) });
      expect(english.lines(two, []).values).toHaveLength(2);
    });
  });

  it('a hit with no written line has no line', () => {
    const { written, ...bare } = hit('b1', 'r1');
    expect(written).toBeDefined();
    const lines = english.lines(bare, []);
    expect(lines.last).toBe('');
  });

  it('the line of who wrote a hit is in the page\'s language', () => {
    const uk = new RecordHitText(new Translator(Language.Ukrainian), dates);
    expect(uk.lines(hit('b1', 'r1'), []).last).toBe(`<2026-11-26> · ${tu('lineWordChanged')} · Іван`);
  });
});
