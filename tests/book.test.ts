import assert from 'node:assert/strict';
import { test } from 'node:test';

import BookDocument, { type Book, type BookRecord, PartStatus } from '../src/web/assets/ts/domain/book.js';
import RecordValues from '../src/web/assets/ts/domain/record-values.js';

const field = (key: string) => ({ key, label: { en: key } });

const book = (): Book => ({
  parts: [
    {
      id: 'births',
      title: 'Народження',
      status: PartStatus.Done,
      fields: [field('child')],
      records: [
        {
          id: 'a', no: '1', scans: [], fields: { child: 'Іван' },
        },
        { id: 'b', scans: [], fields: {} },
      ],
    },
    {
      id: 'deaths',
      title: 'Смерті',
      status: PartStatus.Draft,
      fields: [field('deceased')],
      records: [{ id: 'c', scans: [], fields: { deceased: 'Петро' } }],
    },
  ],
});

test('values are read and written by key', () => {
  const record: BookRecord = {
    id: 'r', no: '1', scans: [], fields: { child: 'Іван' },
  };
  const values = new RecordValues(record);
  assert.equal(values.get('no'), '1');
  assert.equal(values.get('date'), '');
  assert.equal(values.get('fields.child'), 'Іван');
  values.set('fields.father', 'Петро');
  values.set('no', '');
  assert.deepEqual(record, { id: 'r', scans: [], fields: { child: 'Іван', father: 'Петро' } });
});

test('entries run through the parts in file order', () => {
  const document = new BookDocument(book());
  assert.deepEqual(
    document.entries.map(({ part, record }) => `${part.id}/${record.id}`),
    ['births/a', 'births/b', 'deaths/c'],
  );
  assert.equal(document.indexOf('c'), 2);
  assert.equal(document.indexOf('x'), -1);
});

test('a label in the interface language, then English, then any', () => {
  const child = { key: 'child', label: { uk: 'Дитина', en: 'Child' } };
  assert.equal(BookDocument.fieldLabel(child, 'uk'), 'Дитина');
  assert.equal(BookDocument.fieldLabel(child, 'de'), 'Child');
  assert.equal(BookDocument.fieldLabel({ key: 'k', label: { pl: 'Dziecko' } }, 'uk'), 'Dziecko');
});

test('a part gives its years only when it has both', () => {
  const part = book().parts[0];
  assert.ok(part);
  assert.equal(BookDocument.partYears({ ...part, yearFrom: 1946, yearTo: 1946 }), '1946');
  assert.equal(BookDocument.partYears({ ...part, yearFrom: 1902, yearTo: 1918 }), '1902–1918');
  assert.equal(BookDocument.partYears({ ...part, yearFrom: 1902 }), '');
});

test('progress counts the ticks per part, and a book is done when every part is', () => {
  const progress = new BookDocument(book()).progress(new Set(['a', 'c']));
  assert.deepEqual(
    progress.parts.map((part) => [part.id, part.status, part.done, part.records]),
    [['births', PartStatus.Done, 1, 2], ['deaths', PartStatus.Draft, 1, 1]],
  );
  assert.equal(progress.records, 3);
  assert.equal(progress.done, 2);
  assert.equal(progress.status, PartStatus.Draft);
  const all = book();
  const deaths = all.parts[1];
  assert.ok(deaths);
  deaths.status = PartStatus.Done;
  assert.equal(new BookDocument(all).progress(new Set()).status, PartStatus.Done);
  assert.equal(new BookDocument({ parts: [] }).progress(new Set()).status, PartStatus.Draft);
});
