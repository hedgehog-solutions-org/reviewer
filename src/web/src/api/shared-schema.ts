import { z } from 'zod';
import type { Archive, BookSummary } from '@typings/repository';
import type { LastLine } from '@typings/history';
import type { RecordContent } from '@typings/sync';
import { shape } from './schema';

export const emptySchema = shape({}) satisfies z.ZodType<object>;

export const archiveSchema = shape({
  name: z.string(),
  fonds: z.string().optional(),
  inventory: z.string().optional(),
  file: z.string().optional(),
}) satisfies z.ZodType<Archive>;

export const lastLineSchema = shape({
  at: z.string(),
  by: z.string(),
  action: z.string(),
  email: z.string().optional(),
}) satisfies z.ZodType<LastLine>;

export const recordContentSchema = z.record(
  z.string(),
  z.unknown(),
) satisfies z.ZodType<RecordContent>;

export const deserializeBookSummaries = (value: unknown): BookSummary[] => {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item: unknown): item is BookSummary => (
    typeof item === 'object'
    && item !== null
    && !Array.isArray(item)
    && typeof (item as { readonly id?: unknown }).id === 'string'));
};

export const bookSummariesSchema = z.unknown().transform(
  deserializeBookSummaries,
) satisfies z.ZodType<readonly BookSummary[]>;
