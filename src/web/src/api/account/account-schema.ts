import { z } from 'zod';
import type { AccountPayload, SignedOut, SignInRequest } from '@typings/repository';
import { shape } from '../schema';
import { accountSchema } from '../repositories/repositories-schema';

export const accountPayloadSchema = shape({
  account: accountSchema,
}) satisfies z.ZodType<AccountPayload>;

export const signedOutSchema = shape({
  sessionEnded: z.boolean(),
}) satisfies z.ZodType<SignedOut>;

export const signInRequestSchema = shape({
  repository: z.string(),
  email: z.string(),
  code: z.string(),
  name: z.string().optional(),
  consent: z.boolean().optional(),
  rules: z.boolean().optional(),
}) satisfies z.ZodType<SignInRequest>;
