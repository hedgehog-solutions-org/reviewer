import { describe, expect, it } from 'vitest';
import type {
  BookCommit, CommitEntries, ItemHistory,
} from '@typings/history';
import { HistoryAction, HistoryItem } from '@domain/history';
import { RefusalCode } from '@domain/sync';
import HistoryApi from '@api/history';
import MalformedAnswer from '@api/malformed-answer';
import fakeHttp, { ok } from '../../support/fake-http';

const HISTORY: ItemHistory = {
  entries: [
    {
      at: '2026-11-27T12:00:00.000Z',
      by: 'Olena',
      email: 'o@example.org',
      action: HistoryAction.Created,
      version: 1,
    },
    {
      at: '2026-11-28T10:00:00.000Z',
      by: 'Maria',
      email: 'm@example.org',
      action: HistoryAction.Rejected,
      note: 'not legible',
      suggestion: 's1',
      selfApproved: false,
      diff: [
        { path: 'fields.child', before: 'Дунай', after: 'Дунай Володя' },
        { path: 'no', after: '1' },
      ],
    },
  ],
};

const COMMIT: BookCommit = {
  id: 'h4t8w2k9pd',
  at: '2026-11-28T12:00:00.000Z',
  by: 'Ivan',
  email: 'ivan@example.org',
  message: 'The January births,\nread again',
  entries: 4,
  counts: { record: { changed: 3, created: 1 } },
};

const COMMIT_ENTRIES: CommitEntries = {
  commit: COMMIT,
  entries: [{
    at: '2026-11-28T10:00:00.000Z',
    by: 'Maria',
    email: 'm@example.org',
    action: HistoryAction.Accepted,
    item: HistoryItem.Record,
    record: 'r1',
    part: 'births',
    title: 'Дунай',
  }],
  next: 'cursor2',
};

describe('HistoryApi', () => {
  it('asks GET the record history with the record escaped and gives the entries', async () => {
    const path = '/api/books/b%201/records/r%2F1/history';
    const http = fakeHttp({ [`GET ${path}`]: ok(HISTORY) });
    const answer = await new HistoryApi(http).getRecord('b 1', 'r/1');
    expect(http.calls[0]).toEqual({ method: 'GET', path, body: undefined });
    expect(answer.data).toEqual(HISTORY);
  });

  it('asks GET the part history with the part escaped', async () => {
    const path = '/api/books/b1/parts/p%2F1/history';
    const http = fakeHttp({ [`GET ${path}`]: ok(HISTORY) });
    const answer = await new HistoryApi(http).getPart('b1', 'p/1');
    expect(http.calls[0]?.path).toBe(path);
    expect(answer.data.entries).toHaveLength(2);
  });

  it('asks GET the description history', async () => {
    const http = fakeHttp({ 'GET /api/books/b1/description/history': ok(HISTORY) });
    await new HistoryApi(http).getDescription('b1');
    expect(http.calls[0]?.path).toBe('/api/books/b1/description/history');
  });

  it('a book with no repository history is a refusal', async () => {
    const path = '/api/books/b1/records/r1/history';
    const http = fakeHttp({ [`GET ${path}`]: { status: 404, payload: { error: 'no such book' } } });
    const answer = await new HistoryApi(http).getRecord('b1', 'r1');
    expect(answer.ok).toBe(false);
    expect(answer.refusal?.error).toBe('no such book');
  });

  it.each([undefined, 7])('an item history entry with e-mail %s is malformed', async (email) => {
    const entry = { ...HISTORY.entries[0], email };
    const http = fakeHttp({ 'GET /api/books/b1/records/r1/history': ok({ entries: [entry] }) });
    await expect(new HistoryApi(http).getRecord('b1', 'r1')).rejects.toBeInstanceOf(MalformedAnswer);
  });

  it.each([undefined, 7])('a commit entry with item %s is malformed', async (item) => {
    const entry = { ...COMMIT_ENTRIES.entries[0], item };
    const http = fakeHttp({ 'GET /api/books/b1/commits/c1': ok({ ...COMMIT_ENTRIES, entries: [entry] }) });
    await expect(new HistoryApi(http).getCommit('b1', 'c1')).rejects.toBeInstanceOf(MalformedAnswer);
  });

  it.each([undefined, 7])('a commit entry with e-mail %s is malformed', async (email) => {
    const entry = { ...COMMIT_ENTRIES.entries[0], email };
    const http = fakeHttp({ 'GET /api/books/b1/commits/c1': ok({ ...COMMIT_ENTRIES, entries: [entry] }) });
    await expect(new HistoryApi(http).getCommit('b1', 'c1')).rejects.toBeInstanceOf(MalformedAnswer);
  });

  it('a commit entry with an unknown kind is accepted', async () => {
    const entry = {
      at: 'a',
      by: 'b',
      email: 'b@example.org',
      action: 'teleported',
      item: 'portal',
      extra: 1,
      diff: [{ path: 'p', x: 1 }],
    };

    const page = {
      commit: COMMIT, entries: [entry], next: null, more: 1,
    };

    const http = fakeHttp({ 'GET /api/books/b1/commits/c1': ok(page) });
    const answer = await new HistoryApi(http).getCommit('b1', 'c1');
    expect(answer.data.entries[0]?.action).toBe('teleported');
    expect(answer.data.entries[0]?.item).toBe('portal');
    expect(answer.data.entries[0]?.diff).toEqual([{ path: 'p' }]);
    expect(answer.data.entries[0]).not.toHaveProperty('extra');
  });

  it('asks GET the first page of the commits with no query', async () => {
    const page = { commits: [COMMIT], next: 'cursor2' };
    const http = fakeHttp({ 'GET /api/books/b1/commits': ok(page) });
    const answer = await new HistoryApi(http).getCommits('b1');
    expect(http.calls[0]).toEqual({ method: 'GET', path: '/api/books/b1/commits', body: undefined });
    expect(answer.data).toEqual(page);
  });

  it('asks GET the next page of the commits with the cursor escaped in before', async () => {
    const path = '/api/books/b1/commits?before=a%2Fb%3D';
    const http = fakeHttp({ [`GET ${path}`]: ok({ commits: [] }) });
    const answer = await new HistoryApi(http).getCommits('b1', 'a/b=');
    expect(http.calls[0]?.path).toBe(path);
    expect(answer.data).toEqual({ commits: [], next: null });
  });

  it('a commit with no message or counts to speak of is read as it came', async () => {
    const bare = {
      id: 'c', at: 'a', by: 'b', email: 'b@example.org', entries: 1, counts: {},
    };

    const page = ok({ commits: [bare], next: null });
    const http = fakeHttp({ 'GET /api/books/b1/commits': page });
    const answer = await new HistoryApi(http).getCommits('b1');
    expect(answer.data.commits[0]).toEqual(bare);
    expect(answer.data.commits[0]).not.toHaveProperty('message');
  });

  it.each([undefined, 7])('a commit summary with e-mail %s is malformed in the list and detail', async (email) => {
    const commit = { ...COMMIT, email };

    const api = new HistoryApi(fakeHttp({
      'GET /api/books/b1/commits': ok({ commits: [commit] }),
      'GET /api/books/b1/commits/c1': ok({ ...COMMIT_ENTRIES, commit }),
    }));

    await expect(api.getCommits('b1')).rejects.toBeInstanceOf(MalformedAnswer);
    await expect(api.getCommit('b1', 'c1')).rejects.toBeInstanceOf(MalformedAnswer);
  });

  it('a commit with a key it does not know is accepted without it', async () => {
    const more = { ...COMMIT, extra: 1 };
    const http = fakeHttp({ 'GET /api/books/b1/commits': ok({ commits: [more], next: null }) });
    const answer = await new HistoryApi(http).getCommits('b1');
    expect(answer.data.commits[0]).toEqual(COMMIT);
  });

  it('a not_found response from the commits request stays a refusal', async () => {
    const refusal = { error: 'There is nothing here.', code: 'not_found' };
    const http = fakeHttp({ 'GET /api/books/b1/commits': { status: 404, payload: refusal } });
    const answer = await new HistoryApi(http).getCommits('b1');
    expect(answer.ok).toBe(false);
    expect(answer.code).toBe(RefusalCode.NotFound);
  });

  it('asks GET one commit with its id escaped, and gives it with its entries', async () => {
    const path = '/api/books/b%201/commits/c%2F1';
    const http = fakeHttp({ [`GET ${path}`]: ok(COMMIT_ENTRIES) });
    const answer = await new HistoryApi(http).getCommit('b 1', 'c/1');
    expect(http.calls[0]).toEqual({ method: 'GET', path, body: undefined });
    expect(answer.data).toEqual(COMMIT_ENTRIES);
  });

  it('a commit record entry with its title redacted keeps it absent', async () => {
    const entry = { ...COMMIT_ENTRIES.entries[0], title: undefined };
    const http = fakeHttp({ 'GET /api/books/b1/commits/c1': ok({ ...COMMIT_ENTRIES, entries: [entry] }) });
    const answer = await new HistoryApi(http).getCommit('b1', 'c1');
    expect(answer.data.entries[0]?.item).toBe(HistoryItem.Record);
    expect(answer.data.entries[0]).not.toHaveProperty('title');
  });

  it('asks GET the next page of a commit with the cursor escaped in cursor', async () => {
    const path = '/api/books/b1/commits/c1?cursor=a%2Fb%3D';
    const http = fakeHttp({ [`GET ${path}`]: ok({ ...COMMIT_ENTRIES, next: null }) });
    const answer = await new HistoryApi(http).getCommit('b1', 'c1', 'a/b=');
    expect(http.calls[0]?.path).toBe(path);
    expect(answer.data.next).toBeNull();
  });
});
