import { describe, expect, it } from 'vitest';

import BookDocument, { PartStatus } from '@domain/book';
import type { Book } from '@typings/book';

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

describe('BookDocument', () => {
  describe('the records of a book', () => {
    it('run through the parts in file order, each with its part', () => {
      const document = new BookDocument(book());

      expect(document.entries.map(({ part, record }) => `${part.id}/${record.id}`))
        .toEqual(['births/a', 'births/b', 'deaths/c']);
    });

    it('are found by id at their place in that order, or at -1 when the book has none such', () => {
      const document = new BookDocument(book());
      expect(document.indexOf('c')).toBe(2);
      expect(document.indexOf('x')).toBe(-1);
    });

    it('a part is found by its id', () => {
      const document = new BookDocument(book());
      expect(document.part('deaths')?.title).toBe('Смерті');
      expect(document.part('none')).toBeUndefined();
      expect(document.parts.map((part) => part.id)).toEqual(['births', 'deaths']);
    });
  });

  describe('a field’s label', () => {
    const child = { key: 'child', label: { uk: 'Дитина', en: 'Child' } };

    it('is in the interface language when the book has it', () => {
      expect(BookDocument.fieldLabel(child, 'uk')).toBe('Дитина');
    });

    it('is in English when the book lacks the interface language', () => {
      expect(BookDocument.fieldLabel(child, 'de')).toBe('Child');
    });

    it('is in whichever language the book has when it has neither', () => {
      expect(BookDocument.fieldLabel({ key: 'k', label: { pl: 'Dziecko' } }, 'uk')).toBe('Dziecko');
    });

    it('is the field’s key when the book gives no label at all', () => {
      expect(BookDocument.fieldLabel({ key: 'child', label: {} }, 'uk')).toBe('child');
    });
  });

  describe('the years of a part', () => {
    const part = () => {
      const [first] = book().parts;

      if (!first) {
        throw new Error('no part');
      }

      return first;
    };

    it('are one year when it starts and ends in the same year', () => {
      expect(BookDocument.partYears({ ...part(), yearFrom: 1946, yearTo: 1946 })).toBe('1946');
    });

    it('are a range when it starts and ends in different years', () => {
      expect(BookDocument.partYears({ ...part(), yearFrom: 1902, yearTo: 1918 })).toBe('1902–1918');
    });

    it('are none unless the part gives both', () => {
      expect(BookDocument.partYears({ ...part(), yearFrom: 1902 })).toBe('');
      expect(BookDocument.partYears({ ...part(), yearTo: 1918 })).toBe('');
      expect(BookDocument.partYears(part())).toBe('');
    });
  });

  describe('the progress of a book', () => {
    it('counts the records ticked as done, per part and in all', () => {
      const progress = new BookDocument(book()).progress(new Set(['a', 'c']));

      expect(progress.parts.map((part) => [part.id, part.done, part.records]))
        .toEqual([['births', 1, 2], ['deaths', 1, 1]]);

      expect(progress.records).toBe(3);
      expect(progress.done).toBe(2);
    });

    it('shows each part’s own status', () => {
      const progress = new BookDocument(book()).progress(new Set());

      expect(progress.parts.map((part) => part.status))
        .toEqual([PartStatus.Done, PartStatus.Draft]);
    });

    it('is draft while any part is still a draft', () => {
      expect(new BookDocument(book()).progress(new Set()).status).toBe(PartStatus.Draft);
    });

    it('is done when every part is done', () => {
      const all = book();
      const [, deaths] = all.parts;

      if (!deaths) {
        throw new Error('no part');
      }

      deaths.status = PartStatus.Done;
      expect(new BookDocument(all).progress(new Set()).status).toBe(PartStatus.Done);
    });

    it('is draft for a book with no parts', () => {
      expect(new BookDocument({ parts: [] }).progress(new Set()).status).toBe(PartStatus.Draft);
    });

    it('reads a status it does not know as draft', () => {
      const odd = book();
      const [births] = odd.parts;

      if (!births) {
        throw new Error('no part');
      }

      births.status = 'archived';
      expect(BookDocument.statusOf(births)).toBe(PartStatus.Draft);
    });

    it('counts only the ticks that are records of the part', () => {
      const [births] = book().parts;

      if (!births) {
        throw new Error('no part');
      }

      expect(BookDocument.doneIn(births.records, new Set(['a', 'c', 'zzz']))).toBe(1);
    });
  });

  describe('a record’s head', () => {
    it('names its type', () => {
      expect(BookDocument.headType({ type: 'birth' })).toBe('birth');
      expect(BookDocument.headType({ type: 'death' })).toBe('death');
    });

    it('names nothing for the type "other", which says nothing a reader needs', () => {
      expect(BookDocument.headType({ type: 'other' })).toBeNull();
    });

    it('names nothing when the record has no type', () => {
      expect(BookDocument.headType({ type: '' })).toBeNull();
      expect(BookDocument.headType({})).toBeNull();
    });

    it('a part with no title is headed by its id and a part with no status is a draft', () => {
      const bare = { id: 'p1', fields: [], records: [] };
      const [progress] = new BookDocument({ parts: [bare] }).progress(new Set()).parts;
      expect(progress?.title).toBe('p1');
      expect(progress?.status).toBe(PartStatus.Draft);
    });
  });
});
