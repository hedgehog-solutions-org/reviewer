import type { BookLog, ItemHistory } from '@typings/history';
import { Answer } from '../answer';
import { HttpClient, HttpMethod } from '../http-client';
import { bookLogSchema, itemHistorySchema } from './history-schema';
import {
  serializeDescriptionHistoryToApi, serializeLogToApi, serializePartHistoryToApi,
  serializeRecordHistoryToApi,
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

  async getLog(id: string, before: string | null = null): Promise<Answer<BookLog>> {
    const path = serializeLogToApi(id, before);

    return Answer.parse(await this.http.request(HttpMethod.Get, path), bookLogSchema);
  }
}

export default HistoryApi;
