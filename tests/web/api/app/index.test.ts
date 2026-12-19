import { describe, expect, it } from 'vitest';
import type { AppState } from '@typings/app';
import Theme from '@domain/app';
import AppApi from '@api/app';
import fakeHttp, { ok } from '../../support/fake-http';

const STATE: AppState = {
  folder: '/books',
  name: 'books',
  position: { book: '0', record: 'aaaaaaaaaa01' },
  theme: Theme.Dark,
  language: 'uk',
  split: 50,
  identity: { name: 'Olena', email: 'olena@example.org' },
  version: '1.2.3',
  spec: '1.0',
  desktop: true,
  updates: false,
  recent: [{ path: '/books', name: 'books', exists: true }],
};

const CLOSED: AppState = {
  ...STATE, folder: null, name: null, position: null, recent: [],
};

describe('AppApi', () => {
  it('asks GET /api/state and gives the state as the domain has it', async () => {
    const http = fakeHttp({ 'GET /api/state': ok(STATE) });
    const answer = await new AppApi(http).get();
    expect(http.calls).toEqual([{ method: 'GET', path: '/api/state', body: undefined }]);
    expect(answer.data).toEqual(STATE);
  });

  it('asks POST /api/open with the path', async () => {
    const http = fakeHttp({ 'POST /api/open': ok(STATE) });
    const answer = await new AppApi(http).openFolder('/books');
    expect(http.calls[0]).toEqual({ method: 'POST', path: '/api/open', body: { path: '/books' } });
    expect(answer.data.folder).toBe('/books');
  });

  it('asks POST /api/close with no body and gives a state with no folder', async () => {
    const http = fakeHttp({ 'POST /api/close': ok(CLOSED) });
    const answer = await new AppApi(http).closeFolder();
    expect(http.calls[0]).toEqual({ method: 'POST', path: '/api/close', body: undefined });
    expect(answer.data).toEqual(CLOSED);
  });

  it('asks DELETE /api/recent with the path', async () => {
    const http = fakeHttp({ 'DELETE /api/recent': ok(CLOSED) });
    await new AppApi(http).forgetRecent('/old');
    expect(http.calls[0]).toEqual({ method: 'DELETE', path: '/api/recent', body: { path: '/old' } });
  });

  it('asks PUT /api/settings with only the settings changed', async () => {
    const http = fakeHttp({ 'PUT /api/settings': ok(STATE) });
    await new AppApi(http).saveSettings({ theme: Theme.Light, split: 40 });

    expect(http.calls[0]).toEqual({
      method: 'PUT', path: '/api/settings', body: { theme: 'light', split: 40 },
    });
  });

  it('asks PUT /api/position with the place and gives an empty answer', async () => {
    const http = fakeHttp({ 'PUT /api/position': ok({}) });
    const answer = await new AppApi(http).savePosition({ book: '0', record: 'r1' });

    expect(http.calls[0]).toEqual({
      method: 'PUT', path: '/api/position', body: { book: '0', record: 'r1' },
    });

    expect(answer.ok).toBe(true);
  });

  it('a refusal is an answer, not a failure', async () => {
    const http = fakeHttp({ 'POST /api/open': { status: 400, payload: { error: 'not a folder' } } });
    const answer = await new AppApi(http).openFolder('/x');
    expect(answer.ok).toBe(false);
    expect(answer.refusal).toEqual({ error: 'not a folder' });
  });

  it('an answer with an unknown kind is accepted', async () => {
    const recent = [{
      path: '/b', name: 'b', exists: true, pinned: true,
    }];

    const http = fakeHttp({ 'GET /api/state': ok({ ...STATE, recent, another: 1 }) });
    const answer = await new AppApi(http).get();
    expect(answer.data.recent).toEqual([{ path: '/b', name: 'b', exists: true }]);
    expect(answer.data).not.toHaveProperty('another');
  });

  it('a refusal with an unknown unusable reason is kept as it came', async () => {
    const payload = { error: 'x', unusable: 'brand_new', extra: 1 };
    const http = fakeHttp({ 'POST /api/open': { status: 422, payload } });
    const answer = await new AppApi(http).openFolder('/x');
    expect(answer.refusal?.unusable).toBe('brand_new');
  });

  it('a theme this version does not know is taken as the system theme, so the app still opens', async () => {
    const http = fakeHttp({ 'GET /api/state': ok({ ...STATE, theme: 'sepia' }) });
    const answer = await new AppApi(http).get();
    expect(answer.data.theme).toBe(Theme.System);
  });
});
