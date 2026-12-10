import { describe, expect, it } from 'vitest';
import type { RawAnswer } from '@api/answer';
import { HttpMethod } from '@api/http-client';
import NoAnswer from '@api/no-answer';
import deferred from './deferred';
import fakeHttp, { ok } from './fake-http';

describe('fakeHttp()', () => {
  it('answers a route, named by its method and path, with its raw answer', async () => {
    const http = fakeHttp({
      'GET /api/state': ok({ folder: null }),
      'POST /api/open': { status: 400, payload: { error: 'no' } },
    });

    expect(await http.request(HttpMethod.Get, '/api/state')).toEqual(ok({ folder: null }));

    expect(await http.request(HttpMethod.Post, '/api/open', { path: '/x' }))
      .toEqual({ status: 400, payload: { error: 'no' } });
  });

  it('keeps every call with its method, path and body', async () => {
    const http = fakeHttp({ 'POST /api/open': ok({}) });
    await http.request(HttpMethod.Post, '/api/open', { path: '/x' });
    await http.request(HttpMethod.Get, '/api/state');

    expect(http.calls).toEqual([
      { method: 'POST', path: '/api/open', body: { path: '/x' } },
      { method: 'GET', path: '/api/state', body: undefined },
    ]);
  });

  it('a route that is a function answers from the body sent', async () => {
    const http = fakeHttp({ 'POST /api/open': (body) => ok({ asked: body }) });
    const raw = await http.request(HttpMethod.Post, '/api/open', { path: '/x' });
    expect(raw.payload).toEqual({ asked: { path: '/x' } });
  });

  it('a route that is a function may answer later', async () => {
    const answer = deferred<RawAnswer>();
    const http = fakeHttp({ 'GET /api/state': () => answer.promise });
    const asked = http.request(HttpMethod.Get, '/api/state');
    answer.resolve(ok({ late: true }));
    expect((await asked).payload).toEqual({ late: true });
  });

  it('a route that is an error is a request the server never answered', async () => {
    const http = fakeHttp({ 'GET /api/state': new Error('offline') });
    await expect(http.request(HttpMethod.Get, '/api/state')).rejects.toBeInstanceOf(NoAnswer);
  });

  it('a route function that throws fails with its own error, never as no answer', async () => {
    const http = fakeHttp({
      'GET /api/state': () => {
        throw new RangeError('a bug in the test');
      },
    });

    const asked = http.request(HttpMethod.Get, '/api/state');
    await expect(asked).rejects.toBeInstanceOf(RangeError);
    await expect(asked).rejects.not.toBeInstanceOf(NoAnswer);
  });

  it('a route not given answers 404 with no payload', async () => {
    const http = fakeHttp({});

    expect(await http.request(HttpMethod.Get, '/api/nothing'))
      .toEqual({ status: 404, payload: null });
  });
});
