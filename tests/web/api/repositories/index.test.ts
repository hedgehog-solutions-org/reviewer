import { describe, expect, it } from 'vitest';
import type { RepositoryList } from '@typings/repository';
import AccountRole from '@domain/repository';
import RepositoriesApi from '@api/repositories';
import fakeHttp, { ok } from '../../support/fake-http';

const LIST: RepositoryList = {
  repositories: [
    {
      address: 'https://ged.example.org',
      name: 'Example Repository',
      builtIn: true,
      account: { id: 'a1', name: 'Olena', role: AccountRole.Moderator },
    },
    {
      address: 'https://other.example.org',
      name: 'Other',
      builtIn: false,
      account: null,
    },
  ],
};

describe('RepositoriesApi', () => {
  it('asks GET /api/repositories and gives the list as the domain has it', async () => {
    const http = fakeHttp({ 'GET /api/repositories': ok(LIST) });
    const answer = await new RepositoriesApi(http).getAll();
    expect(http.calls[0]).toEqual({ method: 'GET', path: '/api/repositories', body: undefined });
    expect(answer.data).toEqual(LIST);
  });

  it('asks POST /api/repositories/refresh and gives the list with the names of now', async () => {
    const http = fakeHttp({ 'POST /api/repositories/refresh': ok(LIST) });
    const answer = await new RepositoriesApi(http).refresh();

    expect(http.calls[0]).toEqual({
      method: 'POST', path: '/api/repositories/refresh', body: undefined,
    });

    expect(answer.data).toEqual(LIST);
  });

  it('asks POST /api/repositories with the address', async () => {
    const http = fakeHttp({ 'POST /api/repositories': ok(LIST) });
    const answer = await new RepositoriesApi(http).create('https://other.example.org');

    expect(http.calls[0]).toEqual({
      method: 'POST', path: '/api/repositories', body: { address: 'https://other.example.org' },
    });

    expect(answer.data).toEqual(LIST);
  });

  it('asks DELETE /api/repositories with the address', async () => {
    const http = fakeHttp({ 'DELETE /api/repositories': ok(LIST) });
    await new RepositoriesApi(http).delete('https://other.example.org');

    expect(http.calls[0]).toEqual({
      method: 'DELETE', path: '/api/repositories', body: { address: 'https://other.example.org' },
    });
  });

  it('a repository that is refused as not a repository is an answer with its error', async () => {
    const http = fakeHttp({ 'POST /api/repositories': { status: 502, payload: { error: 'no' } } });
    const answer = await new RepositoriesApi(http).create('https://x.example.org');
    expect(answer.ok).toBe(false);
    expect(answer.refusal?.error).toBe('no');
  });

  it('an answer with an unknown kind is accepted', async () => {
    const [first, second] = LIST.repositories;
    const account = { ...first?.account, role: 'curator', badge: 'gold' };

    const payload = {
      repositories: [{ ...first, account, extra: 1 }, second], news: true,
    };

    const http = fakeHttp({ 'GET /api/repositories': ok(payload) });
    const answer = await new RepositoriesApi(http).getAll();
    expect(answer.data.repositories[0]?.account?.role).toBe('curator');
    expect(answer.data.repositories[0]?.account).not.toHaveProperty('badge');
    expect(answer.data.repositories[0]).not.toHaveProperty('extra');
    expect(answer.data).not.toHaveProperty('news');
  });
});
