// The server's API, one method per endpoint. The screens decide what an answer means.
import type { Answer } from './answer.js';
import { HttpClient, HttpMethod } from './http-client.js';
import type {
  AppState,
  BookEntry,
  BookPayload,
  DoneChange,
  DonePayload,
  Place,
  SettingsChange,
  StatusChange,
  ValueChange,
  VersionPayload,
} from './types.js';

export default class ReviewerApi {
  constructor(private readonly http = new HttpClient()) {}

  // ---------- the app: open folder, recent folders, settings ----------

  state(): Promise<Answer<AppState>> {
    return this.http.request(HttpMethod.Get, '/api/state');
  }

  openFolder(path: string): Promise<Answer<AppState>> {
    return this.http.request(HttpMethod.Post, '/api/open', { path });
  }

  closeFolder(): Promise<Answer<AppState>> {
    return this.http.request(HttpMethod.Post, '/api/close');
  }

  forgetRecent(path: string): Promise<Answer<AppState>> {
    return this.http.request(HttpMethod.Delete, '/api/recent', { path });
  }

  saveSettings(change: SettingsChange): Promise<Answer<AppState>> {
    return this.http.request(HttpMethod.Put, '/api/settings', change);
  }

  savePosition(place: Place): Promise<Answer<object>> {
    return this.http.request(HttpMethod.Put, '/api/position', place);
  }

  // ---------- the books of the open folder ----------

  books(): Promise<Answer<BookEntry[]>> {
    return this.http.request(HttpMethod.Get, '/api/books');
  }

  book(id: string): Promise<Answer<BookPayload>> {
    return this.http.request(HttpMethod.Get, ReviewerApi.bookPath(id));
  }

  saveValue(id: string, change: ValueChange): Promise<Answer<VersionPayload>> {
    return this.http.request(HttpMethod.Put, ReviewerApi.bookPath(id), change);
  }

  // For a page that is going away: sent, not waited for.
  saveValueOnLeaving(id: string, change: ValueChange): void {
    this.http.send(HttpMethod.Put, ReviewerApi.bookPath(id), change);
  }

  setPartStatus(id: string, change: StatusChange): Promise<Answer<VersionPayload>> {
    return this.http.request(HttpMethod.Put, `${ReviewerApi.bookPath(id)}/status`, change);
  }

  setRecordDone(id: string, change: DoneChange): Promise<Answer<DonePayload>> {
    return this.http.request(HttpMethod.Put, `${ReviewerApi.bookPath(id)}/done`, change);
  }

  static scanUrl(id: string, scan: string): string {
    return `/scans/${id}/${encodeURIComponent(scan)}`;
  }

  private static bookPath(id: string): string {
    return `/api/books/${id}`;
  }
}
