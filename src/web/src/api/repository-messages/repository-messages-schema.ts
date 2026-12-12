import { z } from 'zod';
import type { RepositoryMessage, RepositoryMessageList } from '@typings/repository-messages';
import { listOf, shape } from '../schema';
import { repositoryRefSchema } from '../repositories/repositories-schema';

export const repositoryMessageSchema = shape({
  repository: repositoryRefSchema,
  id: z.string(),
  at: z.string(),
  by: z.string(),
  title: z.string(),
  text: z.string(),
  important: z.boolean(),
  seen: z.boolean(),
}) satisfies z.ZodType<RepositoryMessage>;

export const repositoryMessageListSchema = shape({
  messages: listOf(repositoryMessageSchema),
}) satisfies z.ZodType<RepositoryMessageList>;
