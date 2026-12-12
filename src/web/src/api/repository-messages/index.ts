import type { RepositoryMessageList, SeenMessages } from '@typings/repository-messages';
import { Answer } from '../answer';
import { HttpClient, HttpMethod } from '../http-client';
import { emptySchema } from '../shared-schema';
import { repositoryMessageListSchema } from './repository-messages-schema';
import serializeSeenToApi from './repository-messages-serializer';

const PATH = '/api/messages';

class RepositoryMessagesApi {
  constructor(private readonly http: HttpClient) {}

  async getAll(): Promise<Answer<RepositoryMessageList>> {
    const raw = await this.http.request(HttpMethod.Get, PATH);

    return Answer.parse(raw, repositoryMessageListSchema);
  }

  async markSeen(seen: SeenMessages): Promise<Answer<object>> {
    const raw = await this.http.request(HttpMethod.Post, `${PATH}/seen`, serializeSeenToApi(seen));

    return Answer.parse(raw, emptySchema);
  }
}

export default RepositoryMessagesApi;
