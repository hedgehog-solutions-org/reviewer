import { type APIRequestContext, expect } from '@playwright/test';
import { FIXTURE_ENV } from './server';

export const R1 = 'aaaaaaaaaa01';
export const R2 = 'aaaaaaaaaa02';
export const CHILD = 'fields.child';
export const BOOK_NAME = 'Книга 1946';

const ORIGINAL: readonly (readonly [string, string])[] = [
  [R1, 'Дунай __Володя__'],
  [R2, 'Стадник Виктор'],
];

export interface Entry { readonly id: string; readonly name: string; readonly error?: boolean }
interface Stored { readonly id: string; readonly fields: Record<string, string> }
interface Payload {
  readonly version: string;
  readonly book: { readonly parts: readonly { readonly records: readonly Stored[] }[] };
}

const records = (payload: Payload) => payload.book.parts.flatMap((part) => part.records);

export const openFixture = async (request: APIRequestContext): Promise<void> => {
  const fixture = process.env[FIXTURE_ENV];
  expect(fixture, 'the fixture folder is made by the global setup').toBeTruthy();
  expect((await request.post('/api/open', { data: { path: fixture } })).ok()).toBe(true);
};

// WHY: the other specs start from the home page, as the server starts.
export const closeFolder = async (request: APIRequestContext): Promise<void> => {
  expect((await request.post('/api/close')).ok()).toBe(true);
};

export const theBook = async (request: APIRequestContext): Promise<Entry> => {
  const books = await (await request.get('/api/books')).json() as Entry[];
  const book = books.find((each) => each.name === BOOK_NAME && !each.error);
  expect(book, 'the fixture holds the book with two parts').toBeTruthy();

  return book!;
};

export const placeAt = async (request: APIRequestContext, book: Entry, record = R1) => {
  const placed = await request.put('/api/position', { data: { book: book.name, record } });
  expect(placed.ok()).toBe(true);
};

export const restore = async (request: APIRequestContext, book: Entry): Promise<void> => {
  await ORIGINAL.reduce(async (before, [record, value]) => {
    await before;
    const payload = await (await request.get(`/api/books/${book.id}`)).json() as Payload;

    if (records(payload).find((each) => each.id === record)?.fields.child === value) {
      return;
    }

    const put = await request.put(`/api/books/${book.id}`, {
      data: {
        version: payload.version, record, key: CHILD, value,
      },
    });

    expect(put.ok()).toBe(true);
  }, Promise.resolve());
};
