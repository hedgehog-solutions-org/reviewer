import type { RawAnswer } from '@api/answer';
import {
  LOCAL_ARCHIVES_PATH, SearchRoute, serializeArchivesToApi, serializeHeldToApi,
  serializeLocalPlacesToApi, serializeLocalSearchToApi, serializePlacesToApi, serializeSearchToApi,
} from '@api/search/search-serializer';
import { NO_FILTERS } from '@domain/search';
import type {
  BookSummary, LocalBook, LocalHit, RecordHit, Repository,
} from '@typings/repository';
import type { SearchFilters } from '@typings/search-filters';
import { ok } from './fake-http';

export const HEDGEHOG: Repository = {
  address: 'https://ged.hedgehogsolutions.org', name: 'Hedgehog', builtIn: true, account: null,
};

export const ARCHIVE: Repository = {
  address: 'https://ged.example.org', name: 'Archive', builtIn: false, account: null,
};

export const LIST = 'GET /api/repositories';
export const DOWNLOAD = 'POST /api/repositories/download';
export const OPEN = 'POST /api/repositories/open';
export const LOCAL_OPEN = 'POST /api/local/open';
export const LOCAL_FOLDER = '/books';

export const listing = (...repositories: Repository[]): RawAnswer => ok({ repositories });

// WHY: the filters a test sets, over those the page starts with.
export const filtersOf = (changes: Partial<SearchFilters> = {}): SearchFilters => (
  { ...NO_FILTERS, ...changes }
);

export const booksAt = (
  text = '',
  cursor: string | null = null,
  repository = HEDGEHOG.address,
  filters: SearchFilters = NO_FILTERS,
) => `GET ${serializeSearchToApi(SearchRoute.Books, repository, text, cursor, filters)}`;

export const recordsAt = (
  text: string,
  cursor: string | null = null,
  repository = HEDGEHOG.address,
  filters: SearchFilters = NO_FILTERS,
) => `GET ${serializeSearchToApi(SearchRoute.Records, repository, text, cursor, filters)}`;

export const placesAt = (text = '', repository = HEDGEHOG.address) => (
  `GET ${serializePlacesToApi(repository, text)}`
);

export const archivesAt = (repository = HEDGEHOG.address) => (
  `GET ${serializeArchivesToApi(repository)}`
);

export const localPlacesAt = (text = '') => `GET ${serializeLocalPlacesToApi(text)}`;
export const LOCAL_ARCHIVES = `GET ${LOCAL_ARCHIVES_PATH}`;

export const placeList = (...places: [string, number][]): RawAnswer => ok({
  places: places.map(([place, count]) => ({ place, books: count })),
});

export const archiveList = (...archives: [string, number][]): RawAnswer => ok({
  archives: archives.map(([name, count]) => ({ name, books: count })),
});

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

export const localBooksAt = (text = '', filters: SearchFilters = NO_FILTERS) => (
  `GET ${serializeLocalSearchToApi(SearchRoute.Books, text, filters)}`
);

export const localRecordsAt = (text: string, filters: SearchFilters = NO_FILTERS) => (
  `GET ${serializeLocalSearchToApi(SearchRoute.Records, text, filters)}`
);

export const localBook = (name: string, title = `Local ${name}`): LocalBook => ({
  folder: LOCAL_FOLDER, name, title, place: 'Домоткань', description: '', records: 2, yearFrom: 1946,
});

export const localBooks = (...list: LocalBook[]): RawAnswer => ok({ books: list });

export const localHit = (name: string, recordId: string, value = 'Дунай Володя'): LocalHit => ({
  folder: LOCAL_FOLDER,
  name,
  book: { title: `Local ${name}`, place: 'Домоткань', yearFrom: 1946 },
  part: { id: 'births', title: 'Народження' },
  record: {
    id: recordId, type: 'birth', year: 1946, no: recordId,
  },
  values: [{ key: 'fields.child', label: { uk: 'Дитина', en: 'Child' }, value }],
});

export const localHits = (list: readonly LocalHit[], capped = false): RawAnswer => (
  ok({ hits: list, capped })
);

export const held = (...ids: string[]): RawAnswer => ok({ held: ids });

export const refused = (error: string, status = 422, more: object = {}): RawAnswer => (
  { status, payload: { error, ...more } }
);
