import type { SearchFilters } from '@typings/search-filters';

export enum SearchRoute {
  Books = 'books',
  Records = 'records',
}

// WHY: a filter that is not set is not sent; a book has no type, so books are never asked by one.
const withFilters = (query: URLSearchParams, route: SearchRoute, filters: SearchFilters) => {
  query.set('match', String(filters.match));

  if (route === SearchRoute.Records && filters.types.length > 0) {
    query.set('type', filters.types.join(','));
  }

  const texts: readonly [string, string][] = [
    ['yearFrom', filters.yearFrom === null ? '' : String(filters.yearFrom)],
    ['yearTo', filters.yearTo === null ? '' : String(filters.yearTo)],
    ['place', filters.place.trim()],
    ['archive', filters.archive.trim()],
    ['reference', filters.reference.trim()],
  ];

  texts.filter(([, value]) => value !== '').forEach(([name, value]) => query.set(name, value));

  return query.toString();
};

export const serializeSearchToApi = (
  route: SearchRoute,
  repository: string,
  text: string,
  cursor: string | null,
  filters: SearchFilters,
): string => {
  const query = new URLSearchParams({ repository, q: text });

  if (cursor) {
    query.set('cursor', cursor);
  }

  return `/api/repositories/${route}?${withFilters(query, route, filters)}`;
};

export const serializeLocalSearchToApi = (
  route: SearchRoute,
  text: string,
  filters: SearchFilters,
): string => `/api/local/${route}?${withFilters(new URLSearchParams({ q: text }), route, filters)}`;

export const serializePlacesToApi = (repository: string, text: string): string => (
  `/api/repositories/places?${new URLSearchParams({ repository, q: text }).toString()}`
);

export const serializeLocalPlacesToApi = (text: string): string => (
  `/api/local/places?${new URLSearchParams({ q: text }).toString()}`
);

export const serializeArchivesToApi = (repository: string): string => (
  `/api/repositories/archives?${new URLSearchParams({ repository }).toString()}`
);

export const LOCAL_ARCHIVES_PATH = '/api/local/archives';

export const serializeLocalOpenToApi = (folder: string, name: string, record?: string): object => (
  record === undefined ? { folder, name } : { folder, name, record }
);

export const serializeHeldToApi = (repository: string, books: readonly string[]): string => {
  const query = new URLSearchParams({ repository, books: books.join(',') });

  return `/api/repositories/held?${query.toString()}`;
};

export const serializeDownloadToApi = (
  repository: string,
  book: string,
  folder: string,
  record?: string,
): object => (record === undefined ? { repository, book, folder } : {
  repository, book, folder, record,
});

export const serializeOpenToApi = (repository: string, book: string, record?: string): object => (
  record === undefined ? { repository, book } : { repository, book, record }
);
