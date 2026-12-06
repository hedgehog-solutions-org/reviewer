import type { AppState } from '@typings/app';
import type { BookSearch, HeldAnswer, RecordSearch } from '@typings/repository';
import { appStateSchema } from '../app/app-schema';
import { Answer } from '../answer';
import { HttpClient, HttpMethod } from '../http-client';
import { bookSearchSchema, heldAnswerSchema, recordSearchSchema } from './search-schema';
import {
  serializeDownloadToApi, serializeHeldToApi, serializeOpenToApi, serializeSearchToApi,
} from './search-serializer';

class SearchApi {
  constructor(private readonly http: HttpClient) {}

  async searchBooks(
    repository: string,
    text: string,
    cursor: string | null = null,
  ): Promise<Answer<BookSearch>> {
    const path = serializeSearchToApi('books', repository, text, cursor);

    return Answer.parse(await this.http.request(HttpMethod.Get, path), bookSearchSchema);
  }

  async searchRecords(
    repository: string,
    text: string,
    cursor: string | null = null,
  ): Promise<Answer<RecordSearch>> {
    const path = serializeSearchToApi('records', repository, text, cursor);

    return Answer.parse(await this.http.request(HttpMethod.Get, path), recordSearchSchema);
  }

  async download(
    repository: string,
    book: string,
    folder: string,
    record?: string,
  ): Promise<Answer<AppState>> {
    const body = serializeDownloadToApi(repository, book, folder, record);
    const raw = await this.http.request(HttpMethod.Post, '/api/repositories/download', body);

    return Answer.parse(raw, appStateSchema);
  }

  async getHeld(repository: string, books: readonly string[]): Promise<Answer<HeldAnswer>> {
    const path = serializeHeldToApi(repository, books);

    return Answer.parse(await this.http.request(HttpMethod.Get, path), heldAnswerSchema);
  }

  async open(repository: string, book: string, record?: string): Promise<Answer<AppState>> {
    const body = serializeOpenToApi(repository, book, record);
    const raw = await this.http.request(HttpMethod.Post, '/api/repositories/open', body);

    return Answer.parse(raw, appStateSchema);
  }
}

export default SearchApi;
