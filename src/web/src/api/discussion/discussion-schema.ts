import { z } from 'zod';
import type {
  Comment, Discussion, DiscussionSummary, Person, SignedInAccount,
} from '@typings/discussion';
import { listOf, shape } from '../schema';

const personSchema = shape({
  id: z.string(),
  name: z.string(),
}) satisfies z.ZodType<Person>;

const meSchema = shape({
  id: z.string(),
  name: z.string(),
  role: z.string().optional().transform((role) => role ?? ''),
}) satisfies z.ZodType<SignedInAccount>;

export const commentSchema = shape({
  id: z.string(),
  parent: z.string().nullish().transform((parent) => parent ?? null),
  author: personSchema,
  at: z.string(),
  text: z.string(),
  mentions: listOf(personSchema),
  via: z.string(),
  removed: z.boolean(),
}) satisfies z.ZodType<Comment>;

const summaryFields = {
  count: z.number(),
  unread: z.number().nullish().transform((unread) => unread ?? null),
};

export const summarySchema = shape(summaryFields) satisfies z.ZodType<DiscussionSummary>;

export const discussionSchema = shape({
  ...summaryFields,
  comments: listOf(commentSchema),
  people: listOf(personSchema),
  me: meSchema.nullish().transform((me) => me ?? null),
}) satisfies z.ZodType<Discussion>;

export const removedSchema = shape({});
