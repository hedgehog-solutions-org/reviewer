import { describe, expect, it } from 'vitest';

import type { Field } from '@typings/book';
import RecordDiff, { ValueKind } from '@domain/record-diff';

const FIELDS: readonly Field[] = [
  { key: 'child', label: { uk: 'Дитина', en: 'Child' } },
  { key: 'father', label: { uk: 'Батько' } },
  { key: 'mother', label: { en: 'Mother' } },
];

const record = (fields: Record<string, unknown>, more: Record<string, unknown> = {}) => ({
  id: 'aaaaaaaaaa01', type: 'birth', year: 1946, scans: ['001.jpg'], fields, ...more,
});

const withFields = (fields: Record<string, unknown>) => record(fields);

describe('RecordDiff', () => {
  describe('the rows of a record compared with itself', () => {
    it('start with the record’s own values, then the part’s fields in the part’s order', () => {
      const before = record({ mother: 'Марія', child: 'Іван' }, { no: '12' });
      const after = record({ child: 'Іван', mother: 'Марія', father: 'Петро' }, { no: '12' });
      const rows = RecordDiff.between(before, after, FIELDS, 'en');

      expect(rows.map((row) => row.key)).toEqual([
        'no', 'type', 'year', 'scans', 'fields.child', 'fields.father', 'fields.mother',
      ]);

      expect(rows.map((row) => row.label)).toEqual([
        'no', 'type', 'year', 'scans', 'Child', 'Батько', 'Mother',
      ]);
    });

    it('show no and date only where one side has them', () => {
      const rows = RecordDiff.between(
        record({ child: 'Іван' }, { no: '12', date: '' }),
        record({ child: 'Іван' }, { no: '13', date: '1946-03-02' }),
        FIELDS,
        'en',
      );

      expect(rows.slice(0, 2)).toEqual([
        {
          key: 'no', label: 'no', before: '12', after: '13', changed: true, hint: null,
        },
        {
          key: 'date', label: 'date', before: '', after: '1946-03-02', changed: true, hint: null,
        },
      ]);

      const without = RecordDiff.between(
        record({ child: 'Іван' }),
        record({ child: 'Іван' }),
        FIELDS,
        'en',
      );

      expect(without.some((row) => row.key === 'no' || row.key === 'date')).toBe(false);
    });

    it('name the record’s own values as asked, and show its scans joined', () => {
      const rows = RecordDiff.between(
        record({ child: 'Іван' }, { scans: ['001.jpg', '002.jpg'] }),
        record({ child: 'Іван' }, { scans: ['001.jpg'], year: 1947 }),
        FIELDS,
        'en',
        { no: '№', year: 'Year', scans: 'Scans' },
      );

      expect(rows.find((row) => row.key === 'scans')).toEqual({
        key: 'scans',
        label: 'Scans',
        before: '001.jpg, 002.jpg',
        after: '001.jpg',
        changed: true,
        hint: null,
      });

      expect(rows.find((row) => row.key === 'year')).toEqual({
        key: 'year', label: 'Year', before: '1946', after: '1947', changed: true, hint: null,
      });
    });

    it('put the fields the part does not declare last, labelled by their key', () => {
      const rows = RecordDiff.between(
        record({ child: 'Іван', godparent: 'Олена' }),
        record({ zeta: 'Я', child: 'Іван', godparent: 'Олена' }),
        FIELDS,
        'en',
      );

      expect(rows.slice(-2).map((row) => [row.key, row.label, row.before, row.after, row.changed]))
        .toEqual([
          ['fields.zeta', 'zeta', '', 'Я', true],
          ['fields.godparent', 'godparent', 'Олена', 'Олена', false],
        ]);
    });

    it('make a row of any other key the record has, labelled by its key', () => {
      const rows = RecordDiff.between(
        record({ child: 'Іван' }),
        record({ child: 'Іван' }, { note: 'на полях', place: { village: 'Домоткань' } }),
        FIELDS,
        'en',
      );

      expect(RecordDiff.changed(rows).map((row) => [row.key, row.label, row.before, row.after]))
        .toEqual([
          ['note', 'note', '', 'на полях'],
          ['place', 'place', '', '{"village":"Домоткань"}'],
        ]);
    });

    it('make no row of the record’s id or of its fields as a whole', () => {
      const rows = RecordDiff.between(
        record({ child: 'Іван' }),
        record({ child: 'Іван' }),
        FIELDS,
        'en',
      );

      expect(rows.some((row) => row.key === 'id' || row.key === 'fields')).toBe(false);
    });

    it('are none when neither side is a record', () => {
      expect(RecordDiff.between(null, null, [], 'en')).toEqual([]);
    });
  });

  describe('what counts as changed', () => {
    it('is a field that changed, was added or was emptied; equal fields are not', () => {
      const before = record({ child: 'Іван', father: 'Петро', mother: '__Марія__' });
      const after = record({ child: 'Іван', father: 'Павло', mother: '' });
      const rows = RecordDiff.between(before, after, FIELDS, 'uk');
      const row = (key: string) => rows.find((found) => found.key === key);

      expect(row('fields.child')).toEqual({
        key: 'fields.child',
        label: 'Дитина',
        before: 'Іван',
        after: 'Іван',
        changed: false,
        hint: null,
      });

      expect(row('fields.father')).toEqual({
        key: 'fields.father',
        label: 'Батько',
        before: 'Петро',
        after: 'Павло',
        changed: true,
        hint: null,
      });

      expect(row('fields.mother')?.before).toBe('__Марія__');
      expect(row('fields.mother')?.after).toBe('');
      expect(row('fields.mother')?.changed).toBe(true);
    });

    it('lists only the rows that differ', () => {
      const rows = RecordDiff.between(
        record({ child: 'Іван' }),
        record({ child: 'Іван', father: 'Петро' }),
        FIELDS,
        'uk',
      );

      expect(RecordDiff.changed(rows).map((found) => [found.key, found.before, found.after]))
        .toEqual([['fields.father', '', 'Петро']]);
    });

    it('is every value of a record that was added: its before side is empty', () => {
      const added = RecordDiff.between(null, record({ child: 'Іван' }, { no: '5' }), FIELDS, 'en');
      expect(added.every((row) => row.before === '')).toBe(true);

      expect(RecordDiff.changed(added).map((row) => row.key)).toEqual([
        'no', 'type', 'year', 'scans', 'fields.child',
      ]);
    });

    it('is every value of a record that was removed: its after side is empty', () => {
      const removed = RecordDiff.between(record({ child: 'Іван' }), null, FIELDS, 'en');
      expect(removed.every((row) => row.after === '')).toBe(true);
      expect(removed.find((row) => row.key === 'fields.child')?.before).toBe('Іван');
    });

    it('shows a value that is not text as it is written, never lost', () => {
      const rows = RecordDiff.between(
        record({ child: 'Іван' }),
        withFields({ child: 'Іван', count: 3 }),
        FIELDS,
        'en',
      );

      expect(rows.find((row) => row.key === 'fields.count')?.after).toBe('3');
    });

    it('treats scans in another order as changed, as the server compares lists in order', () => {
      const rows = RecordDiff.between(
        record({ child: 'Іван' }, { scans: ['001.jpg', '002.jpg'] }),
        record({ child: 'Іван' }, { scans: ['002.jpg', '001.jpg'] }),
        FIELDS,
        'en',
      );

      expect(rows.find((row) => row.key === 'scans')?.changed).toBe(true);
    });

    it('is nothing, and no hint on any row, for two equal records', () => {
      const rows = RecordDiff.between(
        record({ child: 'Іван' }),
        record({ child: 'Іван' }),
        FIELDS,
        'en',
      );

      expect(rows.find((row) => row.key === 'scans')?.changed).toBe(false);
      expect(rows.every((row) => row.hint === null)).toBe(true);
    });
  });

  describe('a hint says what each side is where two values read the same but are not', () => {
    it('tells a value absent from a value present but empty', () => {
      const rows = RecordDiff.between(
        record({ child: 'Іван' }, { no: '' }),
        record({ child: 'Іван', father: '' }),
        FIELDS,
        'en',
      );

      expect(rows.find((row) => row.key === 'no')).toEqual({
        key: 'no',
        label: 'no',
        before: '',
        after: '',
        changed: true,
        hint: [ValueKind.Empty, ValueKind.Absent],
      });

      const father = rows.find((row) => row.key === 'fields.father');
      expect(father?.changed).toBe(true);
      expect(father?.hint).toEqual([ValueKind.Absent, ValueKind.Empty]);
    });

    it('gives none for a value that is absent on both sides', () => {
      const rows = RecordDiff.between(
        record({ child: 'Іван' }),
        record({ child: 'Іван' }),
        FIELDS,
        'en',
      );

      const mother = rows.find((row) => row.key === 'fields.mother');
      expect(mother?.changed).toBe(false);
      expect(mother?.hint).toBeNull();
    });

    it('tells a number from the same digits as text', () => {
      const rows = RecordDiff.between(
        record({ child: 'Іван' }),
        record({ child: 'Іван' }, { year: '1946' }),
        FIELDS,
        'en',
      );

      const year = rows.find((row) => row.key === 'year');
      expect(year?.changed).toBe(true);
      expect(year?.hint).toEqual([ValueKind.Number, ValueKind.Text]);
    });

    it('tells a number inside a field from the same digits as text', () => {
      const rows = RecordDiff.between(
        withFields({ child: 'Іван', count: 3 }),
        withFields({ child: 'Іван', count: '3' }),
        FIELDS,
        'en',
      );

      const count = rows.find((row) => row.key === 'fields.count');
      expect([count?.before, count?.after, count?.changed]).toEqual(['3', '3', true]);
      expect(count?.hint).toEqual([ValueKind.Number, ValueKind.Text]);
    });

    it('is not needed where the text already shows the difference', () => {
      const rows = RecordDiff.between(
        record({ child: 'Іван' }),
        record({ child: 'Петро' }),
        FIELDS,
        'en',
      );

      expect(rows.find((row) => row.key === 'fields.child')?.hint).toBeNull();
    });

    it('names every kind of value there is', () => {
      const kinds = (was: unknown, now: unknown) => RecordDiff.between(
        withFields({ x: was }),
        withFields({ x: now }),
        [],
        'en',
      ).find((row) => row.key === 'fields.x')?.hint;

      expect(kinds(true, 'true')).toEqual([ValueKind.Boolean, ValueKind.Text]);
      expect(kinds(['a'], 'a')).toEqual([ValueKind.List, ValueKind.Text]);
      expect(kinds({ a: 1 }, '{"a":1}')).toEqual([ValueKind.Other, ValueKind.Text]);
      expect(kinds([], '')).toEqual([ValueKind.Empty, ValueKind.Empty]);
    });
  });

  describe('two raw values are the same as the server judges them', () => {
    it('whatever the order of an object’s keys, and through nested values', () => {
      expect(RecordDiff.equal({ a: 1, b: [1, { c: 'x' }] }, { b: [1, { c: 'x' }], a: 1 })).toBe(true);
    });

    it('only if a key absent is not the same as an empty one', () => {
      expect(RecordDiff.equal({ a: 1 }, { a: 1, b: undefined })).toBe(false);
      expect(RecordDiff.equal(undefined, '')).toBe(false);
    });

    it('with lists compared in order', () => {
      expect(RecordDiff.equal([1, 2], [2, 1])).toBe(false);
    });

    it('with a boolean never the same as a number', () => {
      expect(RecordDiff.equal(true, 1)).toBe(false);
      expect(RecordDiff.equal(0, false)).toBe(false);
    });

    it('with numbers by their value, so a whole number and its float are the same', () => {
      expect(RecordDiff.equal(2, 2.0)).toBe(true);

      expect(RecordDiff.equal(
        record({ child: 'Іван' }).year,
        1946.0,
      )).toBe(true);
    });

    it('with null equal to null', () => {
      expect(RecordDiff.equal(null, null)).toBe(true);
    });

    it('with a boolean and a number in a field different as well', () => {
      const rows = RecordDiff.between(
        withFields({ child: 'Іван', flag: 1 }),
        withFields({ child: 'Іван', flag: true }),
        FIELDS,
        'en',
      );

      expect(rows.find((row) => row.key === 'fields.flag')?.changed).toBe(true);
    });

    it('with a whole year and its float the same in a record', () => {
      const rows = RecordDiff.between(
        record({ child: 'Іван' }),
        record({ child: 'Іван' }, { year: 1946.0 }),
        FIELDS,
        'en',
      );

      expect(rows.find((row) => row.key === 'year')?.changed).toBe(false);
    });
  });

  describe('the book’s description compared with itself', () => {
    it('shows only the keys that differ, as text or compact JSON, labelled by key', () => {
      const rows = RecordDiff.header(
        {
          title: 'Книга', yearFrom: 1946, archive: { name: 'ДАДО' }, same: 'x', scans: ['a'],
        },
        {
          title: 'Книга с. Домоткань',
          yearFrom: 1946,
          archive: { name: 'ДАДО', fonds: 'Р-1' },
          same: 'x',
          extra: true,
        },
      );

      expect(rows.map((row) => [row.key, row.label, row.before, row.after, row.changed])).toEqual([
        ['header.title', 'title', 'Книга', 'Книга с. Домоткань', true],
        ['header.archive', 'archive', '{"name":"ДАДО"}', '{"name":"ДАДО","fonds":"Р-1"}', true],
        ['header.scans', 'scans', '["a"]', '', true],
        ['header.extra', 'extra', '', 'true', true],
      ]);
    });

    it('is nothing when neither side is a description', () => {
      expect(RecordDiff.header(null, undefined)).toEqual([]);
    });

    it('says what each side is where a change leaves the text the same', () => {
      const [row] = RecordDiff.header({ year: 1946 }, { year: '1946' });
      expect(row?.hint).toEqual([ValueKind.Number, ValueKind.Text]);
    });
  });
});
