import { describe, expect, it } from 'vitest';
import type { BookLog, ItemHistory } from '@typings/history';
import { HistoryAction, HistoryItem } from '@domain/history';
import HistoryApi from '@api/history';
import fakeHttp, { ok } from '../../support/fake-http';

const HISTORY: ItemHistory = {
  entries: [
    {
      at: '2026-11-27T12:00:00.000Z', by: 'Olena', action: HistoryAction.Created, version: 1,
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

const LOG: BookLog = {
  entries: [{
    at: '2026-11-28T10:00:00.000Z',
    by: 'Maria',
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

  it('asks GET the first page of the log with no query', async () => {
    const http = fakeHttp({ 'GET /api/books/b1/log': ok(LOG) });
    const answer = await new HistoryApi(http).getLog('b1');
    expect(http.calls[0]?.path).toBe('/api/books/b1/log');
    expect(answer.data).toEqual(LOG);
  });

  it('asks GET the next page of the log with the cursor escaped in before', async () => {
    const path = '/api/books/b1/log?before=a%2Fb%3D';
    const http = fakeHttp({ [`GET ${path}`]: ok({ entries: [], next: null }) });
    const answer = await new HistoryApi(http).getLog('b1', 'a/b=');
    expect(http.calls[0]?.path).toBe(path);
    expect(answer.data.next).toBeNull();
  });

  it('a log entry a repository gave no item for is read with an empty item', async () => {
    const entry = { at: 'a', by: 'b', action: 'created' };
    const http = fakeHttp({ 'GET /api/books/b1/log': ok({ entries: [entry], next: null }) });
    const answer = await new HistoryApi(http).getLog('b1');
    expect(answer.data.entries[0]?.item).toBe('');
  });

  it('a log with no next is the last page', async () => {
    const http = fakeHttp({ 'GET /api/books/b1/log': ok({ entries: [] }) });
    const answer = await new HistoryApi(http).getLog('b1');
    expect(answer.data.next).toBeNull();
  });

  it('a book with no repository history is a refusal', async () => {
    const path = '/api/books/b1/records/r1/history';
    const http = fakeHttp({ [`GET ${path}`]: { status: 404, payload: { error: 'no such book' } } });
    const answer = await new HistoryApi(http).getRecord('b1', 'r1');
    expect(answer.ok).toBe(false);
    expect(answer.refusal?.error).toBe('no such book');
  });

  it('an answer with an unknown kind is accepted', async () => {
    const entry = {
      at: 'a', by: 'b', action: 'teleported', item: 'portal', extra: 1, diff: [{ path: 'p', x: 1 }],
    };

    const page = { entries: [entry], next: null, more: 1 };
    const http = fakeHttp({ 'GET /api/books/b1/log': ok(page) });
    const answer = await new HistoryApi(http).getLog('b1');
    expect(answer.data.entries[0]?.action).toBe('teleported');
    expect(answer.data.entries[0]?.item).toBe('portal');
    expect(answer.data.entries[0]?.diff).toEqual([{ path: 'p' }]);
    expect(answer.data.entries[0]).not.toHaveProperty('extra');
  });
});
