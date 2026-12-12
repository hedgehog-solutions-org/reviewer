import { describe, expect, it } from 'vitest';
import type { BookCommit } from '@typings/history';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import CommitModel from '@models/history/commit-model';
import { t, tc } from '../../support/words';
import { tu } from '../../support/ukrainian-words';

const english = new Translator();
const ukrainian = new Translator(Language.Ukrainian);

const commit = (counts: BookCommit['counts'], more: Partial<BookCommit> = {}): BookCommit => ({
  id: 'c1',
  at: '2026-11-27T12:00:00.000Z',
  by: 'Ivan',
  entries: Object.values(counts).flatMap((actions) => Object.values(actions))
    .reduce((a, b) => a + b, 0),
  counts,
  ...more,
});

const model = (i18n = english) => new CommitModel(i18n, (iso) => `at ${iso}`);
const summaryOf = (counts: BookCommit['counts']) => model().summary(commit(counts));
const records = (count: number) => `${count} ${tc(count, 'record')}`;

describe('CommitModel', () => {
  describe('a row', () => {
    it('is when, who, the message as written, a summary and how many changes it holds', () => {
      const row = model().row(commit({ record: { changed: 3 } }, {
        email: 'ivan@example.org', message: 'The January births,\nread again',
      }));

      expect(row).toEqual({
        when: 'at 2026-11-27T12:00:00.000Z',
        who: 'Ivan',
        email: 'ivan@example.org',
        message: 'The January births,\nread again',
        summary: t('bookCommitChanged', { what: records(3) }),
        changes: `3 ${tc(3, 'change')}`,
      });
    });

    it('has no message where the commit has none or only white space', () => {
      expect(model().row(commit({ record: { changed: 1 } })).message).toBeNull();
      expect(model().row(commit({ record: { changed: 1 } }, { message: ' \n ' })).message).toBeNull();
      expect(model().row(commit({ record: { changed: 1 } })).email).toBeNull();
    });
  });

  describe('the summary', () => {
    it('says what was done to the records, counted', () => {
      expect(summaryOf({ record: { accepted: 12 } })).toBe(t('bookCommitAccepted', { what: records(12) }));
      expect(summaryOf({ record: { accepted: 1 } })).toBe(t('bookCommitAccepted', { what: records(1) }));
    });

    it('names the records once where several things were done to them', () => {
      expect(summaryOf({ record: { changed: 3, created: 1 } })).toBe([
        t('bookCommitCreated', { what: records(1) }),
        t('bookCommitChanged', { what: '3' }),
      ].join(', '));
    });

    it('names the statuses of parts and the description', () => {
      expect(summaryOf({ status: { changed: 2 }, description: { changed: 1 } })).toBe([
        t('bookCommitChanged', { what: `2 ${tc(2, 'bookCommitStatus')}` }),
        t('bookCommitChanged', { what: t('bookCommitDescription') }),
      ].join(', '));
    });

    it('counts what is done to suggestions as suggestions, of whatever item', () => {
      expect(summaryOf({ record: { suggested: 2, approved: 1 }, status: { suggested: 1 } })).toBe([
        t('bookCommitSuggested', { what: `3 ${tc(3, 'change')}` }),
        t('bookCommitApproved', { what: `1 ${tc(1, 'suggestion')}` }),
      ].join(', '));

      expect(summaryOf({ record: { withdrawn: 1, outdated: 4 } })).toBe([
        t('bookCommitWithdrawn', { what: `1 ${tc(1, 'suggestion')}` }),
        t('bookCommitOutdated', { what: '4' }),
      ].join(', '));
    });

    it('is the publication of the book, with its records, where the description was created', () => {
      expect(summaryOf({
        record: { created: 340 }, status: { created: 3 }, description: { created: 1 },
      })).toBe(t('bookCommitPublished', { records: records(340) }));
    });

    it('says how many changes it holds where it knows none of the actions', () => {
      const unknown = commit({ record: { teleported: 2 } }, { entries: 2 });

      expect(model().summary(unknown)).toBe(`2 ${tc(2, 'change')}`);
      expect(model().summary(commit({}, { entries: 1 }))).toBe(`1 ${tc(1, 'change')}`);
    });

    it('is in the plural forms of the language it is read in', () => {
      const said = (count: number) => model(ukrainian)
        .summary(commit({ record: { accepted: count } }));

      expect(said(1)).toBe(tu('bookCommitAccepted', { what: `1 ${ukrainian.tc(1, 'record')}` }));
      expect(said(2)).toBe(tu('bookCommitAccepted', { what: `2 ${ukrainian.tc(2, 'record')}` }));
      expect(said(5)).toBe(tu('bookCommitAccepted', { what: `5 ${ukrainian.tc(5, 'record')}` }));
      expect(new Set([said(1), said(2), said(5)]).size).toBe(3);
    });
  });
});
