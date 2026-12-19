import { describe, expect, it } from 'vitest';
import type { AppState } from '@typings/app';
import Theme from '@domain/app';
import type { BookSummary, RecordHit } from '@typings/repository';
import SearchApi from '@api/search';
import { deserializeBookSummaries } from '@api/shared-schema';
import { RecordType } from '@domain/book';
import { Match, NO_FILTERS } from '@domain/search';
import type { SearchFilters } from '@typings/search-filters';
import fakeHttp, { ok } from '../../support/fake-http';

const SUMMARY: BookSummary = {
  id: 'b1',
  title: 'Тестова книга',
  place: 'Домоткань',
  description: 'Книга для перевірок.',
  archive: {
    name: 'ДАДнО', fonds: 'Р-6508', inventory: '14', file: '164',
  },
  yearFrom: 1946,
  yearTo: 1946,
  revision: 37,
  records: 2,
  accepted: 1,
  descriptionReview: 'accepted',
  uploader: 'Olena',
  updatedAt: '2026-11-21',
};

const HIT: RecordHit = {
  book: {
    id: 'b1', title: 'Тестова книга', place: 'Домоткань', yearFrom: 1946, yearTo: 1946,
  },
  part: { id: 'births', title: 'Народження' },
  record: {
    id: 'r1', type: 'birth', year: 1946, no: '1', date: '11.01.1946',
  },
  values: [
    { key: 'fields.child', label: { uk: 'Дитина', en: 'Child' }, value: 'Дунай Володя' },
    { key: 'no', label: 'No', value: '1' },
  ],
  review: 'accepted',
  last: {
    at: '2026-11-28T10:00:00.000Z', by: 'Maria', action: 'accepted', email: 'm@example.org',
  },
  written: { at: '2026-11-27T12:00:00.000Z', by: 'Olena', action: 'created' },
};

const STATE: AppState = {
  folder: '/books/b1',
  name: 'b1',
  position: null,
  theme: Theme.System,
  language: 'uk',
  split: 50,
  identity: { name: '', email: '' },
  version: '1.0',
  spec: '1.0',
  desktop: true,
  updates: false,
  recent: [],
};

const R = 'https://r.example.org';
const F = NO_FILTERS;
const REPOSITORY = `repository=${encodeURIComponent(R)}`;

const EVERY_FILTER: SearchFilters = {
  match: Match.Similar,
  types: [RecordType.Birth, RecordType.Other],
  yearFrom: 1840,
  yearTo: 1880,
  place: ' Домоткань ',
  archive: 'ДАКО',
  reference: '127-1012',
};

const FILTERED = [
  `yearFrom=1840&yearTo=1880&place=${encodeURIComponent('Домоткань')}`,
  `archive=${encodeURIComponent('ДАКО')}&reference=127-1012`,
].join('&');

describe('SearchApi', () => {
  it('asks GET /api/repositories/books with the repository and the text', async () => {
    const path = `/api/repositories/books?repository=${encodeURIComponent(R)}&q=Dunai&match=90`;
    const http = fakeHttp({ [`GET ${path}`]: ok({ books: [SUMMARY], next: 'c2' }) });
    const answer = await new SearchApi(http).searchBooks(R, 'Dunai', null, F);
    expect(http.calls[0]).toEqual({ method: 'GET', path, body: undefined });
    expect(answer.data).toEqual({ books: [SUMMARY], next: 'c2' });
  });

  it('asks for the next page of books with the cursor after the text', async () => {
    const path = `/api/repositories/books?repository=${encodeURIComponent(R)}&q=a+b&cursor=c2&match=90`;
    const http = fakeHttp({ [`GET ${path}`]: ok({ books: [], next: null }) });
    const answer = await new SearchApi(http).searchBooks(R, 'a b', 'c2', F);
    expect(http.calls[0]?.path).toBe(path);
    expect(answer.data.next).toBeNull();
  });

  it('no more pages is a next that is null or left out', async () => {
    const path = `/api/repositories/books?repository=${encodeURIComponent(R)}&q=x&match=90`;
    const http = fakeHttp({ [`GET ${path}`]: ok({ books: [SUMMARY] }) });
    const answer = await new SearchApi(http).searchBooks(R, 'x', null, F);
    expect(answer.data.next).toBeNull();
  });

  it('a list of books keeps only the entries that are objects with a text id', async () => {
    const path = `/api/repositories/books?repository=${encodeURIComponent(R)}&q=x&match=90`;
    const odd = [SUMMARY, 'text', null, [], { id: 5 }, { title: 'no id' }, { id: 'b2' }];
    const http = fakeHttp({ [`GET ${path}`]: ok({ books: odd, next: null }) });
    const answer = await new SearchApi(http).searchBooks(R, 'x', null, F);
    expect(answer.data.books.map((book) => book.id)).toEqual(['b1', 'b2']);
  });

  it('a list that is not a list is no books', () => {
    expect(deserializeBookSummaries('nothing')).toEqual([]);
    expect(deserializeBookSummaries(undefined)).toEqual([]);
    expect(deserializeBookSummaries({ id: 'b1' })).toEqual([]);
  });

  it('asks GET /api/repositories/records and gives the hits as the domain has them', async () => {
    const path = `/api/repositories/records?repository=${encodeURIComponent(R)}&q=Dunai&match=90`;
    const http = fakeHttp({ [`GET ${path}`]: ok({ hits: [HIT], next: null }) });
    const answer = await new SearchApi(http).searchRecords(R, 'Dunai', null, F);
    expect(http.calls[0]?.path).toBe(path);
    expect(answer.data).toEqual({ hits: [HIT], next: null });
  });

  it('a hit may have no written line and its record may have no type', async () => {
    const { written, ...plain } = HIT;
    const bare = { ...plain, record: { id: 'r2' } };
    const path = `/api/repositories/records?repository=${encodeURIComponent(R)}&q=x&cursor=c&match=90`;
    const http = fakeHttp({ [`GET ${path}`]: ok({ hits: [bare], next: 'c3' }) });
    const answer = await new SearchApi(http).searchRecords(R, 'x', 'c', F);
    expect(written).toBeDefined();
    expect(answer.data.hits[0]?.written).toBeUndefined();
    expect(answer.data.hits[0]?.record).toEqual({ id: 'r2' });
  });

  it('asks POST /api/repositories/download with the book, the folder and the record', async () => {
    const http = fakeHttp({ 'POST /api/repositories/download': ok(STATE) });
    const answer = await new SearchApi(http).download(R, 'b1', '/books/b1', 'r1');

    expect(http.calls[0]).toEqual({
      method: 'POST',
      path: '/api/repositories/download',
      body: {
        repository: R, book: 'b1', folder: '/books/b1', record: 'r1',
      },
    });

    expect(answer.data.folder).toBe('/books/b1');
  });

  it('a download with no record sends no record key', async () => {
    const http = fakeHttp({ 'POST /api/repositories/download': ok(STATE) });
    await new SearchApi(http).download(R, 'b1', '/books/b1');
    expect(http.calls[0]?.body).toEqual({ repository: R, book: 'b1', folder: '/books/b1' });
  });

  it('asks GET /api/repositories/held with the books joined by commas', async () => {
    const path = `/api/repositories/held?repository=${encodeURIComponent(R)}&books=b1%2Cb2`;
    const http = fakeHttp({ [`GET ${path}`]: ok({ held: ['b1'] }) });
    const answer = await new SearchApi(http).getHeld(R, ['b1', 'b2']);
    expect(http.calls[0]?.path).toBe(path);
    expect(answer.data).toEqual({ held: ['b1'] });
  });

  it('asks POST /api/repositories/open with the book and the record', async () => {
    const http = fakeHttp({ 'POST /api/repositories/open': ok(STATE) });
    await new SearchApi(http).open(R, 'b1', 'r1');

    expect(http.calls[0]).toEqual({
      method: 'POST',
      path: '/api/repositories/open',
      body: { repository: R, book: 'b1', record: 'r1' },
    });
  });

  it('opening with no record sends no record key', async () => {
    const http = fakeHttp({ 'POST /api/repositories/open': ok(STATE) });
    await new SearchApi(http).open(R, 'b1');
    expect(http.calls[0]?.body).toEqual({ repository: R, book: 'b1' });
  });

  it('asks GET /api/local/books with the text and gives the books of this computer', async () => {
    const book = {
      folder: '/books',
      name: 'Книга 1946',
      title: 'Тестова книга',
      place: 'Домоткань',
      description: '',
      records: 2,
      yearFrom: 1946,
      archive: { name: 'ДАДнО' },
    };

    const path = '/api/local/books?q=Dunai&match=90';
    const http = fakeHttp({ [`GET ${path}`]: ok({ books: [{ ...book, more: 1 }] }) });
    const answer = await new SearchApi(http).searchLocalBooks('Dunai', F);
    expect(http.calls[0]?.path).toBe(path);
    expect(answer.data.books).toEqual([book]);
  });

  it('asks GET /api/local/records with the text and gives the hits and whether there were more', async () => {
    const hit = {
      folder: '/books',
      name: 'Книга 1946',
      book: { title: 'Тестова книга', place: 'Домоткань' },
      part: HIT.part,
      record: HIT.record,
      values: HIT.values,
    };

    const path = `/api/local/records?q=${encodeURIComponent('Дунай')}&match=90`;
    const http = fakeHttp({ [`GET ${path}`]: ok({ hits: [hit], capped: true }) });
    const answer = await new SearchApi(http).searchLocalRecords('Дунай', F);
    expect(http.calls[0]?.path).toBe(path);
    expect(answer.data).toEqual({ hits: [hit], capped: true });
  });

  it('asks POST /api/local/open with the folder, the name and the record, and gives the state', async () => {
    const http = fakeHttp({ 'POST /api/local/open': ok(STATE) });
    const answer = await new SearchApi(http).openLocal('/books', 'Книга 1946', 'r1');

    expect(http.calls[0]).toEqual({
      method: 'POST', path: '/api/local/open', body: { folder: '/books', name: 'Книга 1946', record: 'r1' },
    });

    expect(answer.data).toEqual(STATE);
    await new SearchApi(http).openLocal('/books', 'Книга 1946');
    expect(http.calls[1]?.body).toEqual({ folder: '/books', name: 'Книга 1946' });
  });

  it('a search of a repository that needs a sign-in is a refusal with its code', async () => {
    const payload = { error: 'sign in', code: 'sign_in_needed', repository: R };
    const path = `/api/repositories/held?repository=${encodeURIComponent(R)}&books=b1`;
    const http = fakeHttp({ [`GET ${path}`]: { status: 409, payload } });
    const answer = await new SearchApi(http).getHeld(R, ['b1']);
    expect(answer.conflict).toBe(true);
    expect(answer.refusal?.repository).toBe(R);
  });

  it('an answer with an unknown kind is accepted', async () => {
    const hit = {
      ...HIT,
      review: 'under_audit',
      values: [{
        key: 'k', label: 'K', value: 'v', hint: 'new',
      }],
      novelty: 1,
    };

    const path = `/api/repositories/records?repository=${encodeURIComponent(R)}&q=x&match=90`;
    const http = fakeHttp({ [`GET ${path}`]: ok({ hits: [hit], next: null, more: 1 }) });
    const answer = await new SearchApi(http).searchRecords(R, 'x', null, F);
    expect(answer.data.hits[0]?.review).toBe('under_audit');
    expect(answer.data.hits[0]?.values[0]).toEqual({ key: 'k', label: 'K', value: 'v' });
    expect(answer.data).not.toHaveProperty('more');
  });

  it('a book with a description review this version does not know is accepted', async () => {
    const path = `/api/repositories/books?repository=${encodeURIComponent(R)}&q=x&match=90`;
    const book = { ...SUMMARY, descriptionReview: 'under_audit', badge: 1 };
    const http = fakeHttp({ [`GET ${path}`]: ok({ books: [book], next: null }) });
    const answer = await new SearchApi(http).searchBooks(R, 'x', null, F);
    expect(answer.data.books[0]?.descriptionReview).toBe('under_audit');
  });

  it('asks for books with the match and every filter that is set, the place trimmed, and no type', async () => {
    const path = `/api/repositories/books?${REPOSITORY}&q=x&cursor=c2&match=75&${FILTERED}`;
    const http = fakeHttp({ [`GET ${path}`]: ok({ books: [], next: null }) });
    await new SearchApi(http).searchBooks(R, 'x', 'c2', EVERY_FILTER);
    expect(http.calls[0]?.path).toBe(path);
  });

  it('asks for records with the types joined by commas, then the other filters that are set', async () => {
    const path = `/api/repositories/records?${REPOSITORY}&q=x&match=75&type=birth%2Cother&${FILTERED}`;
    const http = fakeHttp({ [`GET ${path}`]: ok({ hits: [], next: null }) });
    await new SearchApi(http).searchRecords(R, 'x', null, EVERY_FILTER);
    expect(http.calls[0]?.path).toBe(path);
  });

  it('sends a filter that is not set or only white space as nothing, and the match always', async () => {
    const blank = { ...F, place: '  ', reference: ' ' };
    const path = `/api/repositories/records?${REPOSITORY}&q=x&match=90`;
    const http = fakeHttp({ [`GET ${path}`]: ok({ hits: [], next: null }) });
    await new SearchApi(http).searchRecords(R, 'x', null, blank);
    expect(http.calls[0]?.path).toBe(path);
  });

  it('asks this computer for its books and records with the match and the filters, books by no type', async () => {
    const books = `/api/local/books?q=x&match=75&${FILTERED}`;
    const records = `/api/local/records?q=x&match=75&type=birth%2Cother&${FILTERED}`;

    const http = fakeHttp({
      [`GET ${books}`]: ok({ books: [] }), [`GET ${records}`]: ok({ hits: [], capped: false }),
    });

    await new SearchApi(http).searchLocalBooks('x', EVERY_FILTER);
    await new SearchApi(http).searchLocalRecords('x', EVERY_FILTER);
    expect(http.calls.map((call) => call.path)).toEqual([books, records]);
  });

  it('asks GET /api/repositories/places with the repository and the text, and gives the places', async () => {
    const path = `/api/repositories/places?${REPOSITORY}&q=${encodeURIComponent('Домот')}`;
    const places = [{ place: 'Домоткань, Верхньодніпровський повіт', books: 14 }];
    const http = fakeHttp({ [`GET ${path}`]: ok({ places }) });
    const answer = await new SearchApi(http).getPlaces(R, 'Домот');
    expect(http.calls[0]?.path).toBe(path);
    expect(answer.data).toEqual({ places });
  });

  it('asks GET /api/local/places with the text', async () => {
    const path = '/api/local/places?q=Dom';
    const http = fakeHttp({ [`GET ${path}`]: ok({ places: [{ place: 'Domotkan', books: 1 }] }) });
    const answer = await new SearchApi(http).getLocalPlaces('Dom');
    expect(answer.data.places).toEqual([{ place: 'Domotkan', books: 1 }]);
  });

  it('asks GET /api/repositories/archives and /api/local/archives, and gives the archives', async () => {
    const archives = [{ name: 'ДАКО', books: 6 }];

    const http = fakeHttp({
      [`GET /api/repositories/archives?${REPOSITORY}`]: ok({ archives }),
      'GET /api/local/archives': ok({ archives: [] }),
    });

    expect((await new SearchApi(http).getArchives(R)).data).toEqual({ archives });
    expect((await new SearchApi(http).getLocalArchives()).data).toEqual({ archives: [] });
  });
});
