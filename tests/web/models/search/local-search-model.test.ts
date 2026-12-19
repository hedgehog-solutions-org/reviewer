import { describe, expect, it } from 'vitest';

import type { Answer } from '@api/answer';
import { RecordType } from '@domain/book';
import { Match, NO_FILTERS } from '@domain/search';
import type { SearchFilters } from '@typings/search-filters';
import type {
  LocalBook, LocalBookSearch, LocalHit, LocalRecordSearch,
} from '@typings/repository';
import { Translator } from '@i18n/translator';
import LocalSearchModel from '@models/search/local-search-model';
import answerOf from '../../support/answer-of';
import { t } from '../../support/words';

const FOLDER = '/books';
const REFUSAL = 'that folder is gone';
const REFUSAL_SAID = 'That folder is gone.';

const book = (name: string): LocalBook => ({
  folder: FOLDER, name, title: `Книга ${name}`, place: 'Домоткань', description: '', records: 2,
});

const hit = (name: string, record: string): LocalHit => ({
  folder: FOLDER,
  name,
  book: { title: `Книга ${name}`, place: 'Домоткань' },
  part: { id: 'births', title: 'Народження' },
  record: { id: record, no: '1' },
  values: [{ key: 'child', label: { en: 'Child' }, value: 'Бугай Марія' }],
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

interface Asked<T> {
  readonly text: string;
  readonly filters: SearchFilters;
  answer(status: number, payload: unknown): void;
  fail(): void;
  readonly promise: Promise<Answer<T>>;
}

const asker = <T>() => {
  const asked: Asked<T>[] = [];

  const search = (text: string, filters: SearchFilters): Promise<Answer<T>> => {
    let settle: (answer: Answer<T>) => void = () => {};
    let reject: (error: Error) => void = () => {};

    const promise = new Promise<Answer<T>>((resolve, refuse) => {
      settle = resolve;
      reject = refuse;
    });

    asked.push({
      text,
      filters,
      promise,
      answer: (status, payload) => settle(answerOf<T>(status, payload)),
      fail: () => reject(new Error('down')),
    });

    return promise;
  };

  return { asked, search };
};

const settled = () => new Promise((done) => {
  setTimeout(done, 0);
});

const setUp = () => {
  const books = asker<LocalBookSearch>();
  const records = asker<LocalRecordSearch>();
  const timer = manualTimer();
  let drawn = 0;

  const model = new LocalSearchModel(books.search, records.search, timer, new Translator(), () => {
    drawn += 1;
  });

  return {
    model, timer, books: books.asked, records: records.asked, drawn: () => drawn,
  };
};

describe('LocalSearchModel', () => {
  it('opened with no text, asks for every book and for no records, and lists the books as they come', async () => {
    const { model, books, records } = setUp();
    model.open();
    expect(model.loading).toBe(true);
    expect(books.map((one) => one.text)).toEqual(['']);
    expect(records).toEqual([]);
    books[0]?.answer(200, { books: [book('a'), book('b')] });
    await settled();
    expect(model.loading).toBe(false);
    expect(model.searched).toBe(true);
    expect(model.books.map((row) => row.summary.title)).toEqual(['Книга a', 'Книга b']);
    expect(model.books[0]?.key).toBe(LocalSearchModel.bookKey(book('a')));
  });

  it('a name typed asks, once the keys rest, for the books and the records of it', () => {
    const {
      model, timer, books, records,
    } = setUp();

    model.type('Буг');
    model.type(' Бугай ');
    expect(books).toEqual([]);
    timer.fire();
    expect(books.map((one) => one.text)).toEqual(['Бугай']);
    expect(records.map((one) => one.text)).toEqual(['Бугай']);
  });

  it('the same text typed again asks nothing more', async () => {
    const { model, timer, books } = setUp();
    model.submit('Бугай');
    books[0]?.answer(200, { books: [] });
    await settled();
    model.type('Бугай ');
    timer.fire();
    expect(books).toHaveLength(1);
  });

  it('a text too short to be a name, or of too many words, asks for books only', () => {
    const { model, books, records } = setUp();
    model.submit('а');
    model.submit('один два три чотири пять шість сім вісім девять');
    expect(books).toHaveLength(2);
    expect(records).toEqual([]);
  });

  it('the records found are grouped under their book, each with the words that matched', async () => {
    const { model, books, records } = setUp();
    model.submit('бугай');
    books[0]?.answer(200, { books: [] });
    records[0]?.answer(200, { hits: [hit('a', 'r1'), hit('a', 'r2'), hit('b', 'r1')], capped: false });
    await settled();
    expect(model.groups.map((group) => [group.heading.title, group.rows.length])).toEqual([['Книга a', 2], ['Книга b', 1]]);
    expect(new Set(model.groups.flatMap((group) => group.rows.map((row) => row.key))).size).toBe(3);
    expect(model.groups[0]?.rows[0]?.lines.values[0]?.matched).toBe(true);
    expect(model.words).toEqual(['бугаи']);
    expect(model.capped).toBeNull();
  });

  it('says when there were more hits than it was given', async () => {
    const { model, books, records } = setUp();
    model.submit('бугай');
    books[0]?.answer(200, { books: [] });
    records[0]?.answer(200, { hits: [hit('a', 'r1')], capped: true });
    await settled();
    expect(model.capped).toBe(t('recordsCapped', { count: 1 }));
  });

  it('a late answer to an older text is dropped', async () => {
    const { model, books } = setUp();
    model.submit('а');
    model.submit('б');
    books[1]?.answer(200, { books: [book('new')] });
    await settled();
    books[0]?.answer(200, { books: [book('old')] });
    await settled();
    expect(model.books.map((row) => row.book.name)).toEqual(['new']);
  });

  it('a refusal is said as a sentence, without Retry, and nothing is listed', async () => {
    const { model, books } = setUp();
    model.open();
    books[0]?.answer(400, { error: REFUSAL });
    await settled();
    expect(model.failure).toEqual({ text: REFUSAL_SAID, retry: false });
    expect(model.loading).toBe(false);
    expect(model.books).toEqual([]);
  });

  it('no answer at all offers Retry, which asks the same text again', async () => {
    const { model, books } = setUp();
    model.submit('книга');
    books[0]?.fail();
    await settled();
    expect(model.failure).toEqual({ text: t('notResponding'), retry: true });
    model.retry();
    expect(books.map((one) => one.text)).toEqual(['книга', 'книга']);
    expect(model.failure).toBeNull();
  });

  it('closed, it takes no late answer and asks nothing for what was being typed', async () => {
    const {
      model, timer, books, drawn,
    } = setUp();

    model.open();
    model.type('книга');
    model.close();
    const before = drawn();
    timer.fire();
    books[0]?.answer(200, { books: [book('a')] });
    await settled();
    expect(books).toHaveLength(1);
    expect(model.books).toEqual([]);
    expect(drawn()).toBe(before);
  });

  describe('with a match and filters', () => {
    const FILTERED: SearchFilters = { ...NO_FILTERS, match: Match.Exact, archive: 'ДАКО' };
    const TYPED: SearchFilters = { ...NO_FILTERS, types: [RecordType.Marriage] };

    it('asks for the books and the records with them, at once when they change', () => {
      const { model, books, records } = setUp();
      model.type('Бугай');
      model.filter(FILTERED);
      expect([books[0]?.text, books[0]?.filters, records[0]?.filters]).toEqual(['Бугай', FILTERED, FILTERED]);
    });

    it('asks after a pause when they change as they are typed', () => {
      const {
        model, timer, books,
      } = setUp();

      model.open();
      model.filterSoon(FILTERED);
      expect(books).toHaveLength(1);
      timer.fire();
      expect(books[1]?.filters).toEqual(FILTERED);
    });

    it('with a type of record asked for, asks for the records alone', () => {
      const { model, books, records } = setUp();
      model.open('Бугай', TYPED);
      expect([books.length, records[0]?.filters]).toEqual([0, TYPED]);
    });

    it('with a type and no name asks nothing at all, and that is neither a failure nor a wait', () => {
      const { model, books, records } = setUp();
      model.open('', TYPED);
      expect([books.length, records.length]).toEqual([0, 0]);
      expect([model.unasked, model.loading, model.failure]).toEqual([true, false, null]);
    });

    it('drops the answer to filters that were changed since', async () => {
      const { model, books } = setUp();
      model.open();
      model.filter(FILTERED);
      books[1]?.answer(200, { books: [book('new')] });
      await settled();
      books[0]?.answer(200, { books: [book('old')] });
      await settled();
      expect(model.books.map((row) => row.book.name)).toEqual(['new']);
    });

    it('marks the values at the match asked', async () => {
      const { model, records, books } = setUp();
      model.open('бугуй', { ...NO_FILTERS, match: Match.Typos });
      books[0]?.answer(200, { books: [] });
      records[0]?.answer(200, { hits: [hit('a', 'r1')], capped: false });
      await settled();
      expect([model.match, model.groups[0]?.rows[0]?.lines.close]).toEqual([Match.Typos, true]);
    });
  });
});
