import type { RawAnswer } from './answer';
import NoAnswer from './no-answer';

export enum HttpMethod {
  Get = 'GET',
  Post = 'POST',
  Put = 'PUT',
  Delete = 'DELETE',
}

export class HttpClient {
  constructor(private readonly fetcher: typeof fetch = window.fetch.bind(window)) {}

  async request(method: HttpMethod, path: string, body?: object): Promise<RawAnswer> {
    const init: RequestInit = { method, cache: 'no-store' };

    if (body) {
      init.headers = { 'Content-Type': 'application/json' };
      init.body = JSON.stringify(body);
    }

    let response: Response;

    try {
      response = await this.fetcher(path, init);
    } catch (cause) {
      throw new NoAnswer(path, cause);
    }

    let payload: unknown = null;

    try {
      payload = await response.json();
    } catch {
      // WHY: a body that is not JSON is an answer with no payload.
    }

    return { status: response.status, payload };
  }

  // WHY: sent with keepalive so it survives the page going away; no answer is read.
  send(method: HttpMethod, path: string, body: object): void {
    this.fetcher(path, {
      method,
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => {});
  }
}
