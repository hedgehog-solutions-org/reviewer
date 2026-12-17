import type { BookCommit } from '@typings/history';
import { ok } from './fake-http';

export const COMMITS = 'GET /api/books/a/commits';

export const commit = (id: string, more: Partial<BookCommit> = {}): BookCommit => ({
  id,
  at: '2026-11-02T10:00:00Z',
  by: 'Ivan',
  email: 'ivan@example.org',
  entries: 1,
  counts: { record: { changed: 1 } },
  ...more,
});

export const commitsPage = (commits: readonly BookCommit[], next: string | null = null) => (
  ok({ commits, next })
);

export const commitPath = (id: string, cursor: string | null = null): string => (
  `GET /api/books/a/commits/${id}${cursor === null ? '' : `?cursor=${cursor}`}`
);
