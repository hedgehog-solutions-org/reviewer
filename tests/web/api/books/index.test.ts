import { describe, expect, it } from 'vitest';
import type { BookEntry, BookPayload } from '@typings/book';
import type { BookDetails, DetailsChange } from '@typings/details';
import { PartStatus } from '@domain/book';
import BooksApi from '@api/books';
import fakeHttp, { ok } from '../../support/fake-http';

const PART = {
  id: 'births',
  title: 'Народження',
  status: PartStatus.Draft,
  fields: [{ key: 'child', label: { uk: 'Дитина', en: 'Child' } }],
  records: [{
    id: 'aaaaaaaaaa01',
    type: 'birth',
    year: 1946,
    no: '1',
    date: '11.01.1946',
    scans: ['120645240_00316'],
    fields: { child: 'Дунай __Володя__' },
  }, {
    id: 'aaaaaaaaaa02',
    scans: [],
    fields: {},
  }],
};

const PAYLOAD: BookPayload = {
  book: { title: 'Тестова книга', parts: [PART] },
  version: 'v1',
  done: ['aaaaaaaaaa01'],
};

const ENTRY: BookEntry = {
  id: '0',
  name: 'b1',
  title: 'Тестова книга',
  issues: 0,
  records: 2,
  done: 1,
  status: PartStatus.Draft,
  parts: [{
    id: 'births', title: 'Народження', status: PartStatus.Draft, records: 2, done: 1,
  }],
  error: false,
  repository: { address: 'https://repo.example.org', revision: 37 },
};

const DETAILS: BookDetails = {
  header: {
    place: 'Домоткань',
    archive: {
      name: 'ДАДнО', fonds: 'Р-6508', inventory: '14', file: '164',
    },
    title: 'Тестова книга',
    yearFrom: 1946,
    yearTo: 1946,
    language: ['uk'],
    authors: [{ name: 'Olena Example', email: 'olena@example.org' }],
    license: 'CC-BY-4.0',
  },
  parts: [{ id: 'births', title: 'Народження', fields: PART.fields }],
  readOnly: { spec: '1.0', id: 'b1' },
  version: 'v1',
  credited: [0],
  problems: [],
};

describe('BooksApi', () => {
  it('asks GET /api/books and gives the entries as the domain has them', async () => {
    const http = fakeHttp({ 'GET /api/books': ok([ENTRY]) });
    const answer = await new BooksApi(http).getAll();
    expect(http.calls[0]).toEqual({ method: 'GET', path: '/api/books', body: undefined });
    expect(answer.data).toEqual([ENTRY]);
  });

  it('a book that could not be opened is listed with what is known of why', async () => {
    const broken = {
      ...ENTRY, error: true, spec: '9.0', repository: null, parts: [],
    };

    const unusable = { ...broken, spec: undefined, unusable: 'ids' };
    const http = fakeHttp({ 'GET /api/books': ok([broken, unusable]) });
    const answer = await new BooksApi(http).getAll();
    expect(answer.data[0]?.spec).toBe('9.0');
    expect(answer.data[1]?.unusable).toBe('ids');
  });

  it('asks GET /api/books/<id> and gives the book with its version and done marks', async () => {
    const http = fakeHttp({ 'GET /api/books/0': ok(PAYLOAD) });
    const answer = await new BooksApi(http).getById('0');
    expect(http.calls[0]).toEqual({ method: 'GET', path: '/api/books/0', body: undefined });
    expect(answer.data).toEqual(PAYLOAD);
  });

  it('a book id is escaped in the path, so it names only that book', async () => {
    const http = fakeHttp({ 'GET /api/books/a%23b': ok(PAYLOAD) });
    await new BooksApi(http).getById('a#b');
    expect(http.calls[0]?.path).toBe('/api/books/a%23b');
  });

  it('asks PUT /api/books/<id> with the value change', async () => {
    const http = fakeHttp({ 'PUT /api/books/0': ok({ version: 'v2' }) });

    const change = {
      version: 'v1', record: 'r1', key: 'fields.child', value: 'Ivan',
    };

    const answer = await new BooksApi(http).updateValue('0', change);
    expect(http.calls[0]).toEqual({ method: 'PUT', path: '/api/books/0', body: change });
    expect(answer.data).toEqual({ version: 'v2' });
  });

  it('sends a value for a page that is going away without waiting for an answer', async () => {
    const http = fakeHttp({});

    const change = {
      version: 'v1', record: 'r1', key: 'no', value: '7',
    };

    new BooksApi(http).sendValue('0', change);
    await Promise.resolve();

    expect(http.calls[0]).toEqual({
      method: 'PUT', path: '/api/books/0', body: change, keepalive: true,
    });
  });

  it('asks PUT /api/books/<id>/status with the status change', async () => {
    const http = fakeHttp({ 'PUT /api/books/0/status': ok({ version: 'v3' }) });
    const change = { version: 'v2', part: 'births', status: PartStatus.Done };
    const answer = await new BooksApi(http).updateStatus('0', change);
    expect(http.calls[0]).toEqual({ method: 'PUT', path: '/api/books/0/status', body: change });
    expect(answer.data.version).toBe('v3');
  });

  it('asks PUT /api/books/<id>/done with the done change and gives the done marks', async () => {
    const http = fakeHttp({ 'PUT /api/books/0/done': ok({ done: ['r1'] }) });
    const answer = await new BooksApi(http).updateDone('0', { record: 'r1', done: true });

    expect(http.calls[0]).toEqual({
      method: 'PUT', path: '/api/books/0/done', body: { record: 'r1', done: true },
    });

    expect(answer.data).toEqual({ done: ['r1'] });
  });

  it('asks GET /api/books/<id>/details and gives the details as the domain has them', async () => {
    const http = fakeHttp({ 'GET /api/books/0/details': ok(DETAILS) });
    const answer = await new BooksApi(http).getDetails('0');
    expect(http.calls[0]).toEqual({ method: 'GET', path: '/api/books/0/details', body: undefined });
    expect(answer.data).toEqual(DETAILS);
  });

  it('details of a local book have no credited authors and may lack problems', async () => {
    const bare = { ...DETAILS, credited: [], problems: undefined };
    const http = fakeHttp({ 'GET /api/books/0/details': ok(bare) });
    const answer = await new BooksApi(http).getDetails('0');
    expect(answer.data.credited).toEqual([]);
    expect(answer.data.problems).toBeUndefined();
  });

  it('asks PUT /api/books/<id>/details with the details change', async () => {
    const http = fakeHttp({ 'PUT /api/books/0/details': ok({ version: 'v4' }) });

    const change: DetailsChange = {
      version: 'v3',
      header: { title: 'New', language: ['uk', 'en'] },
      parts: { births: { title: 'Births', yearFrom: 1900 } },
    };

    await new BooksApi(http).updateDetails('0', change);
    expect(http.calls[0]).toEqual({ method: 'PUT', path: '/api/books/0/details', body: change });
  });

  it('details the server refused come back as a refusal with its problems', async () => {
    const payload = { error: 'the details give the book a problem', problems: ['title: empty'] };
    const http = fakeHttp({ 'PUT /api/books/0/details': { status: 422, payload } });
    const change = { version: 'v', header: {}, parts: {} };
    const answer = await new BooksApi(http).updateDetails('0', change);
    expect(answer.ok).toBe(false);
    expect(answer.refusal?.problems).toEqual(['title: empty']);
  });

  it('a book removed from under the page is a conflict', async () => {
    const http = fakeHttp({ 'PUT /api/books/0': { status: 409, payload: { error: 'changed on disk' } } });

    const change = {
      version: 'v1', record: 'r1', key: 'no', value: '1',
    };

    const answer = await new BooksApi(http).updateValue('0', change);
    expect(answer.conflict).toBe(true);
  });

  it('builds the address of a scan with its name escaped', () => {
    expect(BooksApi.scanUrl('0', 'a b/1')).toBe('/scans/0/a%20b%2F1');
  });

  it('an answer with an unknown kind is accepted', async () => {
    const part = {
      ...PART, status: 'archived', novelty: 1, records: [{ ...PART.records[0], x: 1 }],
    };

    const payload = { ...PAYLOAD, book: { ...PAYLOAD.book, parts: [part], extra: true }, more: 1 };
    const http = fakeHttp({ 'GET /api/books/0': ok(payload) });
    const answer = await new BooksApi(http).getById('0');
    expect(answer.data.book.parts[0]?.status).toBe('archived');
    expect(answer.data.book.parts[0]?.records[0]).toEqual(PART.records[0]);
    expect(answer.data.book).not.toHaveProperty('extra');
  });

  it('a book entry with an unusable reason this version does not know is accepted', async () => {
    const entry = {
      ...ENTRY, error: true, unusable: 'brand_new', novelty: 1,
    };

    const http = fakeHttp({ 'GET /api/books': ok([entry]) });
    const answer = await new BooksApi(http).getAll();
    expect(answer.data[0]?.unusable).toBe('brand_new');
  });

  it('a book whose part has no title still opens', async () => {
    const { title, ...untitled } = PART;
    const http = fakeHttp({ 'GET /api/books/0': ok({ ...PAYLOAD, book: { parts: [untitled] } }) });
    const answer = await new BooksApi(http).getById('0');
    expect(title).toBeDefined();
    expect(answer.data.book.parts[0]?.title).toBeUndefined();
  });

  it('a part with no status is read as it came, without one written in', async () => {
    const { status, ...unmarked } = PART;
    const http = fakeHttp({ 'GET /api/books/0': ok({ ...PAYLOAD, book: { parts: [unmarked] } }) });
    const answer = await new BooksApi(http).getById('0');
    expect(status).toBe(PartStatus.Draft);
    expect(answer.data.book.parts[0]).not.toHaveProperty('status');
  });

  describe('a book read as the server checks it, no stricter', () => {
    const opened = async (record: object, part: object = {}, book: object = {}) => {
      const http = fakeHttp({
        'GET /api/books/0': ok({
          ...PAYLOAD,
          book: { title: 'Книга', ...book, parts: [{ ...PART, ...part, records: [{ id: 'r1', ...record }] }] },
        }),
      });

      const answer = await new BooksApi(http).getById('0');
      const [first] = answer.data.book.parts;

      return { book: answer.data.book, part: first, record: first?.records[0] };
    };

    it('a record value that is a number is shown as text', async () => {
      const { record } = await opened({ scans: [], fields: { child: 1946, flag: true } });
      expect(record?.fields).toEqual({ child: '1946', flag: 'true' });
    });

    it('a record value that is neither text nor a number is no value', async () => {
      const { record } = await opened({ scans: [], fields: { child: null, other: { a: 1 }, kept: 'Іван' } });
      expect(record?.fields).toEqual({ kept: 'Іван' });
    });

    it('a record without fields has no values', async () => {
      const { record } = await opened({ scans: [] });
      expect(record?.fields).toEqual({});
    });

    it('a record without scans, or with scans that are not names, has no scans', async () => {
      expect((await opened({ fields: {} })).record?.scans).toEqual([]);
      expect((await opened({ scans: 'a.jpg', fields: {} })).record?.scans).toEqual([]);
      expect((await opened({ scans: ['a.jpg', 3], fields: {} })).record?.scans).toEqual(['a.jpg']);
    });

    it('a record number or date written as a number is shown as text', async () => {
      const { record } = await opened({
        scans: [], fields: {}, no: 7, date: 1946,
      });

      expect(record?.no).toBe('7');
      expect(record?.date).toBe('1946');
    });

    it('a record type or year of an unreadable kind is left out', async () => {
      const { record } = await opened({
        scans: [], fields: {}, type: 5, year: '1946',
      });

      expect(record).not.toHaveProperty('type');
      expect(record).not.toHaveProperty('year');
    });

    it('a field without a label is named by its key', async () => {
      const { part } = await opened({ scans: [], fields: {} }, { fields: [{ key: 'child' }] });
      expect(part?.fields).toEqual([{ key: 'child', label: {} }]);
    });

    it('a field label written as plain text is its label in every language', async () => {
      const { part } = await opened({ scans: [], fields: {} }, { fields: [{ key: 'child', label: 'Дитина' }] });
      expect(part?.fields).toEqual([{ key: 'child', label: { en: 'Дитина' } }]);
    });

    it('a field label in a language that is not text is left out', async () => {
      const { part } = await opened({ scans: [], fields: {} }, { fields: [{ key: 'child', label: { uk: 'Дитина', en: null } }] });
      expect(part?.fields).toEqual([{ key: 'child', label: { uk: 'Дитина' } }]);
    });

    it('a part title, place or years of an unreadable kind are left out, a number title shown as text', async () => {
      const { part } = await opened({ scans: [], fields: {} }, {
        title: 1946, place: ['Lviv'], yearFrom: '1946', yearTo: null, status: 1,
      });

      expect(part?.title).toBe('1946');
      expect(part).not.toHaveProperty('place');
      expect(part).not.toHaveProperty('yearFrom');
      expect(part).not.toHaveProperty('yearTo');
      expect(part).not.toHaveProperty('status');
    });

    it('a book title that is not text is left out', async () => {
      const { book } = await opened({ scans: [], fields: {} }, {}, { title: { uk: 'Книга' } });
      expect(book).not.toHaveProperty('title');
    });
  });
});
