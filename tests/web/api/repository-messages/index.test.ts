import { describe, expect, it } from 'vitest';
import RepositoryMessagesApi from '@api/repository-messages';
import type { RepositoryMessageList } from '@typings/repository-messages';
import fakeHttp, { ok } from '../../support/fake-http';

const LIST: RepositoryMessageList = {
  messages: [{
    repository: { address: 'https://ged.example.org', name: 'Example Repository' },
    id: 'm1',
    at: '2026-12-10T09:00:00.000Z',
    by: 'Admin',
    title: 'Maintenance',
    text: 'On Saturday.\nReading works.',
    important: true,
    seen: false,
  }],
};

describe('RepositoryMessagesApi', () => {
  it('asks GET /api/messages and gives the messages as the page has them', async () => {
    const http = fakeHttp({ 'GET /api/messages': ok(LIST) });
    const answer = await new RepositoryMessagesApi(http).getAll();

    expect(http.calls[0]).toEqual({ method: 'GET', path: '/api/messages', body: undefined });
    expect(answer.data).toEqual(LIST);
  });

  it('asks POST /api/messages/seen with the ids by repository address', async () => {
    const http = fakeHttp({ 'POST /api/messages/seen': ok({}) });
    const seen = { 'https://ged.example.org': ['m1', 'm2'] };
    const answer = await new RepositoryMessagesApi(http).markSeen(seen);

    expect(http.calls[0]).toEqual({ method: 'POST', path: '/api/messages/seen', body: { seen } });
    expect(answer.ok).toBe(true);
  });

  it('refuses an answer whose message lacks its text', async () => {
    const lacking = { messages: [{ ...LIST.messages[0], text: undefined }] };
    const http = fakeHttp({ 'GET /api/messages': ok(lacking) });

    await expect(new RepositoryMessagesApi(http).getAll()).rejects.toThrow();
  });
});
