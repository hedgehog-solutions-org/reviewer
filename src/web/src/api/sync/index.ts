import type { BookList } from '@typings/repository';
import type { KeptSide } from '@domain/sync';
import type { SyncView, UndoTarget } from '@typings/sync';
import { Answer } from '../answer';
import bookPath from '../book-path';
import { HttpClient, HttpMethod } from '../http-client';
import { bookListSchema, syncViewSchema } from './sync-schema';
import {
  serializeDuplicatesToApi, serializeLinkToApi, serializePublishToApi,
  serializePushToApi, serializeRecordToApi, serializeResolutionToApi, serializeUndoTargetToApi,
} from './sync-serializer';

class SyncApi {
  constructor(private readonly http: HttpClient) {}

  get(id: string): Promise<Answer<SyncView>> {
    return this.view(HttpMethod.Get, bookPath(id, 'sync'));
  }

  check(id: string): Promise<Answer<SyncView>> {
    return this.view(HttpMethod.Post, bookPath(id, 'sync/check'));
  }

  pull(id: string): Promise<Answer<SyncView>> {
    return this.view(HttpMethod.Post, bookPath(id, 'pull'));
  }

  push(id: string, only?: readonly string[], message?: string): Promise<Answer<SyncView>> {
    return this.view(HttpMethod.Post, bookPath(id, 'push'), serializePushToApi(only, message));
  }

  undo(id: string, target: UndoTarget): Promise<Answer<SyncView>> {
    const body = serializeUndoTargetToApi(target);

    return this.view(HttpMethod.Post, bookPath(id, 'sync/undo'), body);
  }

  sendAgain(id: string, target: UndoTarget): Promise<Answer<SyncView>> {
    const body = serializeUndoTargetToApi(target);

    return this.view(HttpMethod.Post, bookPath(id, 'sync/send-again'), body);
  }

  remove(id: string, record: string): Promise<Answer<SyncView>> {
    const body = serializeRecordToApi(record);

    return this.view(HttpMethod.Post, bookPath(id, 'sync/remove'), body);
  }

  resolve(id: string, record: string, keep: KeptSide): Promise<Answer<SyncView>> {
    const body = serializeResolutionToApi(record, keep);

    return this.view(HttpMethod.Post, bookPath(id, 'sync/resolve'), body);
  }

  unlink(id: string): Promise<Answer<SyncView>> {
    return this.view(HttpMethod.Post, bookPath(id, 'sync/unlink'));
  }

  async getDuplicates(id: string, repository: string): Promise<Answer<BookList>> {
    const raw = await this.http.request(HttpMethod.Get, serializeDuplicatesToApi(id, repository));

    return Answer.parse(raw, bookListSchema);
  }

  publish(id: string, repository: string, force = false): Promise<Answer<SyncView>> {
    const body = serializePublishToApi(repository, force);

    return this.view(HttpMethod.Post, bookPath(id, 'publish'), body);
  }

  link(id: string, repository: string, book: string): Promise<Answer<SyncView>> {
    const body = serializeLinkToApi(repository, book);

    return this.view(HttpMethod.Post, bookPath(id, 'publish/adopt'), body);
  }

  private async view(method: HttpMethod, path: string, body?: object): Promise<Answer<SyncView>> {
    return Answer.parse(await this.http.request(method, path, body), syncViewSchema);
  }
}

export default SyncApi;
