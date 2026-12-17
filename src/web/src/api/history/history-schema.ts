import { z } from 'zod';
import type {
  BookCommit, BookCommits, CommitEntries, DiffLine, HistoryEntry, ItemHistory, LogEntry,
} from '@typings/history';
import { listOf, shape } from '../schema';

const diffLineSchema = shape({
  path: z.string(),
  before: z.unknown().optional(),
  after: z.unknown().optional(),
}) satisfies z.ZodType<DiffLine>;

const entryFields = {
  at: z.string(),
  by: z.string(),
  email: z.string(),
  action: z.string(),
  version: z.number().optional(),
  suggestion: z.string().optional(),
  note: z.string().optional(),
  selfApproved: z.boolean().optional(),
  diff: listOf(diffLineSchema).optional(),
};

const entrySchema = shape(entryFields) satisfies z.ZodType<HistoryEntry>;

const logEntrySchema = shape({
  ...entryFields,
  item: z.string(),
  record: z.string().optional(),
  part: z.string().optional(),
  title: z.string().optional(),
}) satisfies z.ZodType<LogEntry>;

export const itemHistorySchema = shape({
  entries: listOf(entrySchema),
}) satisfies z.ZodType<ItemHistory>;

const commitSchema = shape({
  id: z.string(),
  at: z.string(),
  by: z.string(),
  email: z.string(),
  message: z.string().optional(),
  entries: z.number(),
  counts: z.record(z.string(), z.record(z.string(), z.number())),
}) satisfies z.ZodType<BookCommit>;

const nextCursor = z.string().nullish().transform((next) => next ?? null);

export const bookCommitsSchema = shape({
  commits: listOf(commitSchema),
  next: nextCursor,
}) satisfies z.ZodType<BookCommits>;

export const commitEntriesSchema = shape({
  commit: commitSchema,
  entries: listOf(logEntrySchema),
  next: nextCursor,
}) satisfies z.ZodType<CommitEntries>;
