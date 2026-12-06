import { z } from 'zod';
import type { BookList } from '@typings/repository';
import type {
  BookRemoved, Change, ChangeRefusal, ChangedHere, Conflict, ItemReview, Kept, LastLines, MovedFrom,
  Progress, Published, Pulled, Pushed, RejectedRecord, Reviews, SuggestionRefusal, SyncView,
  Throttled, UndoTarget,
} from '@typings/sync';
import {
  ChangeKind, ChangeState, Goes, HeldCode, KeptSide,
} from '@domain/sync';
import {
  absent, listOf, openEnum, shape,
} from '../schema';
import { bookSummariesSchema, lastLineSchema, recordContentSchema } from '../shared-schema';
import { accountRefSchema, repositoryRefSchema } from '../repositories/repositories-schema';

const textList = listOf(z.string());
const orNull = <T>(schema: z.ZodType<T>) => schema.nullish().transform((value) => value ?? null);
const orFalse = z.boolean().optional().transform((value) => value ?? false);

const changeRefusalSchema = shape({
  code: z.string(),
  message: z.string(),
  problems: textList.optional(),
}) satisfies z.ZodType<ChangeRefusal>;

const movedFromSchema = shape({
  part: z.string().nullable(),
  after: z.string().nullable(),
}) satisfies z.ZodType<MovedFrom>;

const contentOrText = z.union([recordContentSchema, z.string()]);

const changeSchema = shape({
  kind: openEnum(ChangeKind),
  record: z.string().optional(),
  part: absent(z.string()),
  title: z.string().optional(),
  before: absent(contentOrText),
  after: absent(contentOrText),
  state: openEnum(ChangeState),
  note: z.string().optional(),
  heldCode: openEnum(HeldCode).optional(),
  key: z.string(),
  held: z.string().optional(),
  goes: openEnum(Goes).optional(),
  refusal: changeRefusalSchema.nullish(),
  replacesElsewhere: z.boolean().optional(),
  from: movedFromSchema.optional(),
  textUnknown: z.boolean().optional(),
}) satisfies z.ZodType<Change>;

const conflictSchema = shape({
  record: z.string(),
  part: z.string().nullable(),
  title: z.string(),
  mine: recordContentSchema.nullable(),
  theirs: recordContentSchema.nullable(),
  rejectedAuthor: z.string().optional(),
}) satisfies z.ZodType<Conflict>;

const keptSchema = shape({
  header: textList,
  parts: textList,
}) satisfies z.ZodType<Kept>;

export const pulledSchema = shape({
  updated: z.number(),
  conflicts: z.number(),
  statusReset: textList,
  kept: keptSchema.optional(),
  superseded: z.number().optional(),
  accepted: z.number().optional(),
  rejected: textList.optional(),
  restored: textList.optional(),
}) satisfies z.ZodType<Pulled>;

const suggestionRefusalSchema = shape({
  record: z.string().optional(),
  part: z.string().optional(),
  code: z.string(),
  message: z.string(),
}) satisfies z.ZodType<SuggestionRefusal>;

const pushedSchema = shape({
  sent: z.number(),
  applied: z.number().optional(),
  refused: listOf(suggestionRefusalSchema),
  withdrawn: z.number(),
  needsPull: z.boolean(),
  unknown: z.number().optional(),
  reread: z.boolean().optional(),
}) satisfies z.ZodType<Pushed>;

const publishedSchema = shape({
  id: z.string(),
  finished: z.boolean(),
}) satisfies z.ZodType<Published>;

const itemReviewSchema = shape({
  state: z.string(),
  author: z.string().nullable(),
  own: z.boolean(),
  note: z.string().optional(),
}) satisfies z.ZodType<ItemReview>;

const reviewsSchema = shape({
  records: z.record(z.string(), itemReviewSchema.nullable()),
  parts: z.record(z.string(), itemReviewSchema),
  description: itemReviewSchema.nullable(),
}) satisfies z.ZodType<Reviews>;

const lastLinesSchema = shape({
  records: z.record(z.string(), lastLineSchema),
  parts: z.record(z.string(), lastLineSchema),
  description: lastLineSchema.nullable(),
}) satisfies z.ZodType<LastLines>;

const changedHereSchema = shape({
  records: textList,
  parts: textList,
  description: z.boolean(),
}) satisfies z.ZodType<ChangedHere>;

const rejectedRecordSchema = shape({
  record: z.string(),
  title: z.string(),
  note: z.string().nullable(),
}) satisfies z.ZodType<RejectedRecord>;

const bookRemovedSchema = shape({
  note: z.string().nullish(),
}) satisfies z.ZodType<BookRemoved>;

const throttledSchema = shape({ minutes: z.number() }) satisfies z.ZodType<Throttled>;

const progressSchema = shape({
  records: z.number(),
  accepted: z.number(),
}) satisfies z.ZodType<Progress>;

const NO_LINES: LastLines = { records: {}, parts: {}, description: null };

export const syncViewSchema = shape({
  repository: repositoryRefSchema.nullable(),
  revision: z.number().nullable(),
  incoming: z.number().nullable(),
  changes: listOf(changeSchema),
  conflicts: listOf(conflictSchema),
  canPush: z.boolean(),
  signedIn: z.boolean(),
  problems: textList,
  throttled: orNull(throttledSchema),
  shadowed: orNull(z.string()),
  needsPull: z.boolean(),
  pullCutShort: orFalse,
  unreadableLink: orFalse,
  progress: progressSchema.nullable(),
  account: accountRefSchema.nullable(),
  review: reviewsSchema,
  last: lastLinesSchema,
  written: lastLinesSchema.optional().transform((lines) => lines ?? NO_LINES),
  changedHere: changedHereSchema,
  rejected: listOf(rejectedRecordSchema),
  bookRemoved: orNull(bookRemovedSchema),
  rebasing: orFalse,
  rebaseNeedsSignIn: orFalse,
  elsewhere: z.number().optional(),
  withdrawals: z.number().optional(),
  publishing: z.boolean().optional(),
  unreachable: z.boolean().optional(),
  pulled: pulledSchema.optional(),
  pulledFirst: pulledSchema.optional(),
  pushed: pushedSchema.optional(),
  published: publishedSchema.optional(),
}) satisfies z.ZodType<SyncView>;

export const bookListSchema = shape({
  books: bookSummariesSchema,
}) satisfies z.ZodType<BookList>;

export const undoTargetSchema = shape({
  record: z.string().optional(),
  part: z.string().optional(),
  description: z.boolean().optional(),
}) satisfies z.ZodType<UndoTarget>;

export const resolutionSchema = shape({
  record: z.string(),
  keep: z.enum(KeptSide),
});
