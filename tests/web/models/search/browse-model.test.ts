import { describe, expect, it } from 'vitest';

import { Answer } from '@api/answer';
import type { BookSearch, BookSummary } from '@typings/repository';
import { Translator } from '@i18n/translator';
import Messages from '@models/messages';
import BrowseModel from '@models/search/browse-model';
import BookSummaryText, { SummaryTone } from '@models/search/book-summary-text';
import answerOf from '../../support/answer-of';
import { t, tc } from '../../support/words';

const i18n = new Translator();

const UNREACHABLE = 'the repository cannot be reached';
const TOO_LONG = 'the search text is too long';
const FOLDER_HOLDS_BOOK = 'this folder already holds a book';
const FOLDER_HOLDS_OTHER = 'this folder holds the files of another book';
const FOLDER_NAME_TAKEN = "a file of this book's name is already in this folder";
const FOLDER_READ_ONLY = 'this folder cannot be written';
const FOLDER_GONE = 'that folder no longer exists';
const BAD_ANSWER = 'the repository answered something this app cannot use';
const FILE = 'k3f9x2m7qa.json';

const records = (count: number): string => `${count} ${tc(count, 'record')}`;

const progress = (accepted: number, count: number): string => (
  t('progressAccepted', { accepted, records: count }));

const withHint = (words: string): string => `${words} ${t('downloadHint')}`;

const book = (id: string, more: Partial<BookSummary> = {}): BookSummary => ({
  id,
  title: `Book ${id}`,
  revision: 1,
  records: 2,
  accepted: 2,
  descriptionReview: 'accepted',
  uploader: 'Olena',
  updatedAt: '2026-11-27T12:00:00.000Z',
  ...more,
});

const manualTimer = () => {
  let pending: { run: () => void; ms: number } | null = null;

  return {
    set(ms: number, run: () => void): void {
      pending = { run, ms };
    },
    clear(): void {
      pending = null;
    },
    get waiting(): number | null {
      return pending?.ms ?? null;
    },
    fire(): void {
      const due = pending;
      pending = null;
      due?.run();
    },
  };
};

interface Asked {
  readonly repository: string;
  readonly text: string;
  readonly cursor: string | null;
  answer(status: number, payload: unknown): Promise<void>;
  fail(): Promise<void>;
}

class FakeSearch {
  readonly asked: Asked[] = [];

  readonly search = (
    repository: string,
    text: string,
    cursor: string | null,
  ): Promise<Answer<BookSearch>> => new Promise((resolve, reject) => {
    const settle = async (run: () => void): Promise<void> => {
      run();

      await new Promise((done) => {
        setTimeout(done, 0);
      });
    };

    this.asked.push({
      repository,
      text,
      cursor,
      answer: (status, payload) => settle(() => resolve(answerOf<BookSearch>(status, payload))),
      fail: () => settle(() => reject(new Error('no server'))),
    });
  });

  last(): Asked {
    const asked = this.asked[this.asked.length - 1];

    if (!asked) {
      throw new Error('nothing asked');
    }

    return asked;
  }
}

const setUp = () => {
  const search = new FakeSearch();
  const timer = manualTimer();
  let changes = 0;

  const model = new BrowseModel(search.search, timer, i18n, () => {
    changes += 1;
  });

  return {
    search, timer, model, changes: () => changes,
  };
};

const ids = (model: BrowseModel): string[] => model.rows.map((row) => row.id);

describe('BrowseModel', () => {
  it('opening a repository lists its books at once, asking with an empty query', async () => {
    const { search, model } = setUp();
    model.open('https://a.example.org');
    expect(model.loading).toBe(true);
    expect(search.asked.map((a) => [a.repository, a.text, a.cursor])).toEqual([['https://a.example.org', '', null]]);
    await search.last().answer(200, { books: [book('b1'), book('b2')], next: null });
    expect(model.loading).toBe(false);
    expect(ids(model)).toEqual(['b1', 'b2']);
    expect(model.hasMore).toBe(false);
    expect(model.empty).toBe(null);
    expect(model.failure).toBe(null);
  });

  it('typing searches 350 ms after the last key, and Enter searches at once', async () => {
    const { search, timer, model } = setUp();
    model.open('https://a.example.org');
    await search.last().answer(200, { books: [], next: null });
    model.type('Дом');
    model.type('Домот');
    expect(search.asked.length).toBe(1);
    expect(timer.waiting).toBe(350);
    timer.fire();
    expect(search.asked.map((a) => a.text)).toEqual(['', 'Домот']);
    model.type('Домоткань');
    model.submit('Домоткань');
    expect(timer.waiting).toBe(null);
    expect(search.asked.map((a) => a.text)).toEqual(['', 'Домот', 'Домоткань']);
  });

  it('an answer that comes late for an older query is dropped', async () => {
    const { search, model } = setUp();
    model.open('https://a.example.org');
    const first = search.last();
    model.submit('Київ');
    const second = search.last();
    await second.answer(200, { books: [book('kyiv')], next: null });
    await first.answer(200, { books: [book('old')], next: null });
    expect(ids(model)).toEqual(['kyiv']);
    expect(model.loading).toBe(false);
  });

  it('a failure that comes late for an older query is dropped too', async () => {
    const { search, model } = setUp();
    model.open('https://a.example.org');
    const first = search.last();
    model.submit('Київ');
    await search.last().answer(200, { books: [book('kyiv')], next: null });
    await first.fail();
    expect(model.failure).toBe(null);
    expect(ids(model)).toEqual(['kyiv']);
  });

  it('Load more asks the next page of the same query and adds it without repeating a book', async () => {
    const { search, model } = setUp();
    model.open('https://a.example.org');
    model.submit('книга');
    await search.last().answer(200, { books: [book('b1'), book('b2')], next: 'c2' });
    expect(model.hasMore).toBe(true);
    model.more();
    expect(model.loadingMore).toBe(true);
    model.more();
    expect(search.asked.slice(1).map((a) => [a.text, a.cursor])).toEqual([['книга', null], ['книга', 'c2']]);
    await search.last().answer(200, { books: [book('b2'), book('b3')], next: null });
    expect(ids(model)).toEqual(['b1', 'b2', 'b3']);
    expect(model.hasMore).toBe(false);
    expect(model.loadingMore).toBe(false);
  });

  it('a new query drops the pages of the old one and any answer to its Load more', async () => {
    const { search, model } = setUp();
    model.open('https://a.example.org');
    await search.last().answer(200, { books: [book('b1')], next: 'c1' });
    model.more();
    const more = search.last();
    model.submit('інше');
    expect(ids(model)).toEqual([]);
    expect(model.loading).toBe(true);
    await more.answer(200, { books: [book('b2')], next: null });
    expect(ids(model)).toEqual([]);
    await search.last().answer(200, { books: [book('x')], next: null });
    expect(ids(model)).toEqual(['x']);
  });

  it('typing the query the list is already of asks nothing', async () => {
    const { search, timer, model } = setUp();
    model.open('https://a.example.org');
    await search.last().answer(200, { books: [], next: null });
    model.type('');
    timer.fire();
    expect(search.asked.length).toBe(1);
  });

  it('choosing another repository searches it with the text typed so far', async () => {
    const { search, model } = setUp();
    model.open('https://a.example.org');
    model.type('Дом');
    model.choose('https://b.example.org');
    expect([search.last().repository, search.last().text]).toEqual(['https://b.example.org', 'Дом']);
  });

  it('an empty list says the repository has no books without a query, and nothing found with one', async () => {
    const { search, model } = setUp();
    model.open('https://a.example.org');
    await search.last().answer(200, { books: [], next: null });
    expect(model.empty).toBe(t('browseNoBooks'));
    model.submit('ніщо');
    await search.last().answer(200, { books: [], next: null });
    expect(model.empty).toBe(t('browseNothing'));
  });

  it('an unreachable repository can be retried, and the retry asks the same query again', async () => {
    const { search, model } = setUp();
    model.open('https://a.example.org');
    model.submit('Дом');
    await search.last().answer(502, { error: UNREACHABLE });
    expect(model.failure).toEqual({ text: t('browseUnreachable'), retry: true });
    expect(model.empty).toBe(null);
    model.retry();
    expect(model.failure).toBe(null);
    expect(model.loading).toBe(true);
    expect([search.last().text, search.last().cursor]).toEqual(['Дом', null]);
    await search.last().answer(200, { books: [book('b1')], next: null });
    expect(ids(model)).toEqual(['b1']);
  });

  it('a failed Load more keeps the list, and its retry asks for that same page again', async () => {
    const { search, model } = setUp();
    model.open('https://a.example.org');
    await search.last().answer(200, { books: [book('b1')], next: 'c1' });
    model.more();
    await search.last().fail();
    expect(ids(model)).toEqual(['b1']);
    expect(model.failure).toEqual({ text: t('notResponding'), retry: true });
    model.retry();
    expect(search.last().cursor).toBe('c1');
    await search.last().answer(200, { books: [book('b2')], next: null });
    expect(ids(model)).toEqual(['b1', 'b2']);
    expect(model.failure).toBe(null);
  });

  it('any other refusal is said in its own words, with no retry offered', async () => {
    const { search, model } = setUp();
    model.open('https://a.example.org');
    model.submit('x'.repeat(201));
    await search.last().answer(400, { error: TOO_LONG });
    expect(model.failure).toEqual({ text: Messages.asSentence(TOO_LONG), retry: false });
  });

  it('closing drops the waiting search and any answer still to come', async () => {
    const { search, timer, model } = setUp();
    model.open('https://a.example.org');
    const pending = search.last();
    model.type('Дом');
    model.close();
    expect(timer.waiting).toBe(null);
    await pending.answer(200, { books: [book('b1')], next: null });
    expect(ids(model)).toEqual([]);
  });

  it('the listener is told of every change', async () => {
    const { search, model, changes } = setUp();
    model.open('https://a.example.org');
    const before = changes();
    await search.last().answer(200, { books: [book('b1')], next: null });
    expect(changes() > before).toBeTruthy();
  });

  it('a result row shows the title, then place, years and archive reference, then records, accepted count, uploader and date', async () => {
    const { search, model } = setUp();
    model.open('https://a.example.org');

    await search.last().answer(200, {
      books: [book('b1', {
        title: 'Метрична книга, 1946',
        place: 'Домоткань',
        yearFrom: 1946,
        yearTo: 1948,
        archive: {
          name: 'ДАДнО', fonds: 'Р-6508', inventory: '14', file: '164',
        },
        records: 1,
        accepted: 0,
      })],
      next: null,
    });

    const [row] = model.rows;
    const [second, third] = row?.summary.lines ?? [];
    expect(row?.summary.title).toBe('Метрична книга, 1946');

    expect(second?.pieces.map((p) => p.text)).toEqual([
      'Домоткань', '1946–1948', [
        'ДАДнО',
        t('archiveFonds', { value: 'Р-6508' }),
        t('archiveInventory', { value: '14' }),
        t('archiveFile', { value: '164' }),
      ].join(', ')]);

    expect(third?.pieces.map((p) => [p.text, p.tone])).toEqual([
      [records(1), SummaryTone.Plain],
      [progress(0, 1), SummaryTone.Unreviewed],
      [t('bookUploader', { name: 'Olena' }), SummaryTone.Plain],
      ['Nov 27, 2026', SummaryTone.Plain],
    ]);
  });

  it('a result row leaves out what a book does not have', async () => {
    const { search, model } = setUp();
    model.open('https://a.example.org');

    await search.last().answer(200, {
      books: [
        book('b1', { yearFrom: 1946, yearTo: 1946, archive: { name: 'ЦДІАК', file: '7' } }),
        book('b2', {
          yearTo: 1950, descriptionReview: 'archived', uploader: '', updatedAt: 'soon',
        }),
      ],
      next: null,
    });

    const [one, two] = model.rows;

    expect(one?.summary.lines[0]?.pieces.map((p) => p.text))
      .toEqual(['1946', `ЦДІАК, ${t('archiveFile', { value: '7' })}`]);

    expect(two?.summary.lines[0]?.pieces.map((p) => p.text)).toEqual(['1950']);

    expect(two?.summary.lines[1]?.pieces.map((p) => [p.text, p.tone])).toEqual([
      [records(2), SummaryTone.Plain],
      [progress(2, 2), SummaryTone.Unreviewed],
      ['soon', SummaryTone.Plain]]);
  });

  it('the publish dialog\'s candidate line shows place, years, status, records and uploader', () => {
    const text = new BookSummaryText(i18n);

    const line = text.candidate(book('b1', {
      place: 'Домоткань', yearFrom: 1946, yearTo: 1946,
    }));

    expect(line.title).toBe('Book b1');

    expect(line.lines.map((l) => l.pieces.map((p) => p.text))).toEqual([
      ['Домоткань', '1946', t('bookAccepted'), records(2), t('bookUploader', { name: 'Olena' })]]);
  });

  it('only one download runs at a time, and a refusal is said on its row', async () => {
    const { search, model } = setUp();
    model.open('https://a.example.org');
    await search.last().answer(200, { books: [book('b1'), book('b2')], next: null });
    expect(model.beginDownload('b1')).toBe(true);
    expect(model.beginDownload('b2')).toBe(false);
    expect(model.downloading).toBe(true);
    expect(model.rows.map((row) => row.downloading)).toEqual([true, false]);
    model.downloadFailed('b1', answerOf(409, { error: FOLDER_HOLDS_BOOK }));
    expect(model.downloading).toBe(false);
    expect(model.rows[0]?.error).toBe(withHint(Messages.asSentence(FOLDER_HOLDS_BOOK)));
    expect(model.beginDownload('b2')).toBe(true);
    expect(model.rows[0]?.error).toBe(null);
  });

  it('each refusal of a download is said in the page\'s words, with a hint where one helps', async () => {
    const { search, model } = setUp();
    model.open('https://a.example.org');
    await search.last().answer(200, { books: [book('b1')], next: null });

    const said = (answer: Answer<unknown> | null): string | null => {
      model.beginDownload('b1');
      model.downloadFailed('b1', answer);

      return model.rows[0]?.error ?? null;
    };

    expect(said(answerOf(409, { error: FOLDER_HOLDS_OTHER })))
      .toBe(withHint(Messages.asSentence(FOLDER_HOLDS_OTHER)));

    expect(said(answerOf(409, { error: FOLDER_NAME_TAKEN, file: FILE })))
      .toBe(withHint(t('downloadNameTaken', { file: FILE })));

    expect(said(answerOf(400, { error: FOLDER_READ_ONLY })))
      .toBe(Messages.asSentence(FOLDER_READ_ONLY));

    expect(said(answerOf(400, { error: FOLDER_GONE }))).toBe(Messages.asSentence(FOLDER_GONE));

    expect(said(answerOf(502, { error: BAD_ANSWER, code: 'bad_answer' })))
      .toBe(Messages.asSentence(BAD_ANSWER));

    expect(said(answerOf(502, { error: UNREACHABLE }))).toBe(Messages.asSentence(UNREACHABLE));
    expect(said(null)).toBe(t('notResponding'));
  });

  it('a new query forgets the download refusals of the rows', async () => {
    const { search, model } = setUp();
    model.open('https://a.example.org');
    await search.last().answer(200, { books: [book('b1')], next: null });
    model.beginDownload('b1');
    model.downloadFailed('b1', answerOf(400, { error: FOLDER_READ_ONLY }));
    model.submit('x');
    await search.last().answer(200, { books: [book('b1')], next: null });
    expect(model.rows[0]?.error).toBe(null);
  });

  it('typing the same query again searches once the last try failed', async () => {
    const { search, timer, model } = setUp();
    model.open('https://a.example.org');
    model.submit('Дом');
    await search.last().answer(502, { error: UNREACHABLE });
    model.type('Дом');
    timer.fire();
    expect(search.asked.map((a) => a.text)).toEqual(['', 'Дом', 'Дом']);
  });

  it('a finished download lets the next one begin', async () => {
    const { search, model } = setUp();
    model.open('https://a.example.org');
    await search.last().answer(200, { books: [book('b1'), book('b2')], next: null });
    model.beginDownload('b1');
    model.downloadDone();
    expect(model.downloading).toBe(false);
    expect(model.beginDownload('b2')).toBe(true);
  });

  it('nothing is said of an empty list while its first page is still being read', async () => {
    const { search, model } = setUp();
    model.open('https://a.example.org');
    await search.last().answer(200, { books: [], next: null });
    model.submit('ніщо');
    expect(model.empty).toBe(null);
  });
});
