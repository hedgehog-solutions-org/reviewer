import { describe, expect, it } from 'vitest';
import { PartStatus } from '@domain/book';
import { Translator } from '@i18n/translator';
import { Language } from '@i18n/dictionary';
import PanelModel from '@pages/review/models/panel-model';
import { entry } from '../../../support/books';
import { t, tc } from '../../../support/words';

const i18n = new Translator(Language.English);

const NAME = '1946-01';
const TITLE = 'Births';
const RECORDS = 3;

const bookOption = (done: number, records: number, issues: number) => t('bookOption', {
  name: NAME, title: TITLE, done, records, issues: `${issues} ${tc(issues, 'issue')}`,
});

const label = (more: Parameters<typeof entry>[1], spec = '1.4') => (
  PanelModel.bookLabel(entry(NAME, { title: TITLE, records: RECORDS, ...more }), spec, i18n)
);

describe('PanelModel', () => {
  describe('a book in the list', () => {
    it('a book is named with its title, its records done and its issues', () => {
      expect(label({ done: 2, records: 5, issues: 3 }))
        .toBe(bookOption(2, 5, 3));
    });

    it('one issue is one issue', () => {
      expect(label({ issues: 1 })).toBe(bookOption(0, RECORDS, 1));
    });

    it('a book of a repository is marked ⇅', () => {
      expect(label({ repository: { address: 'https://x', revision: 1 } })).toBe(`⇅ ${bookOption(0, RECORDS, 0)}`);
    });

    it('a book with every part done is marked ✓', () => {
      expect(label({ status: PartStatus.Done })).toBe(`✓ ${bookOption(0, RECORDS, 0)}`);
    });

    it('a book of a repository with every part done is marked ⇅ then ✓', () => {
      const both = { repository: { address: 'https://x', revision: 1 }, status: PartStatus.Done };
      expect(label(both)).toBe(`⇅ ✓ ${bookOption(0, RECORDS, 0)}`);
    });

    it('a book whose record ids are missing or repeated says so', () => {
      expect(label({ error: true, unusable: 'ids' }))
        .toBe(t('bookRefused', { name: NAME, reason: t('bookBadIds') }));
    });

    it('a book of a newer spec says which spec, and what this app reads', () => {
      expect(label({ error: true, spec: '2.0' }, '1.4'))
        .toBe(t('bookRefused', { name: NAME, reason: t('bookNewerSpec', { spec: '2.0', supported: '1' }) }));
    });

    it('a book whose transcript cannot be read says so', () => {
      expect(label({ error: true })).toBe(t('bookRefused', { name: NAME, reason: t('bookUnreadable') }));
    });
  });

  describe('the title of a book', () => {
    it('a book is titled by its title', () => {
      expect(PanelModel.bookTitle(entry(NAME, { title: TITLE }))).toBe(TITLE);
    });

    it('a book with no title is titled by its folder\'s name', () => {
      expect(PanelModel.bookTitle(entry(NAME, { title: '' }))).toBe(NAME);
    });
  });

  describe('why a book cannot be opened', () => {
    const reason = (more: Parameters<typeof entry>[1], spec = '1.4') => (
      PanelModel.bookReason(entry(NAME, more), spec, i18n)
    );

    it('a book that can be opened has no reason', () => {
      expect(reason({ issues: 2 })).toBeNull();
    });

    it('a book whose record ids are missing or repeated says so, without its name', () => {
      expect(reason({ error: true, unusable: 'ids' })).toBe(t('bookBadIds'));
    });

    it('a book of a newer spec says which spec, and what this app reads, without its name', () => {
      expect(reason({ error: true, spec: '2.0' })).toBe(t('bookNewerSpec', { spec: '2.0', supported: '1' }));
    });

    it('a book whose transcript cannot be read says so, without its name', () => {
      expect(reason({ error: true })).toBe(t('bookUnreadable'));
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
        .toEqual({ text: t('progress', { done: '1', total: '3' }), share: 1 / 3, complete: false });
    });

    it('a book with every record done is complete', () => {
      expect(PanelModel.progress(entry('a', { done: 3, records: 3 }), i18n).complete).toBe(true);
    });

    it('a book with no records is never complete, and has none of its ring drawn', () => {
      const view = PanelModel.progress(entry('a', { done: 0, records: 0 }), i18n);
      expect(view.complete).toBe(false);
      expect(view.share).toBe(0);
    });
  });
});
