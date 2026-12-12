import type { RawAnswer } from '@api/answer';
import { serializeHeldToApi, serializeSearchToApi } from '@api/search/search-serializer';
import type { BookSummary, RecordHit, Repository } from '@typings/repository';
import { ok } from './fake-http';

export const HEDGEHOG: Repository = {
  address: 'https://ged.hedgehogsolutions.org', name: 'Hedgehog', builtIn: true, account: null, protocol: null,
};

export const ARCHIVE: Repository = {
  address: 'https://ged.example.org', name: 'Archive', builtIn: false, account: null, protocol: null,
};

export const LIST = 'GET /api/repositories';
export const DOWNLOAD = 'POST /api/repositories/download';
export const OPEN = 'POST /api/repositories/open';

export const listing = (...repositories: Repository[]): RawAnswer => ok({ repositories });

export const booksAt = (text = '', cursor: string | null = null, repository = HEDGEHOG.address) => (
  `GET ${serializeSearchToApi('books', repository, text, cursor)}`
);

export const recordsAt = (
  text: string,
  cursor: string | null = null,
  repository = HEDGEHOG.address,
) => `GET ${serializeSearchToApi('records', repository, text, cursor)}`;

export const heldAt = (books: readonly string[], repository = HEDGEHOG.address) => (
  `GET ${serializeHeldToApi(repository, books)}`
);

export const book = (id: string, title = `Book ${id}`): BookSummary => ({
  id,
  title,
  place: 'Домоткань',
  yearFrom: 1946,
  yearTo: 1946,
  revision: 1,
  records: 2,
  accepted: 1,
  descriptionReview: 'accepted',
  uploader: 'Olena',
  updatedAt: '2026-11-21',
});

export const books = (list: readonly BookSummary[], next: string | null = null): RawAnswer => (
  ok({ books: list, next })
);

export const hit = (bookId: string, recordId: string, value = 'Дунай Володя'): RecordHit => ({
  book: {
    id: bookId, title: `Book ${bookId}`, place: 'Домоткань', yearFrom: 1946, yearTo: 1947,
  },
  part: { id: 'births', title: 'Народження' },
  record: {
    id: recordId, type: 'birth', year: 1946, no: recordId, date: '11.01.1946',
  },
  values: [{ key: 'fields.child', label: { uk: 'Дитина', en: 'Child' }, value }],
  review: 'waiting',
  last: { at: '2026-11-28T10:00:00.000Z', by: 'Maria', action: 'accepted' },
  written: {
    at: '2026-11-27T12:00:00.000Z', by: 'Olena', action: 'created', email: 'olena@example.org',
  },
});

export const hits = (list: readonly RecordHit[], next: string | null = null): RawAnswer => (
  ok({ hits: list, next })
);

export const held = (...ids: string[]): RawAnswer => ok({ held: ids });

export const refused = (error: string, status = 422, more: object = {}): RawAnswer => (
  { status, payload: { error, ...more } }
);
