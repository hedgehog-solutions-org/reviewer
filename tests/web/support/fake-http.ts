import type { RawAnswer } from '@api/answer';
import { HttpClient, type HttpMethod } from '@api/http-client';

export interface Call {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
  readonly keepalive?: true;
}

export type Route = RawAnswer | ((body: unknown) => RawAnswer | Error | Promise<RawAnswer>) | Error;

export type FakeHttp = HttpClient & { readonly calls: readonly Call[] };

export const ok = (payload: unknown): RawAnswer => ({ status: 200, payload });

// WHY: read by the app from its start, whatever a test is about: the repositories' messages, names.
const START_READS = ['/api/messages', '/api/repositories/refresh'];

const routeBugs = new WeakMap<object, unknown>();

type Answering = (body: unknown) => RawAnswer | Error | Promise<RawAnswer>;

const answerOf = async (route: Answering, body: unknown): Promise<RawAnswer | Error> => {
  try {
    return await route(body);
  } catch (error) {
    const thrown = new Error('the route threw');
    routeBugs.set(thrown, error);
    throw thrown;
  }
};

const respond = async (route: Route | undefined, body: unknown): Promise<Response> => {
  if (route === undefined) {
    return new Response('no such route', { status: 404 });
  }

  if (route instanceof Error) {
    throw route;
  }

  const raw = typeof route === 'function' ? await answerOf(route, body) : route;

  // WHY: a route that answers in turn may have a turn where the server does not answer.
  if (raw instanceof Error) {
    throw raw;
  }

  return Response.json(raw.payload, { status: raw.status });
};

class FakeHttpClient extends HttpClient {
  constructor(fetcher: typeof fetch, readonly calls: readonly Call[]) {
    super(fetcher);
  }

  // WHY: a route that throws is a bug in the test, not a server that did not answer.
  override async request(method: HttpMethod, path: string, body?: object): Promise<RawAnswer> {
    try {
      return await super.request(method, path, body);
    } catch (error) {
      const { cause } = error as { cause?: object };
      throw cause && routeBugs.has(cause) ? routeBugs.get(cause) : error;
    }
  }
}

const fakeHttp = (routes: Readonly<Record<string, Route>>): FakeHttp => {
  const calls: Call[] = [];

  const fetcher = (async (path: string, init: RequestInit) => {
    const method = init.method ?? 'GET';
    const body = typeof init.body === 'string' ? JSON.parse(init.body) as unknown : undefined;

    calls.push(init.keepalive ? {
      method, path, body, keepalive: true,
    } : { method, path, body });

    return respond(routes[`${method} ${path}`], body);
  }) as unknown as typeof fetch;

  return new FakeHttpClient(fetcher, calls);
};

export const callsBesidesStartReads = (
  http: { readonly calls: readonly Call[] },
): readonly Call[] => http.calls.filter((call) => !START_READS.includes(call.path));

export default fakeHttp;
