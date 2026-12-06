import { describe, expect, it } from 'vitest';
import type { Field } from '@typings/book';
import RecordLines from '@pages/review/models/record-lines';

const FIELDS: readonly Field[] = [
  { key: 'name', label: { en: 'Name', uk: 'Ім’я' } },
  { key: 'father', label: { en: 'Father' } },
  { key: 'place', label: {} },
];

describe('RecordLines', () => {
  it('the first field is the main line: no label, its name as the placeholder', () => {
    expect(RecordLines.of(FIELDS, 'uk')[0]).toEqual({
      key: 'fields.name', name: 'Ім’я', main: true, placeholder: 'Ім’я',
    });
  });

  it('the other fields are labelled lines whose empty value shows a dash', () => {
    expect(RecordLines.of(FIELDS, 'uk').slice(1)).toEqual([
      {
        key: 'fields.father', name: 'Father', main: false, placeholder: '—',
      },
      {
        key: 'fields.place', name: 'place', main: false, placeholder: '—',
      },
    ]);
  });

  it('a part with no fields draws no lines', () => {
    expect(RecordLines.of([], 'en')).toEqual([]);
  });
});
