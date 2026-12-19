import type { RepositoryList } from '@typings/repository';
import { Answer } from '../answer';
import { HttpClient, HttpMethod } from '../http-client';
import { repositoryListSchema } from './repositories-schema';
import serializeAddressToApi from './repositories-serializer';

const PATH = '/api/repositories';

class RepositoriesApi {
  constructor(private readonly http: HttpClient) {}

  async getAll(): Promise<Answer<RepositoryList>> {
    return Answer.parse(await this.http.request(HttpMethod.Get, PATH), repositoryListSchema);
  }

  async refresh(): Promise<Answer<RepositoryList>> {
    const raw = await this.http.request(HttpMethod.Post, `${PATH}/refresh`);

    return Answer.parse(raw, repositoryListSchema);
  }

  async create(address: string): Promise<Answer<RepositoryList>> {
    const raw = await this.http.request(HttpMethod.Post, PATH, serializeAddressToApi(address));

    return Answer.parse(raw, repositoryListSchema);
  }

  async delete(address: string): Promise<Answer<RepositoryList>> {
    const raw = await this.http.request(HttpMethod.Delete, PATH, serializeAddressToApi(address));

    return Answer.parse(raw, repositoryListSchema);
  }
}

export default RepositoriesApi;
