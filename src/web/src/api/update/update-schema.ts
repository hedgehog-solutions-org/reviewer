import { z } from 'zod';
import type { UpdateState } from '@typings/update';
import { UpdateObstacle, UpdateProblem, UpdateStatus } from '@domain/update';
import { shape } from '../schema';

const updateStateSchema = shape({
  running: z.string(),
  status: z.enum(UpdateStatus),
  release: shape({
    version: z.string(),
    notes: z.string(),
    page: z.string(),
  }).nullable(),
  skipped: z.boolean(),
  obstacle: z.enum(UpdateObstacle).nullable(),
  problem: z.enum(UpdateProblem).nullable(),
  progress: shape({
    received: z.number(),
    total: z.number(),
  }),
}) satisfies z.ZodType<UpdateState>;

export default updateStateSchema;
