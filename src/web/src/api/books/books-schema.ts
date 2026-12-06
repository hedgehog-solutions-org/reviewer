import { z } from 'zod';
import type {
  BookEntry, BookPayload, DoneChange, DonePayload, StatusChange, ValueChange, VersionPayload,
  Book, BookRecord, Field, Part, PartProgress,
} from '@domain/book';
import type {
  BookDetails, DetailsChange, DetailsHeader, DetailsPart,
  PartDetails,
} from '@domain/details';
import { PartStatus, UnusableReason } from '@domain/book';
import { listOf, openEnum, shape } from '../schema';
import { archiveSchema } from '../shared-schema';

const isObject = (value: unknown): value is Readonly<Record<string, unknown>> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
);

const asText = (value: unknown): string | undefined => {
  if (typeof value === 'string') {
    return value;
  }

  return typeof value === 'number' || typeof value === 'boolean' ? String(value) : undefined;
};

const asNumber = (value: unknown): number | undefined => (
  typeof value === 'number' ? value : undefined
);

const texts = (value: unknown): Record<string, string> => Object.fromEntries(
  Object.entries(isObject(value) ? value : {}).flatMap(([key, each]) => {
    const text = asText(each);

    return text === undefined ? [] : [[key, text]];
  }),
);

const given = <K extends string, V>(key: K, value: V | undefined): Partial<Record<K, V>> => (
  value === undefined ? {} : { [key]: value } as Record<K, V>
);

// WHY: the server checks only what it edits (document.check_shape); the rest is read leniently.
const loose = z.unknown().optional();

const fieldSchema = shape({
  key: z.string(),
  label: loose,
}).transform(({ key, label }): Field => ({
  key, label: typeof label === 'string' ? { en: label } : texts(label),
})) satisfies z.ZodType<Field>;

const recordSchema = shape({
  id: z.string(),
  type: loose,
  year: loose,
  no: loose,
  date: loose,
  scans: loose,
  fields: loose,
}).transform((record): BookRecord => ({
  id: record.id,
  ...given('type', typeof record.type === 'string' ? record.type : undefined),
  ...given('year', asNumber(record.year)),
  ...given('no', asText(record.no)),
  ...given('date', asText(record.date)),
  scans: Array.isArray(record.scans)
    ? record.scans.filter((scan): scan is string => typeof scan === 'string')
    : [],
  fields: texts(record.fields),
})) satisfies z.ZodType<BookRecord>;

const partSchema = shape({
  id: z.string(),
  title: loose,
  place: loose,
  yearFrom: loose,
  yearTo: loose,
  status: loose,
  fields: listOf(fieldSchema),
  records: listOf(recordSchema),
}).transform((part): Part => ({
  id: part.id,
  ...given('title', asText(part.title)),
  ...given('place', typeof part.place === 'string' ? part.place : undefined),
  ...given('yearFrom', asNumber(part.yearFrom)),
  ...given('yearTo', asNumber(part.yearTo)),
  ...given('status', typeof part.status === 'string' ? part.status : undefined),
  fields: part.fields,
  records: part.records,
})) satisfies z.ZodType<Part>;

const bookSchema = shape({
  title: loose,
  parts: listOf(partSchema),
}).transform(({ title, parts }): Book => ({
  ...given('title', typeof title === 'string' ? title : undefined),
  parts,
})) satisfies z.ZodType<Book>;

const progressSchema = shape({
  id: z.string(),
  title: z.string(),
  status: z.enum(PartStatus),
  records: z.number(),
  done: z.number(),
}) satisfies z.ZodType<PartProgress>;

export const bookEntrySchema = shape({
  id: z.string(),
  name: z.string(),
  title: z.string(),
  issues: z.number(),
  records: z.number(),
  done: z.number(),
  status: z.enum(PartStatus),
  parts: listOf(progressSchema),
  error: z.boolean(),
  spec: z.string().optional(),
  unusable: openEnum(UnusableReason).optional(),
  repository: shape({ address: z.string(), revision: z.number() }).nullable(),
}) satisfies z.ZodType<BookEntry>;

export const bookPayloadSchema = shape({
  book: bookSchema,
  version: z.string(),
  done: listOf(z.string()),
}) satisfies z.ZodType<BookPayload>;

export const versionPayloadSchema = shape({
  version: z.string(),
}) satisfies z.ZodType<VersionPayload>;

export const donePayloadSchema = shape({
  done: listOf(z.string()),
}) satisfies z.ZodType<DonePayload>;

export const valueChangeSchema = shape({
  version: z.string(),
  record: z.string(),
  key: z.string(),
  value: z.string(),
}) satisfies z.ZodType<ValueChange>;

export const statusChangeSchema = shape({
  version: z.string(),
  part: z.string(),
  status: z.enum(PartStatus),
}) satisfies z.ZodType<StatusChange>;

export const doneChangeSchema = shape({
  record: z.string(),
  done: z.boolean(),
}) satisfies z.ZodType<DoneChange>;

const headerSchema = shape({
  place: z.string().optional(),
  archive: archiveSchema.optional(),
  title: z.string().optional(),
  description: z.string().optional(),
  yearFrom: z.number().optional(),
  yearTo: z.number().optional(),
  language: listOf(z.string()).optional(),
  authors: listOf(shape({
    name: z.string(),
    email: z.string(),
    url: z.string().optional(),
    role: z.string().optional(),
  })).optional(),
  license: z.string().optional(),
  licenseUrl: z.string().optional(),
  scanSource: shape({
    name: z.string(),
    url: z.string().optional(),
    idPattern: z.string().optional(),
    urlTemplate: z.string().optional(),
  }).optional(),
}) satisfies z.ZodType<DetailsHeader>;

const partDetailsSchema = shape({
  title: z.string().optional(),
  place: z.string().optional(),
  yearFrom: z.number().optional(),
  yearTo: z.number().optional(),
}) satisfies z.ZodType<PartDetails>;

export const bookDetailsSchema = shape({
  header: headerSchema,
  parts: listOf(shape({
    id: z.string(),
    title: z.string().optional(),
    place: z.string().optional(),
    yearFrom: z.number().optional(),
    yearTo: z.number().optional(),
    fields: listOf(fieldSchema),
  }) satisfies z.ZodType<DetailsPart>),
  readOnly: z.record(z.string(), z.unknown()),
  version: z.string(),
  credited: listOf(z.number()),
  problems: listOf(z.string()).optional(),
}) satisfies z.ZodType<BookDetails>;

export const detailsChangeSchema = shape({
  version: z.string(),
  header: headerSchema,
  parts: z.record(z.string(), partDetailsSchema),
}) satisfies z.ZodType<DetailsChange>;
