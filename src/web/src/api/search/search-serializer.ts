export const serializeSearchToApi = (
  route: string,
  repository: string,
  text: string,
  cursor: string | null,
): string => {
  const query = new URLSearchParams({ repository, q: text });

  if (cursor) {
    query.set('cursor', cursor);
  }

  return `/api/repositories/${route}?${query.toString()}`;
};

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
