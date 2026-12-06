import type { AccountPayload, SignedOut, SignInRequest } from '@typings/repository';
import { Answer } from '../answer';
import { HttpClient, HttpMethod } from '../http-client';
import { emptySchema } from '../shared-schema';
import { accountPayloadSchema, signedOutSchema } from './account-schema';
import {
  serializeCodeRequestToApi, serializeSignInToApi, serializeSignOutToApi,
} from './account-serializer';

const CODE = '/api/repositories/code';
const SESSION = '/api/repositories/session';

class AccountApi {
  constructor(private readonly http: HttpClient) {}

  async requestCode(repository: string, email: string): Promise<Answer<object>> {
    const body = serializeCodeRequestToApi(repository, email);

    return Answer.parse(await this.http.request(HttpMethod.Post, CODE, body), emptySchema);
  }

  async signIn(request: SignInRequest): Promise<Answer<AccountPayload>> {
    const body = serializeSignInToApi(request);
    const raw = await this.http.request(HttpMethod.Post, SESSION, body);

    return Answer.parse(raw, accountPayloadSchema);
  }

  async signOut(repository: string): Promise<Answer<SignedOut>> {
    const body = serializeSignOutToApi(repository);

    return Answer.parse(await this.http.request(HttpMethod.Delete, SESSION, body), signedOutSchema);
  }
}

export default AccountApi;
