import { describe, expect, it } from 'vitest';
import type { BookSummary } from '@typings/repository';
import {
  ChangeKind, ChangeState, Goes, HeldCode, KeptSide, RefusalCode, Review,
} from '@domain/sync';
import type { Change, Conflict, SyncView } from '@typings/sync';
import SyncApi from '@api/sync';
import { linked, LOCAL } from '../../support/sync-views';
import fakeHttp, { type Route, ok } from '../../support/fake-http';

const SUMMARY: BookSummary = {
  id: 'b9',
  title: 'Same archive file',
  yearFrom: 1946,
  yearTo: 1946,
  revision: 3,
  records: 5,
  accepted: 5,
  descriptionReview: 'accepted',
  uploader: 'Olena',
  updatedAt: '2026-11-21',
};

const EDIT: Change = {
  kind: ChangeKind.Edit,
  record: 'r1',
  part: 'births',
  title: 'Дунай',
  before: { id: 'r1', scans: [], fields: { child: 'Дунай' } },
  after: { id: 'r1', scans: [], fields: { child: 'Дунай Володя' } },
  state: ChangeState.Local,
  goes: Goes.Suggestion,
  key: 'record:r1',
  replacesElsewhere: false,
};

const HELD: Change = {
  kind: ChangeKind.Status,
  part: 'births',
  title: 'Народження',
  before: 'draft',
  after: 'done',
  state: ChangeState.Rejected,
  note: 'check the scans',
  goes: Goes.Direct,
  heldCode: HeldCode.RejectedSuggestion,
  held: 'this suggestion was rejected: change it, or send it again',
  key: 'part:births',
  refusal: { code: 'too_big', message: 'too big', problems: ['a'] },
  replacesElsewhere: true,
};

const CONFLICT: Conflict = {
  record: 'r2',
  part: 'births',
  title: 'Стадник',
  mine: null,
  theirs: { id: 'r2', fields: { child: 'Стадник Виктор' } },
  rejectedAuthor: 'Maria',
};

const FULL: SyncView = linked({
  incoming: 2,
  changes: [EDIT, HELD, {
    kind: ChangeKind.Description,
    title: 'Тестова книга',
    before: { title: 'Old' },
    after: { title: 'New' },
    state: ChangeState.Local,
    goes: Goes.Direct,
    key: 'description',
    refusal: null,
  }, {
    kind: ChangeKind.Moved,
    record: 'r3',
    part: 'deaths',
    title: 'r3',
    state: ChangeState.Waiting,
    key: 'record:r3',
    from: { part: 'births', after: null },
    textUnknown: true,
  }],
  conflicts: [CONFLICT],
  canPush: true,
  problems: ['title: empty'],
  throttled: { minutes: 5 },
  shadowed: 'b1',
  needsPull: true,
  pullCutShort: true,
  unreadableLink: false,
  review: {
    records: {
      r1: { state: Review.Waiting, author: 'Olena', own: true },
      r2: null,
      r3: {
        state: Review.Rejected, author: null, own: false, note: 'blurred',
      },
    },
    parts: { births: { state: Review.Waiting, author: 'Olena', own: true } },
    description: { state: Review.Waiting, author: null, own: false },
  },
  last: {
    records: { r1: { at: '2026-11-28T10:00:00.000Z', by: 'Maria', action: 'accepted' } },
    parts: {},
    description: {
      at: '2026-11-28T10:00:00.000Z', by: 'Maria', action: 'accepted', email: 'm@e.org',
    },
  },
  changedHere: { records: ['r1'], parts: [], description: true },
  rejected: [{ record: 'r3', title: 'r3', note: null }],
  bookRemoved: { note: null },
  rebasing: true,
  rebaseNeedsSignIn: true,
  elsewhere: 1,
  withdrawals: 2,
  publishing: true,
  unreachable: false,
  pulled: {
    updated: 3,
    conflicts: 1,
    statusReset: ['Народження'],
    kept: { header: ['title'], parts: [] },
    superseded: 0,
    accepted: 1,
    rejected: ['r3'],
    restored: [],
  },
  pushed: {
    sent: 2,
    applied: 1,
    refused: [{ record: 'r1', code: 'bad', message: 'bad' }],
    withdrawn: 0,
    needsPull: false,
    unknown: 0,
    reread: true,
  },
  published: { id: 'b1', finished: false },
});

const api = (routes: Record<string, Route>) => {
  const http = fakeHttp(routes);

  return { calls: http.calls, sync: new SyncApi(http) };
};

describe('SyncApi', () => {
  it('asks GET /api/books/<id>/sync and gives the view as the domain has it', async () => {
    const { sync, calls } = api({ 'GET /api/books/b1/sync': ok(FULL) });
    const answer = await sync.get('b1');
    expect(calls[0]).toEqual({ method: 'GET', path: '/api/books/b1/sync', body: undefined });
    expect(answer.data).toEqual(FULL);
  });

  it('the view of a local book has no repository, no revision and no account', async () => {
    const { sync } = api({ 'GET /api/books/b1/sync': ok(LOCAL) });
    expect((await sync.get('b1')).data).toEqual(LOCAL);
  });

  it('a view of an older shape without the later flags reads them as not set', async () => {
    const later = ['pullCutShort', 'unreadableLink', 'rebasing', 'rebaseNeedsSignIn', 'throttled'];
    const later2 = ['shadowed', 'bookRemoved', 'written'];

    const old = Object.fromEntries(
      Object.entries(LOCAL).filter(([key]) => !later.concat(later2).includes(key)),
    );

    const { sync } = api({ 'GET /api/books/b1/sync': ok(old) });
    expect((await sync.get('b1')).data).toEqual(LOCAL);
  });

  it('asks POST /api/books/<id>/sync/check with no body', async () => {
    const { sync, calls } = api({ 'POST /api/books/b1/sync/check': ok(linked({ unreachable: true })) });
    const answer = await sync.check('b1');
    expect(calls[0]).toEqual({ method: 'POST', path: '/api/books/b1/sync/check', body: undefined });
    expect(answer.data.unreachable).toBe(true);
  });

  it('asks POST /api/books/<id>/pull with no body', async () => {
    const { sync, calls } = api({ 'POST /api/books/b1/pull': ok(FULL) });
    await sync.pull('b1');
    expect(calls[0]).toEqual({ method: 'POST', path: '/api/books/b1/pull', body: undefined });
  });

  it('asks POST /api/books/<id>/push with no body to send everything', async () => {
    const { sync, calls } = api({ 'POST /api/books/b1/push': ok(FULL) });
    await sync.push('b1');
    expect(calls[0]).toEqual({ method: 'POST', path: '/api/books/b1/push', body: undefined });
  });

  it('asks POST /api/books/<id>/push with only the keys chosen', async () => {
    const { sync, calls } = api({ 'POST /api/books/b1/push': ok(FULL) });
    await sync.push('b1', ['record:r1', 'description']);
    expect(calls[0]?.body).toEqual({ only: ['record:r1', 'description'] });
  });

  it('asks POST /api/books/<id>/push with the message of the push alone', async () => {
    const { sync, calls } = api({ 'POST /api/books/b1/push': ok(FULL) });
    await sync.push('b1', undefined, 'Read again');
    expect(calls[0]?.body).toEqual({ message: 'Read again' });
  });

  it('asks POST /api/books/<id>/push with the keys chosen and the message', async () => {
    const { sync, calls } = api({ 'POST /api/books/b1/push': ok(FULL) });
    await sync.push('b1', ['record:r1'], 'Read again');
    expect(calls[0]?.body).toEqual({ only: ['record:r1'], message: 'Read again' });
  });

  it('asks POST /api/books/<id>/sync/undo with the target', async () => {
    const { sync, calls } = api({ 'POST /api/books/b1/sync/undo': ok(FULL) });
    await sync.undo('b1', { part: 'births' });

    expect(calls[0]).toEqual({
      method: 'POST', path: '/api/books/b1/sync/undo', body: { part: 'births' },
    });
  });

  it('asks POST /api/books/<id>/sync/send-again with the target', async () => {
    const { sync, calls } = api({ 'POST /api/books/b1/sync/send-again': ok(FULL) });
    await sync.sendAgain('b1', { description: true });

    expect(calls[0]).toEqual({
      method: 'POST', path: '/api/books/b1/sync/send-again', body: { description: true },
    });
  });

  it('asks POST /api/books/<id>/sync/remove with the record', async () => {
    const { sync, calls } = api({ 'POST /api/books/b1/sync/remove': ok(FULL) });
    await sync.remove('b1', 'r3');

    expect(calls[0]).toEqual({
      method: 'POST', path: '/api/books/b1/sync/remove', body: { record: 'r3' },
    });
  });

  it('asks POST /api/books/<id>/sync/resolve with the record and the side kept', async () => {
    const { sync, calls } = api({ 'POST /api/books/b1/sync/resolve': ok(FULL) });
    await sync.resolve('b1', 'r2', KeptSide.Theirs);

    expect(calls[0]).toEqual({
      method: 'POST',
      path: '/api/books/b1/sync/resolve',
      body: { record: 'r2', keep: 'theirs' },
    });
  });

  it('asks POST /api/books/<id>/sync/unlink with no body', async () => {
    const { sync, calls } = api({ 'POST /api/books/b1/sync/unlink': ok(LOCAL) });
    await sync.unlink('b1');
    const expected = { method: 'POST', path: '/api/books/b1/sync/unlink', body: undefined };
    expect(calls[0]).toEqual(expected);
  });

  it('asks GET /api/books/<id>/duplicates with the repository and gives the books', async () => {
    const path = '/api/books/b1/duplicates?repository=https%3A%2F%2Fr.example.org';
    const { sync, calls } = api({ [`GET ${path}`]: ok({ books: [SUMMARY] }) });
    const answer = await sync.getDuplicates('b1', 'https://r.example.org');
    expect(calls[0]?.path).toBe(path);
    expect(answer.data).toEqual({ books: [SUMMARY] });
  });

  it('the duplicates keep only the entries that are objects with a text id', async () => {
    const path = '/api/books/b1/duplicates?repository=r';
    const books = [SUMMARY, 3, null, { id: 7 }, { id: 'b8' }];
    const { sync } = api({ [`GET ${path}`]: ok({ books }) });
    const answer = await sync.getDuplicates('b1', 'r');
    expect(answer.data.books.map((book) => book.id)).toEqual(['b9', 'b8']);
  });

  it('asks POST /api/books/<id>/publish with the repository and no force by default', async () => {
    const { sync, calls } = api({ 'POST /api/books/b1/publish': ok(FULL) });
    await sync.publish('b1', 'r');

    expect(calls[0]).toEqual({
      method: 'POST', path: '/api/books/b1/publish', body: { repository: 'r', force: false },
    });
  });

  it('asks POST /api/books/<id>/publish with force despite an unknown outcome', async () => {
    const { sync, calls } = api({ 'POST /api/books/b1/publish': ok(FULL) });
    await sync.publish('b1', 'r', true);
    expect(calls[0]?.body).toEqual({ repository: 'r', force: true });
  });

  it('asks POST /api/books/<id>/publish/adopt with the repository and the book', async () => {
    const { sync, calls } = api({ 'POST /api/books/b1/publish/adopt': ok(FULL) });
    await sync.link('b1', 'r', 'b9');

    expect(calls[0]).toEqual({
      method: 'POST',
      path: '/api/books/b1/publish/adopt',
      body: { repository: 'r', book: 'b9' },
    });
  });

  it('the id of a book is escaped in the path', async () => {
    const { sync, calls } = api({ 'POST /api/books/b%2F1/pull': ok(FULL) });
    await sync.pull('b/1');
    expect(calls[0]?.path).toBe('/api/books/b%2F1/pull');
  });

  it('a conflict side that is null means the record was removed there', async () => {
    const { sync } = api({ 'GET /api/books/b1/sync': ok(linked({ conflicts: [CONFLICT] })) });
    const [conflict] = (await sync.get('b1')).data.conflicts;
    expect(conflict?.mine).toBeNull();
    expect(conflict?.theirs).toEqual(CONFLICT.theirs);
  });

  it('a part that the change names as null is read as not named', async () => {
    const change = {
      ...EDIT, part: null, before: null, after: null,
    };

    const { sync } = api({ 'GET /api/books/b1/sync': ok(linked({ changes: [change as never] })) });
    const [read] = (await sync.get('b1')).data.changes;
    expect(read?.part).toBeUndefined();
    expect(read?.before).toBeUndefined();
    expect(read?.after).toBeUndefined();
  });

  it('a refusal says the pull that came first when a push pulled before sending', async () => {
    const payload = { error: 'x', code: 'behind', pulledFirst: FULL.pulled };
    const { sync } = api({ 'POST /api/books/b1/push': { status: 409, payload } });
    const answer = await sync.push('b1');
    expect(answer.code).toBe(RefusalCode.Behind);
    expect(answer.refusal?.pulledFirst).toEqual(FULL.pulled);
  });

  it('a refusal lists the books that may be the same one, without what is no book', async () => {
    const payload = { error: 'x', code: 'publication_unknown', books: [SUMMARY, 'x', { id: 4 }] };
    const { sync } = api({ 'POST /api/books/b1/publish': { status: 409, payload } });
    const answer = await sync.publish('b1', 'r');
    expect(answer.refusal?.books).toEqual([SUMMARY]);
  });

  it('a refusal carries its optional parts when it has them', async () => {
    const payload = {
      error: 'x',
      file: 'b.json',
      address: 'https://r.example.org',
      name: null,
      listed: false,
      repository: 'https://r.example.org',
      problems: ['p'],
      reread: true,
    };

    const { sync } = api({ 'POST /api/books/b1/publish': { status: 409, payload } });
    const answer = await sync.publish('b1', 'r');
    expect(answer.refusal).toEqual(payload);
  });

  it('a refusal that is only an error has none of the optional parts', async () => {
    const { sync } = api({ 'POST /api/books/b1/pull': { status: 409, payload: { error: 'x' } } });
    const answer = await sync.pull('b1');
    expect(answer.refusal).toEqual({ error: 'x' });
  });

  it('a pushed answer that lacks the later counts is read as it came', async () => {
    const pushed = {
      sent: 1, refused: [], withdrawn: 0, needsPull: false,
    };

    const { sync } = api({ 'POST /api/books/b1/push': ok(linked({ pushed })) });
    const answer = await sync.push('b1');
    expect(answer.data.pushed).toEqual(pushed);
  });

  it('an answer with an unknown kind is accepted', async () => {
    const odd = {
      ...EDIT,
      kind: 'teleport',
      state: 'future',
      heldCode: 'newCode',
      goes: 'elsewhere',
      novelty: 1,
    };

    const view = { ...FULL, changes: [odd], tomorrow: true };
    const { sync } = api({ 'GET /api/books/b1/sync': ok(view) });
    const answer = await sync.get('b1');
    const [change] = answer.data.changes;

    expect([change?.kind, change?.state, change?.heldCode, change?.goes])
      .toEqual(['teleport', 'future', 'newCode', 'elsewhere']);

    expect(change).not.toHaveProperty('novelty');
    expect(answer.data).not.toHaveProperty('tomorrow');
  });

  it('a review in a state this version does not know is kept as it came', async () => {
    const review = { ...FULL.review, description: { state: 'on_hold', author: null, own: false } };
    const { sync } = api({ 'GET /api/books/b1/sync': ok({ ...FULL, review }) });
    expect((await sync.get('b1')).data.review.description?.state).toBe('on_hold');
  });
});
