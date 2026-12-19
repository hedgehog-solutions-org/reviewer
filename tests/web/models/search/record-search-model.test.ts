import { describe, expect, it } from 'vitest';

import { Answer } from '@api/answer';
import { RecordType } from '@domain/book';
import { Match, NO_FILTERS } from '@domain/search';
import type { RecordHit, RecordSearch } from '@typings/repository';
import type { SearchFilters } from '@typings/search-filters';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import Messages from '@models/messages';
import SearchFold from '@models/search/search-fold';
import RecordSearchModel from '@models/search/record-search-model';
import answerOf from '../../support/answer-of';
import { t, tc } from '../../support/words';
import { ukrainianServerWords } from '../../support/ukrainian-words';

// WHY: the model's own refusals are English phrases that the dictionary's server part translates.
const TOO_SHORT = 'type a word of two letters or more';
const TOO_MANY_WORDS = 'type at most 8 words';
const TOO_LONG = 'the search text is too long';

const hit = (book: string, record: string): RecordHit => ({
  book: {
    id: book, title: `Книга ${book}`, place: 'Домоткань', yearFrom: 1946, yearTo: 1946,
  },
  part: { id: 'births', title: 'Народження' },
  record: { id: record, no: '1' },
  values: [{ key: 'child', label: { en: 'Child' }, value: 'Бугай Марія' }],
  review: 'accepted',
  last: { at: '2026-11-27T10:00:00.000Z', by: 'Марія', action: 'accepted' },
});

const manualTimer = () => {
  let pending: (() => void) | null = null;

  return {
    set(_ms: number, run: () => void): void {
      pending = run;
    },
    clear(): void {
      pending = null;
    },
    fire(): void {
      const due = pending;
      pending = null;
      due?.();
    },
  };
};

interface Asked {
  readonly text: string;
  readonly cursor: string | null;
  readonly filters: SearchFilters;
  answer(status: number, payload: unknown): Promise<void>;
}

const setUp = (i18n = new Translator()) => {
  const asked: Asked[] = [];
  type Search = (
    _: string,
    text: string,
    cursor: string | null,
    filters: SearchFilters,
  ) => Promise<Answer<RecordSearch>>;

  const search: Search = (_, text, cursor, filters) => (
    new Promise((resolve) => {
      asked.push({
        text,
        cursor,
        filters,
        answer: async (status, payload) => {
          resolve(answerOf<RecordSearch>(status, payload));

          await new Promise((done) => {
            setTimeout(done, 0);
          });
        },
      });
    }));

  const timer = manualTimer();
  const model = new RecordSearchModel(search, timer, i18n, () => {});
  model.open('https://a.example.org');

  return { asked, timer, model };
};

const seconds = (count: number): string => `${count} ${tc(count, 'second')}`;

const keys = (model: RecordSearchModel): string[] => model.groups.flatMap((group) => (
  group.rows.map((row) => row.key)));

const errors = (model: RecordSearchModel): (string | null)[] => model.groups.flatMap((group) => (
  group.rows.map((row) => row.error)));

describe('RecordSearchModel', () => {
  it('nothing is asked before a name is typed', () => {
    const { asked, model } = setUp();
    expect(asked.length).toBe(0);
    expect([model.unasked, model.loading, model.failure]).toEqual([true, false, null]);
  });

  it('a text no search for records can take is told apart from one that was asked', () => {
    const { model } = setUp();
    expect(model.unasked).toBe(true);
    model.submit('а');
    expect(model.unasked).toBe(true);
    model.submit('Бугай');
    expect(model.unasked).toBe(false);
  });

  it('typing asks once the keys rest, and a late answer of an earlier query is dropped', async () => {
    const { asked, timer, model } = setUp();
    model.type('Буг');
    model.type('Бугай');
    expect(asked.length).toBe(0);
    timer.fire();
    model.submit('Бугай Марія');
    expect(asked.map((one) => one.text)).toEqual(['Бугай', 'Бугай Марія']);
    await asked[1]?.answer(200, { hits: [hit('b1', 'r2')], next: null });
    await asked[0]?.answer(200, { hits: [hit('b1', 'r1')], next: null });
    expect(keys(model)).toEqual(['b1/r2']);
  });

  it('what the repository would refuse is said at once and nothing is asked', () => {
    const { asked, model } = setUp();
    model.submit('а б');
    expect(model.failure?.text).toBe(Messages.asSentence(TOO_SHORT));
    model.submit('один два три чотири пять шість сім вісім девять');
    expect(model.failure?.text).toBe(Messages.asSentence(TOO_MANY_WORDS));
    model.submit('Дунай'.repeat(21));
    expect(model.failure?.text).toBe(Messages.asSentence(TOO_LONG));
    expect(asked.length).toBe(0);
    const uk = setUp(new Translator(Language.Ukrainian));
    uk.model.submit('а');
    expect(uk.model.failure?.text).toBe(Messages.asSentence(ukrainianServerWords(TOO_SHORT)));
  });

  it('the repository\'s refusals are said in the page\'s words: too many searches, closed for a while, out of reach', async () => {
    const { asked, model } = setUp();
    model.submit('Бугай');
    await asked[0]?.answer(429, { error: 'Too many requests.', code: 'too_many_requests', details: { retryAfter: 30 } });
    expect(model.failure).toEqual({ text: t('recordsTooMany', { seconds: seconds(30) }), retry: true });
    model.submit('Бугай');
    await asked[1]?.answer(503, { error: 'Closed.', code: 'unavailable' });
    expect(model.failure).toEqual({ text: Messages.asSentence(t('noticeClosed')), retry: true });
    model.submit('Бугай');
    await asked[2]?.answer(502, { error: 'the repository cannot be reached' });
    expect(model.failure).toEqual({ text: t('browseUnreachable'), retry: true });
    model.submit('Бугай');
    await asked[3]?.answer(400, { error: TOO_MANY_WORDS });
    expect(model.failure).toEqual({ text: Messages.asSentence(TOO_MANY_WORDS), retry: false });
  });

  it('Load more adds the next page without repeats, and at the repository\'s cap the list says to narrow the search', async () => {
    const { asked, model } = setUp();
    model.submit('Бугай');
    await asked[0]?.answer(200, { hits: [hit('b1', 'r1'), hit('b1', 'r2')], next: 'c1' });
    expect(model.hasMore).toBe(true);
    model.more();
    expect(asked[1]?.cursor).toBe('c1');
    await asked[1]?.answer(200, { hits: [hit('b1', 'r2'), hit('b2', 'r3')], next: null });
    expect(keys(model)).toEqual(['b1/r1', 'b1/r2', 'b2/r3']);
    expect(model.groups.map((group) => group.book.id)).toEqual(['b1', 'b2']);
    expect(model.capped).toBe(null);
    model.submit('Іван');
    const many = Array.from({ length: 200 }, (_, n) => hit(`b${Math.floor(n / 50)}`, `r${n}`));
    await asked[2]?.answer(200, { hits: many, next: null });
    expect(model.capped).toBe(t('recordsCapped', { count: 200 }));
  });

  it('after closing, an answer still to come is dropped', async () => {
    const { asked, model } = setUp();
    model.submit('Бугай');
    model.close();
    await asked[0]?.answer(200, { hits: [hit('b1', 'r1')], next: null });
    expect(keys(model)).toEqual([]);
  });

  it('only one download runs at a time, and its failure is said on its row', async () => {
    const { asked, model } = setUp();
    model.submit('Бугай');
    await asked[0]?.answer(200, { hits: [hit('b1', 'r1'), hit('b1', 'r2')], next: null });
    expect(model.beginDownload('b1/r1')).toBe(true);
    expect(model.beginDownload('b1/r2')).toBe(false);
    model.downloadFailed('b1/r1', null);
    expect(model.downloading).toBe(false);
    expect(errors(model)).toEqual([t('notResponding'), null]);
  });

  it('a book whose hits continue on the next page keeps one heading', async () => {
    const { asked, model } = setUp();
    model.submit('Бугай');
    await asked[0]?.answer(200, { hits: [hit('b1', 'r1'), hit('b1', 'r2')], next: 'c2' });
    model.more();
    await asked[1]?.answer(200, { hits: [hit('b1', 'r3'), hit('b2', 'r1')], next: null });
    expect(model.groups.map((group) => [group.book.id, group.rows.length])).toEqual([['b1', 3], ['b2', 1]]);
  });

  it('the words asked are folded for marking the values that start with one', () => {
    const { model } = setUp();
    model.submit('Бугай  ІВАН');
    expect(model.words).toEqual(SearchFold.words('Бугай ІВАН'));
    expect(model.words.length).toBe(2);
  });

  it('typing the query the list is already of asks nothing', async () => {
    const { asked, timer, model } = setUp();
    model.submit('Бугай');
    await asked[0]?.answer(200, { hits: [hit('b1', 'r1')], next: null });
    model.type(' Бугай ');
    timer.fire();
    expect(asked.length).toBe(1);
  });

  it('a refusal for too many searches without a wait given says to try in a minute', async () => {
    const { asked, model } = setUp();
    model.submit('Бугай');
    await asked[0]?.answer(429, { error: 'Too many requests.', code: 'too_many_requests' });
    expect(model.failure).toEqual({ text: t('recordsTooMany', { seconds: seconds(60) }), retry: true });
  });

  it('a retry after a refusal asks the same query again', async () => {
    const { asked, model } = setUp();
    model.submit('Бугай');
    await asked[0]?.answer(503, { error: 'Closed.', code: 'unavailable' });
    model.retry();
    expect(asked.map((one) => [one.text, one.cursor])).toEqual([['Бугай', null], ['Бугай', null]]);
    expect(model.failure).toBe(null);
  });

  it('a download that failed with a message says it on its row, and a finished one frees the slot', async () => {
    const { asked, model } = setUp();
    model.submit('Бугай');
    await asked[0]?.answer(200, { hits: [hit('b1', 'r1'), hit('b1', 'r2')], next: null });
    model.beginDownload('b1/r1');
    model.downloadFailed('b1/r1', 'This folder cannot be written.');
    expect(errors(model)).toEqual(['This folder cannot be written.', null]);
    model.beginDownload('b1/r2');
    model.downloadDone();
    expect(model.downloading).toBe(false);
  });

  describe('with a match and filters', () => {
    const FILTERED: SearchFilters = {
      ...NO_FILTERS, match: Match.Similar, types: [RecordType.Death], yearTo: 1900,
    };

    it('asks with the match and the filters, at once when they change', () => {
      const { asked, timer, model } = setUp();
      model.type('Бугай');
      model.filter(FILTERED);
      expect(asked.map((one) => [one.text, one.filters])).toEqual([['Бугай', FILTERED]]);
      model.filterSoon(NO_FILTERS);
      expect(asked.length).toBe(1);
      timer.fire();
      expect(asked[1]?.filters).toEqual(NO_FILTERS);
    });

    it('asks nothing with filters but no name, as with none', () => {
      const { asked, model } = setUp();
      model.filter(FILTERED);
      expect([asked.length, model.unasked]).toEqual([0, true]);
    });

    it('Load more asks with the same filters, and an answer to filters changed since is dropped', async () => {
      const { asked, model } = setUp();
      model.open('https://a.example.org', 'Бугай', FILTERED);
      await asked[0]?.answer(200, { hits: [hit('b1', 'r1')], next: 'c2' });
      model.more();
      expect([asked[1]?.cursor, asked[1]?.filters]).toEqual(['c2', FILTERED]);
      model.filter(NO_FILTERS);
      await asked[1]?.answer(200, { hits: [hit('b1', 'r2')], next: null });
      expect(keys(model)).toEqual([]);
    });

    it('marks the values at the match asked, a word that only fits being close', async () => {
      const { asked, model } = setUp();
      model.open('https://a.example.org', 'Бугуй', FILTERED);
      await asked[0]?.answer(200, { hits: [hit('b1', 'r1')], next: null });
      const lines = model.groups[0]?.rows[0]?.lines;
      expect(model.match).toBe(Match.Similar);
      expect([lines?.values[0]?.matched, lines?.close]).toEqual([true, true]);
    });
  });

  describe('a page that brings no hit but has a next', () => {
    it('is read on by itself up to five pages in a row, then the rest is left to Load more', async () => {
      const { asked, model } = setUp();
      model.submit('Бугай');

      await [1, 2, 3, 4, 5, 6].reduce(async (before, page) => {
        await before;
        await asked[page - 1]?.answer(200, { hits: [], next: `c${page}` });
      }, Promise.resolve());

      expect(asked.map((one) => one.cursor)).toEqual([null, 'c1', 'c2', 'c3', 'c4', 'c5']);
      expect([keys(model), model.loading, model.hasMore]).toEqual([[], false, true]);
    });

    it('drops what a page read on brings once the search has changed', async () => {
      const { asked, model } = setUp();
      model.submit('Бугай');
      await asked[0]?.answer(200, { hits: [], next: 'c1' });
      model.submit('Іван');
      await asked[1]?.answer(200, { hits: [hit('b1', 'r1')], next: null });
      expect([keys(model), model.loading]).toEqual([[], true]);
    });
  });
});
