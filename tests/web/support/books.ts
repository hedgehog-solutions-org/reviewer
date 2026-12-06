import type {
  BookEntry, BookPayload,
  Book, BookRecord, Part,
} from '@domain/book';
import {
  PartStatus,
} from '@domain/book';

export const record = (id: string, scans: readonly string[] = [`${id}.jpg`]): BookRecord => ({
  id, scans, fields: { name: `Name ${id}` },
});

export const part = (id: string, records: readonly BookRecord[]): Part => ({
  id, title: `Part ${id}`, fields: [], records,
});

export const twoParts = (title = 'Births 1946'): Book => ({
  title,
  parts: [
    part('p1', [record('r1'), record('r2')]),
    part('p2', [record('r3')]),
  ],
});

export const onePart = (title = 'Deaths 1946'): Book => ({
  title,
  parts: [part('p9', [record('d1'), record('d2')])],
});

export const payload = (book: Book = twoParts(), more: Partial<BookPayload> = {}): BookPayload => ({
  book, version: 'v1', done: [], ...more,
});

export const entry = (id: string, more: Partial<BookEntry> = {}): BookEntry => ({
  id,
  name: id,
  title: `Title ${id}`,
  issues: 0,
  records: 3,
  done: 0,
  status: PartStatus.Draft,
  parts: [],
  error: false,
  repository: null,
  ...more,
});
