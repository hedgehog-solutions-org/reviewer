import { describe, expect, it } from 'vitest';

import type { BookRecord } from '@typings/book';
import RecordValues from '@domain/record-values';

const record = (): BookRecord => ({
  id: 'r', no: '1', scans: [], fields: { child: 'Іван' },
});

describe('RecordValues', () => {
  describe('the values of one record, by key', () => {
    it('are read from the record by "no" and "date", from its fields by "fields.<key>"', () => {
      const values = new RecordValues(record());
      expect(values.get('no')).toBe('1');
      expect(values.get('fields.child')).toBe('Іван');
    });

    it('read as empty text where the record has no such value', () => {
      const values = new RecordValues(record());
      expect(values.get('date')).toBe('');
      expect(values.get('fields.father')).toBe('');
    });

    it('are written to a field by "fields.<key>"', () => {
      const target = record();
      new RecordValues(target).set('fields.father', 'Петро');
      expect(target.fields).toEqual({ child: 'Іван', father: 'Петро' });
    });

    it('are written to the record itself by "no" and "date"', () => {
      const target = record();
      new RecordValues(target).set('date', '1946-03-02');
      expect(target.date).toBe('1946-03-02');
    });

    it('an empty value is no value: its key goes from the record', () => {
      const target = record();
      const values = new RecordValues(target);
      values.set('no', '');
      values.set('fields.child', '');
      expect(target).toEqual({ id: 'r', scans: [], fields: {} });
    });

    it('a field key is the field’s own key behind "fields."', () => {
      expect(RecordValues.fieldKey({ key: 'child', label: { en: 'Child' } })).toBe('fields.child');
    });
  });
});
