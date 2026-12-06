import { z } from 'zod';
import type { Refusal } from '@typings/app';
import { UnusableReason } from '@domain/book';
import { SignInNeed } from '@domain/sync';
import { openEnum, shape } from './schema';
import { bookSummariesSchema } from './shared-schema';
import { pulledSchema } from './sync/sync-schema';

const refusalSchema: z.ZodType<Refusal> = shape({
  error: z.string().optional(),
  spec: z.string().optional(),
  supported: z.number().optional(),
  unusable: openEnum(UnusableReason).optional(),
  code: z.string().optional(),
  need: openEnum(SignInNeed).optional(),
  details: z.record(z.string(), z.unknown()).optional(),
  books: bookSummariesSchema.optional(),
  file: z.string().optional(),
  address: z.string().optional(),
  name: z.string().nullable().optional(),
  listed: z.boolean().optional(),
  repository: z.string().optional(),
  problems: z.array(z.string()).optional(),
  reread: z.boolean().optional(),
  pulledFirst: pulledSchema.optional().catch(undefined),
});

export default refusalSchema;
