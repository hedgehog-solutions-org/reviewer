import type {
  BookCommits, CommitEntries, ItemHistory,
} from '@typings/history';
import { Answer } from '../answer';
import { HttpClient, HttpMethod } from '../http-client';
import {
  bookCommitsSchema, commitEntriesSchema, itemHistorySchema,
} from './history-schema';
import {
  serializeCommitToApi, serializeCommitsToApi, serializeDescriptionHistoryToApi,
  serializePartHistoryToApi, serializeRecordHistoryToApi,
} from './history-serializer';

class HistoryApi {
  constructor(private readonly http: HttpClient) {}

  async getRecord(id: string, record: string): Promise<Answer<ItemHistory>> {
    const path = serializeRecordHistoryToApi(id, record);

    return Answer.parse(await this.http.request(HttpMethod.Get, path), itemHistorySchema);
  }

  async getPart(id: string, part: string): Promise<Answer<ItemHistory>> {
    const path = serializePartHistoryToApi(id, part);

    return Answer.parse(await this.http.request(HttpMethod.Get, path), itemHistorySchema);
  }

  async getDescription(id: string): Promise<Answer<ItemHistory>> {
    const path = serializeDescriptionHistoryToApi(id);

    return Answer.parse(await this.http.request(HttpMethod.Get, path), itemHistorySchema);
  }

  async getCommits(id: string, before: string | null = null): Promise<Answer<BookCommits>> {
    const path = serializeCommitsToApi(id, before);

    return Answer.parse(await this.http.request(HttpMethod.Get, path), bookCommitsSchema);
  }

  async getCommit(
    id: string,
    commit: string,
    cursor: string | null = null,
  ): Promise<Answer<CommitEntries>> {
    const path = serializeCommitToApi(id, commit, cursor);

    return Answer.parse(await this.http.request(HttpMethod.Get, path), commitEntriesSchema);
  }
}

export default HistoryApi;
