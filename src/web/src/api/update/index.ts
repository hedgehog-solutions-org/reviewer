import type { UpdateState } from '@typings/update';
import { Answer } from '../answer';
import { HttpClient, HttpMethod } from '../http-client';
import updateStateSchema from './update-schema';
import serializeVersionToApi from './update-serializer';

class UpdateApi {
  constructor(private readonly http: HttpClient) {}

  async get(): Promise<Answer<UpdateState>> {
    return Answer.parse(await this.http.request(HttpMethod.Get, '/api/update'), updateStateSchema);
  }

  async check(): Promise<Answer<UpdateState>> {
    const raw = await this.http.request(HttpMethod.Post, '/api/update/check');

    return Answer.parse(raw, updateStateSchema);
  }

  async skip(version: string): Promise<Answer<UpdateState>> {
    const body = serializeVersionToApi(version);
    const raw = await this.http.request(HttpMethod.Post, '/api/update/skip', body);

    return Answer.parse(raw, updateStateSchema);
  }

  async download(): Promise<Answer<UpdateState>> {
    const raw = await this.http.request(HttpMethod.Post, '/api/update/download');

    return Answer.parse(raw, updateStateSchema);
  }

  async cancel(): Promise<Answer<UpdateState>> {
    const raw = await this.http.request(HttpMethod.Post, '/api/update/cancel');

    return Answer.parse(raw, updateStateSchema);
  }
}

export default UpdateApi;
