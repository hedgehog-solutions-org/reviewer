import { z } from 'zod';
import type {
  Account, AccountRef, Repository, RepositoryList, RepositoryRef,
} from '@typings/repository';
import { listOf, shape } from '../schema';

export const accountSchema = shape({
  id: z.string(),
  name: z.string(),
  role: z.string(),
}) satisfies z.ZodType<Account>;

export const accountRefSchema = shape({
  id: z.string(),
  name: z.string(),
}) satisfies z.ZodType<AccountRef>;

export const repositoryRefSchema = shape({
  address: z.string(),
  name: z.string(),
}) satisfies z.ZodType<RepositoryRef>;

export const repositorySchema = shape({
  address: z.string(),
  name: z.string(),
  builtIn: z.boolean(),
  account: accountSchema.nullable(),
  protocol: z.string().nullable(),
}) satisfies z.ZodType<Repository>;

export const repositoryListSchema = shape({
  repositories: listOf(repositorySchema),
}) satisfies z.ZodType<RepositoryList>;
