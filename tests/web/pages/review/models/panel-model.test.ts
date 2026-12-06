import { describe, expect, it } from 'vitest';
import { PartStatus } from '@domain/book';
import { Translator } from '@i18n/translator';
import { Language } from '@i18n/dictionary';
import PanelModel from '@pages/review/models/panel-model';
import { entry } from '../../../support/books';

const i18n = new Translator(Language.English);

const label = (more: Parameters<typeof entry>[1], spec = '1.4') => (
  PanelModel.bookLabel(entry('1946-01', { title: 'Births', ...more }), spec, i18n)
);

describe('PanelModel', () => {
  describe('a book in the list', () => {
    it('a book is named with its title, its records done and its issues', () => {
      expect(label({ done: 2, records: 5, issues: 3 }))
        .toBe('1946-01 — Births (2/5 done, 3 issues)');
    });

    it('one issue is one issue', () => {
      expect(label({ issues: 1 })).toMatch(/1 issue\)$/);
    });

    it('a book of a repository is marked ⇅', () => {
      expect(label({ repository: { address: 'https://x', revision: 1 } })).toMatch(/^⇅ 1946-01/);
    });

    it('a book with every part done is marked ✓', () => {
      expect(label({ status: PartStatus.Done })).toMatch(/^✓ 1946-01/);
    });

    it('a book of a repository with every part done is marked ⇅ then ✓', () => {
      const both = { repository: { address: 'https://x', revision: 1 }, status: PartStatus.Done };
      expect(label(both)).toMatch(/^⇅ ✓ 1946-01/);
    });

    it('a book whose record ids are missing or repeated says so', () => {
      expect(label({ error: true, unusable: 'ids' }))
        .toBe('1946-01 — record ids are missing or repeated: run check_books.py');
    });

    it('a book of a newer spec says which spec, and what this app reads', () => {
      expect(label({ error: true, spec: '2.0' }, '1.4'))
        .toBe('1946-01 — spec 2.0, this app reads 1.x and earlier: update the app');
    });

    it('a book whose transcript cannot be read says so', () => {
      expect(label({ error: true })).toBe('1946-01 — the transcript cannot be read');
    });
  });

  describe('the issues of the folder', () => {
    it('the issues of the folder are those of the books that can be read', () => {
      const books = [entry('a', { issues: 2 }), entry('b', { issues: 5, error: true }), entry('c', { issues: 1 })];
      expect(PanelModel.folderIssues(books)).toBe(3);
    });
  });

  describe('the progress', () => {
    it('the progress says how many records of the open book are done', () => {
      expect(PanelModel.progress(entry('a', { done: 1, records: 3 }), i18n))
        .toEqual({ text: '1 / 3 done', complete: false });
    });

    it('a book with every record done is complete', () => {
      expect(PanelModel.progress(entry('a', { done: 3, records: 3 }), i18n).complete).toBe(true);
    });

    it('a book with no records is never complete', () => {
      expect(PanelModel.progress(entry('a', { done: 0, records: 0 }), i18n).complete).toBe(false);
    });
  });
});
