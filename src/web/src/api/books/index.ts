import type {
  BookEntry, BookPayload, DoneChange, DonePayload, StatusChange, ValueChange, VersionPayload,
} from '@typings/book';
import type { BookDetails, DetailsChange } from '@typings/details';
import { Answer } from '../answer';
import bookPath from '../book-path';
import { HttpClient, HttpMethod } from '../http-client';
import { listOf } from '../schema';
import {
  bookDetailsSchema, bookEntrySchema, bookPayloadSchema, donePayloadSchema, versionPayloadSchema,
} from './books-schema';
import {
  serializeDetailsToApi, serializeDoneToApi, serializeScanPathToApi,
  serializeStatusToApi, serializeValueToApi,
} from './books-serializer';

class BooksApi {
  constructor(private readonly http: HttpClient) {}

  async getAll(): Promise<Answer<BookEntry[]>> {
    const raw = await this.http.request(HttpMethod.Get, '/api/books');

    return Answer.parse(raw, listOf(bookEntrySchema));
  }

  async getById(id: string): Promise<Answer<BookPayload>> {
    const raw = await this.http.request(HttpMethod.Get, bookPath(id));

    return Answer.parse(raw, bookPayloadSchema);
  }

  async updateValue(id: string, change: ValueChange): Promise<Answer<VersionPayload>> {
    const body = serializeValueToApi(change);
    const raw = await this.http.request(HttpMethod.Put, bookPath(id), body);

    return Answer.parse(raw, versionPayloadSchema);
  }

  sendValue(id: string, change: ValueChange): void {
    this.http.send(HttpMethod.Put, bookPath(id), serializeValueToApi(change));
  }

  async updateStatus(id: string, change: StatusChange): Promise<Answer<VersionPayload>> {
    const body = serializeStatusToApi(change);
    const path = bookPath(id, 'status');
    const raw = await this.http.request(HttpMethod.Put, path, body);

    return Answer.parse(raw, versionPayloadSchema);
  }

  async updateDone(id: string, change: DoneChange): Promise<Answer<DonePayload>> {
    const body = serializeDoneToApi(change);
    const path = bookPath(id, 'done');
    const raw = await this.http.request(HttpMethod.Put, path, body);

    return Answer.parse(raw, donePayloadSchema);
  }

  async getDetails(id: string): Promise<Answer<BookDetails>> {
    const raw = await this.http.request(HttpMethod.Get, bookPath(id, 'details'));

    return Answer.parse(raw, bookDetailsSchema);
  }

  async updateDetails(id: string, change: DetailsChange): Promise<Answer<VersionPayload>> {
    const body = serializeDetailsToApi(change);
    const path = bookPath(id, 'details');

    return Answer.parse(await this.http.request(HttpMethod.Put, path, body), versionPayloadSchema);
  }

  static scanUrl(id: string, scan: string): string {
    return serializeScanPathToApi(id, scan);
  }
}

export default BooksApi;
