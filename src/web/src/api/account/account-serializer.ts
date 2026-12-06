import type { SignInRequest } from '@typings/repository';
import { signInRequestSchema } from './account-schema';

export const serializeCodeRequestToApi = (repository: string, email: string) => ({
  repository,
  email,
});

export const serializeSignInToApi = (request: SignInRequest): SignInRequest => (
  signInRequestSchema.parse(request)
);

export const serializeSignOutToApi = (repository: string) => ({ repository });
