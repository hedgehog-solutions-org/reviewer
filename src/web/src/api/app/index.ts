import type { AppState, Place, SettingsChange } from '@typings/app';
import { Answer } from '../answer';
import { HttpClient, HttpMethod } from '../http-client';
import { emptySchema } from '../shared-schema';
import { appStateSchema } from './app-schema';
import { serializePathToApi, serializePlaceToApi, serializeSettingsToApi } from './app-serializer';

class AppApi {
  constructor(private readonly http: HttpClient) {}

  async get(): Promise<Answer<AppState>> {
    return Answer.parse(await this.http.request(HttpMethod.Get, '/api/state'), appStateSchema);
  }

  async openFolder(path: string): Promise<Answer<AppState>> {
    const raw = await this.http.request(HttpMethod.Post, '/api/open', serializePathToApi(path));

    return Answer.parse(raw, appStateSchema);
  }

  async closeFolder(): Promise<Answer<AppState>> {
    return Answer.parse(await this.http.request(HttpMethod.Post, '/api/close'), appStateSchema);
  }

  async forgetRecent(path: string): Promise<Answer<AppState>> {
    const raw = await this.http.request(HttpMethod.Delete, '/api/recent', serializePathToApi(path));

    return Answer.parse(raw, appStateSchema);
  }

  async saveSettings(change: SettingsChange): Promise<Answer<AppState>> {
    const body = serializeSettingsToApi(change);
    const raw = await this.http.request(HttpMethod.Put, '/api/settings', body);

    return Answer.parse(raw, appStateSchema);
  }

  async savePosition(place: Place): Promise<Answer<object>> {
    const body = serializePlaceToApi(place);
    const raw = await this.http.request(HttpMethod.Put, '/api/position', body);

    return Answer.parse(raw, emptySchema);
  }
}

export default AppApi;
