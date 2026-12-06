import { describe, expect, it } from 'vitest';

import { Answer } from '@api/answer';
import type { RecordHit, RecordSearch } from '@typings/repository';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import SearchFold from '@models/search/search-fold';
import RecordSearchModel from '@models/search/record-search-model';
import answerOf from '../../support/answer-of';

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
  answer(status: number, payload: unknown): Promise<void>;
}

const setUp = (i18n = new Translator()) => {
  const asked: Asked[] = [];
  type Search = (_: string, text: string, cursor: string | null) => Promise<Answer<RecordSearch>>;

  const search: Search = (_, text, cursor) => (
    new Promise((resolve) => {
      asked.push({
        text,
        cursor,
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

const keys = (model: RecordSearchModel): string[] => model.groups.flatMap((group) => (
  group.rows.map((row) => row.key)));

describe('RecordSearchModel', () => {
  it('nothing is asked before a name is typed, and the list says what to type', () => {
    const { asked, model } = setUp();
    expect(asked.length).toBe(0);
    expect(model.empty).toBe('Type a name to find its records.');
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
    expect(model.failure?.text).toBe('Type a word of two letters or more.');
    model.submit('один два три чотири пять шість сім вісім девять');
    expect(model.failure?.text).toBe('Type at most 8 words.');
    model.submit('Дунай'.repeat(21));
    expect(model.failure?.text).toBe('The search text is too long.');
    expect(asked.length).toBe(0);
    const uk = setUp(new Translator(Language.Ukrainian));
    uk.model.submit('а');
    expect(uk.model.failure?.text).toBe('Введіть слово з двох або більше літер.');
  });

  it('the repository\'s refusals are said in the page\'s words: too many searches, closed for a while, out of reach', async () => {
    const { asked, model } = setUp();
    model.submit('Бугай');
    await asked[0]?.answer(429, { error: 'Too many requests.', code: 'too_many_requests', details: { retryAfter: 30 } });
    expect(model.failure).toEqual({ text: 'Too many searches: try again in 30 seconds.', retry: true });
    model.submit('Бугай');
    await asked[1]?.answer(503, { error: 'Closed.', code: 'unavailable' });
    expect(model.failure).toEqual({ text: 'The repository is closed for a while: try again later.', retry: true });
    model.submit('Бугай');
    await asked[2]?.answer(502, { error: 'the repository cannot be reached' });
    expect(model.failure).toEqual({ text: 'The repository cannot be reached.', retry: true });
    model.submit('Бугай');
    await asked[3]?.answer(400, { error: 'type at most 8 words' });
    expect(model.failure).toEqual({ text: 'Type at most 8 words.', retry: false });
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
    expect(model.capped).toBe('Showing the first 200: narrow the search.');
  });

  it('after closing, an answer still to come is dropped', async () => {
    const { asked, model } = setUp();
    model.submit('Бугай');
    model.close();
    await asked[0]?.answer(200, { hits: [hit('b1', 'r1')], next: null });
    expect(keys(model)).toEqual([]);
  });

  it('only one download runs at a time, and its failure is said on its row', () => {
    const { model } = setUp();
    expect(model.beginDownload('b1/r1')).toBe(true);
    expect(model.beginDownload('b1/r2')).toBe(false);
    model.downloadFailed('b1/r1', null);
    expect(model.downloading).toBe(false);
    expect(model.errorOf('b1/r1')).toBe('Reviewer is not responding. Close the app and open it again.');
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

  it('a list read and found empty says nothing was found', async () => {
    const { asked, model } = setUp();
    model.submit('Бугай');
    expect(model.empty).toBe(null);
    await asked[0]?.answer(200, { hits: [], next: null });
    expect(model.empty).toBe('Nothing found.');
  });

  it('a refusal for too many searches without a wait given says to try in a minute', async () => {
    const { asked, model } = setUp();
    model.submit('Бугай');
    await asked[0]?.answer(429, { error: 'Too many requests.', code: 'too_many_requests' });
    expect(model.failure).toEqual({ text: 'Too many searches: try again in 60 seconds.', retry: true });
  });

  it('a retry after a refusal asks the same query again', async () => {
    const { asked, model } = setUp();
    model.submit('Бугай');
    await asked[0]?.answer(503, { error: 'Closed.', code: 'unavailable' });
    model.retry();
    expect(asked.map((one) => [one.text, one.cursor])).toEqual([['Бугай', null], ['Бугай', null]]);
    expect(model.failure).toBe(null);
  });

  it('a download that failed with a message says it on its row, and a finished one frees the slot', () => {
    const { model } = setUp();
    model.beginDownload('b1/r1');
    model.downloadFailed('b1/r1', 'This folder cannot be written.');
    expect(model.errorOf('b1/r1')).toBe('This folder cannot be written.');
    model.beginDownload('b1/r2');
    model.downloadDone();
    expect(model.downloading).toBe(false);
  });
});
