import { z } from 'zod';
import type {
  BookSearch, HeldAnswer, RecordHit, RecordSearch,
} from '@typings/repository';
import { listOf, shape } from '../schema';
import { archiveSchema, bookSummariesSchema, lastLineSchema } from '../shared-schema';

const nextSchema = z.string().nullish().transform((next) => next ?? null);

export const bookSearchSchema = shape({
  books: bookSummariesSchema,
  next: nextSchema,
}) satisfies z.ZodType<BookSearch>;

const hitSchema = shape({
  book: shape({
    id: z.string(),
    title: z.string(),
    place: z.string(),
    yearFrom: z.number(),
    yearTo: z.number(),
    archive: archiveSchema.optional(),
  }),
  part: shape({ id: z.string(), title: z.string() }),
  record: shape({
    id: z.string(),
    type: z.string().optional(),
    year: z.number().optional(),
    no: z.string().optional(),
    date: z.string().optional(),
  }),
  values: listOf(shape({
    key: z.string(),
    label: z.union([z.string(), z.record(z.string(), z.string())]),
    value: z.string(),
  })),
  review: z.string(),
  last: lastLineSchema,
  written: lastLineSchema.optional(),
}) satisfies z.ZodType<RecordHit>;

export const recordSearchSchema = shape({
  hits: listOf(hitSchema),
  next: nextSchema,
}) satisfies z.ZodType<RecordSearch>;

export const heldAnswerSchema = shape({
  held: listOf(z.string()),
}) satisfies z.ZodType<HeldAnswer>;
