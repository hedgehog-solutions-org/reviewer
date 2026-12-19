import { z } from 'zod';
import type {
  ArchiveList, BookSearch, HeldAnswer, LocalBook, LocalBookSearch, LocalHit, LocalRecordSearch,
  PlaceList, RecordHit, RecordSearch,
} from '@typings/repository';
import { listOf, shape } from '../schema';
import { archiveSchema, bookSummariesSchema, lastLineSchema } from '../shared-schema';

const nextSchema = z.string().nullish().transform((next) => next ?? null);

export const bookSearchSchema = shape({
  books: bookSummariesSchema,
  next: nextSchema,
}) satisfies z.ZodType<BookSearch>;

const partSchema = shape({ id: z.string(), title: z.string() });

const recordSchema = shape({
  id: z.string(),
  type: z.string().optional(),
  year: z.number().optional(),
  no: z.string().optional(),
  date: z.string().optional(),
});

const valuesSchema = listOf(shape({
  key: z.string(),
  label: z.union([z.string(), z.record(z.string(), z.string())]),
  value: z.string(),
}));

const hitSchema = shape({
  book: shape({
    id: z.string(),
    title: z.string(),
    place: z.string(),
    yearFrom: z.number(),
    yearTo: z.number(),
    archive: archiveSchema.optional(),
  }),
  part: partSchema,
  record: recordSchema,
  values: valuesSchema,
  review: z.string(),
  last: lastLineSchema,
  written: lastLineSchema.optional(),
}) satisfies z.ZodType<RecordHit>;

export const recordSearchSchema = shape({
  hits: listOf(hitSchema),
  next: nextSchema,
}) satisfies z.ZodType<RecordSearch>;

const localBookSchema = shape({
  folder: z.string(),
  name: z.string(),
  title: z.string(),
  place: z.string(),
  description: z.string(),
  records: z.number(),
  yearFrom: z.number().optional(),
  yearTo: z.number().optional(),
  archive: archiveSchema.optional(),
}) satisfies z.ZodType<LocalBook>;

export const localBookSearchSchema = shape({
  books: listOf(localBookSchema),
}) satisfies z.ZodType<LocalBookSearch>;

const localHitSchema = shape({
  folder: z.string(),
  name: z.string(),
  book: shape({
    title: z.string(),
    place: z.string(),
    yearFrom: z.number().optional(),
    yearTo: z.number().optional(),
    archive: archiveSchema.optional(),
  }),
  part: partSchema,
  record: recordSchema,
  values: valuesSchema,
}) satisfies z.ZodType<LocalHit>;

export const localRecordSearchSchema = shape({
  hits: listOf(localHitSchema),
  capped: z.boolean(),
}) satisfies z.ZodType<LocalRecordSearch>;

export const placeListSchema = shape({
  places: listOf(shape({ place: z.string(), books: z.number() })),
}) satisfies z.ZodType<PlaceList>;

export const archiveListSchema = shape({
  archives: listOf(shape({ name: z.string(), books: z.number() })),
}) satisfies z.ZodType<ArchiveList>;

export const heldAnswerSchema = shape({
  held: listOf(z.string()),
}) satisfies z.ZodType<HeldAnswer>;
