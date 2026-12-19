import type { AppState } from '@typings/app';
import type {
  ArchiveList, BookSearch, HeldAnswer, LocalBookSearch, LocalRecordSearch, PlaceList, RecordSearch,
} from '@typings/repository';
import type { SearchFilters } from '@typings/search-filters';
import { appStateSchema } from '../app/app-schema';
import { Answer } from '../answer';
import { HttpClient, HttpMethod } from '../http-client';
import {
  archiveListSchema, bookSearchSchema, heldAnswerSchema, localBookSearchSchema,
  localRecordSearchSchema, placeListSchema, recordSearchSchema,
} from './search-schema';
import {
  LOCAL_ARCHIVES_PATH, SearchRoute, serializeArchivesToApi, serializeDownloadToApi,
  serializeHeldToApi, serializeLocalOpenToApi, serializeLocalPlacesToApi, serializeLocalSearchToApi,
  serializeOpenToApi, serializePlacesToApi, serializeSearchToApi,
} from './search-serializer';

class SearchApi {
  constructor(private readonly http: HttpClient) {}

  async searchBooks(
    repository: string,
    text: string,
    cursor: string | null,
    filters: SearchFilters,
  ): Promise<Answer<BookSearch>> {
    const path = serializeSearchToApi(SearchRoute.Books, repository, text, cursor, filters);

    return Answer.parse(await this.http.request(HttpMethod.Get, path), bookSearchSchema);
  }

  async searchRecords(
    repository: string,
    text: string,
    cursor: string | null,
    filters: SearchFilters,
  ): Promise<Answer<RecordSearch>> {
    const path = serializeSearchToApi(SearchRoute.Records, repository, text, cursor, filters);

    return Answer.parse(await this.http.request(HttpMethod.Get, path), recordSearchSchema);
  }

  async searchLocalBooks(text: string, filters: SearchFilters): Promise<Answer<LocalBookSearch>> {
    const path = serializeLocalSearchToApi(SearchRoute.Books, text, filters);

    return Answer.parse(await this.http.request(HttpMethod.Get, path), localBookSearchSchema);
  }

  async searchLocalRecords(
    text: string,
    filters: SearchFilters,
  ): Promise<Answer<LocalRecordSearch>> {
    const path = serializeLocalSearchToApi(SearchRoute.Records, text, filters);

    return Answer.parse(await this.http.request(HttpMethod.Get, path), localRecordSearchSchema);
  }

  async getPlaces(repository: string, text: string): Promise<Answer<PlaceList>> {
    const path = serializePlacesToApi(repository, text);

    return Answer.parse(await this.http.request(HttpMethod.Get, path), placeListSchema);
  }

  async getLocalPlaces(text: string): Promise<Answer<PlaceList>> {
    const path = serializeLocalPlacesToApi(text);

    return Answer.parse(await this.http.request(HttpMethod.Get, path), placeListSchema);
  }

  async getArchives(repository: string): Promise<Answer<ArchiveList>> {
    const path = serializeArchivesToApi(repository);

    return Answer.parse(await this.http.request(HttpMethod.Get, path), archiveListSchema);
  }

  async getLocalArchives(): Promise<Answer<ArchiveList>> {
    const raw = await this.http.request(HttpMethod.Get, LOCAL_ARCHIVES_PATH);

    return Answer.parse(raw, archiveListSchema);
  }

  async openLocal(folder: string, name: string, record?: string): Promise<Answer<AppState>> {
    const body = serializeLocalOpenToApi(folder, name, record);
    const raw = await this.http.request(HttpMethod.Post, '/api/local/open', body);

    return Answer.parse(raw, appStateSchema);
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
