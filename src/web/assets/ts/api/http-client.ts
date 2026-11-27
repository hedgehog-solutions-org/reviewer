// Requests to the local server, with JSON both ways.
import { Answer } from './answer.js';

export enum HttpMethod {
  Get = 'GET',
  Post = 'POST',
  Put = 'PUT',
  Delete = 'DELETE',
}

export class HttpClient {
  // `fetcher` is the browser's fetch, or a stand-in for it.
  constructor(private readonly fetcher: typeof fetch = window.fetch.bind(window)) {}

  // A server that does not answer at all rejects, as fetch does.
  async request<T>(method: HttpMethod, path: string, body?: object): Promise<Answer<T>> {
    const init: RequestInit = { method, cache: 'no-store' };
    if (body) {
      init.headers = { 'Content-Type': 'application/json' };
      init.body = JSON.stringify(body);
    }
    const response = await this.fetcher(path, init);
    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      // not JSON: the answer has no payload
    }
    return new Answer<T>(response.status, payload);
  }

  // Sent even while the page is going away (reload, closing the tab); no answer is read.
  send(method: HttpMethod, path: string, body: object): void {
    this.fetcher(path, {
      method,
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => {});
  }
}
