import { describe, expect, it } from 'vitest';
import { RefusalCode, SignInNeed } from '@domain/sync';
import AccountApi from '@api/account';
import fakeHttp, { ok } from '../../support/fake-http';

describe('AccountApi', () => {
  it('asks POST /api/repositories/code with the e-mail in the body only', async () => {
    const http = fakeHttp({ 'POST /api/repositories/code': ok({}) });
    const answer = await new AccountApi(http).requestCode('https://r.example.org', 'o@example.org');

    expect(http.calls[0]).toEqual({
      method: 'POST',
      path: '/api/repositories/code',
      body: { repository: 'https://r.example.org', email: 'o@example.org' },
    });

    expect(answer.ok).toBe(true);
  });

  it('asks POST /api/repositories/session with the request and gives the account', async () => {
    const account = { id: 'a1', name: 'Olena', role: 'contributor' };
    const http = fakeHttp({ 'POST /api/repositories/session': ok({ account }) });

    const request = {
      repository: 'https://r.example.org', email: 'o@example.org', code: '123456', rules: true,
    } as const;

    const answer = await new AccountApi(http).signIn(request);

    expect(http.calls[0]).toEqual({
      method: 'POST', path: '/api/repositories/session', body: request,
    });

    expect(answer.data).toEqual({ account });
  });

  it('a first sign-in sends the name and the consent along', async () => {
    const account = { id: 'a1', name: 'Olena', role: 'contributor' };
    const http = fakeHttp({ 'POST /api/repositories/session': ok({ account }) });

    const request = {
      repository: 'r', email: 'e', code: 'c', name: 'Olena', consent: true, rules: true,
    } as const;

    await new AccountApi(http).signIn(request);
    expect(http.calls[0]?.body).toEqual(request);
  });

  it('a first sign-in that needs a name is a refusal that says so', async () => {
    const payload = { error: 'a name is needed', code: 'name_required', need: 'name' };
    const http = fakeHttp({ 'POST /api/repositories/session': { status: 422, payload } });

    const request = {
      repository: 'r', email: 'e', code: 'c', rules: true,
    } as const;

    const answer = await new AccountApi(http).signIn(request);
    expect(answer.code).toBe(RefusalCode.NameRequired);
    expect(answer.need).toBe(SignInNeed.Name);
  });

  it('asks DELETE /api/repositories/session with the repository', async () => {
    const answers = { 'DELETE /api/repositories/session': ok({ sessionEnded: false }) };
    const http = fakeHttp(answers);
    const answer = await new AccountApi(http).signOut('https://r.example.org');

    expect(http.calls[0]).toEqual({
      method: 'DELETE',
      path: '/api/repositories/session',
      body: { repository: 'https://r.example.org' },
    });

    expect(answer.data.sessionEnded).toBe(false);
  });

  it('an answer with an unknown kind is accepted', async () => {
    const account = {
      id: 'a1', name: 'Olena', role: 'archivist', extra: 1,
    };

    const http = fakeHttp({ 'POST /api/repositories/session': ok({ account, news: 1 }) });

    const request = {
      repository: 'r', email: 'e', code: 'c', rules: true,
    } as const;

    const answer = await new AccountApi(http).signIn(request);
    expect(answer.data.account.role).toBe('archivist');
    expect(answer.data.account).not.toHaveProperty('extra');
  });
});
