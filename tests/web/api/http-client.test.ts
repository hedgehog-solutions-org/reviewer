import { describe, expect, it } from 'vitest';
import { HttpClient, HttpMethod } from '@api/http-client';
import NoAnswer from '@api/no-answer';

const fake = (response: () => Response) => {
  const calls: { path: string; init: RequestInit }[] = [];

  const fetcher = (async (path: string, init: RequestInit) => {
    calls.push({ path, init });

    return response();
  }) as unknown as typeof fetch;

  return { calls, client: new HttpClient(fetcher) };
};

describe('HttpClient', () => {
  it('a request body is sent as JSON with no-store', async () => {
    const { calls, client } = fake(() => Response.json({ a: 1 }, { status: 200 }));
    const raw = await client.request(HttpMethod.Post, '/x', { b: 2 });
    expect(calls[0]!.init.cache).toBe('no-store');
    expect(calls[0]!.init.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(calls[0]!.init.body).toBe('{"b":2}');
    expect(raw).toEqual({ status: 200, payload: { a: 1 } });
  });

  it('a request without a body sends no content type', async () => {
    const { calls, client } = fake(() => Response.json({}, { status: 200 }));
    await client.request(HttpMethod.Get, '/x');
    expect(calls[0]!.init.headers).toBeUndefined();
  });

  it('an answer whose body is not JSON has no payload', async () => {
    const { client } = fake(() => new Response('not json', { status: 500 }));
    const raw = await client.request(HttpMethod.Get, '/x');
    expect(raw).toEqual({ status: 500, payload: null });
  });

  it('a server that does not answer at all is told apart from a bug', async () => {
    const client = new HttpClient(async () => {
      throw new TypeError('Load failed');
    });

    const failed = client.request(HttpMethod.Get, '/api/state');
    await expect(failed).rejects.toBeInstanceOf(NoAnswer);
    await expect(failed).rejects.toThrow('/api/state');
    const bug = client.request(HttpMethod.Post, '/api/settings', { split: 1n });
    await expect(bug).rejects.toBeInstanceOf(TypeError);
    await expect(bug).rejects.not.toBeInstanceOf(NoAnswer);
  });

  it('send keeps the request alive and ignores failure', async () => {
    const calls: RequestInit[] = [];

    const client = new HttpClient((async (_path: string, init: RequestInit) => {
      calls.push(init);
      throw new Error('gone');
    }) as unknown as typeof fetch);

    expect(() => client.send(HttpMethod.Post, '/x', { c: 3 })).not.toThrow();
    await Promise.resolve();
    expect(calls[0]!.keepalive).toBe(true);
    expect(calls[0]!.body).toBe('{"c":3}');
  });
});
