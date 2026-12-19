import { z } from 'zod';
import type {
  AppState, Identity, Place, SettingsChange,
} from '@typings/app';
import Theme from '@domain/app';
import Enums from '@domain/enums';
import { listOf, shape } from '../schema';

export const placeSchema = shape({
  book: z.string(),
  record: z.string(),
}) satisfies z.ZodType<Place>;

const identitySchema = shape({
  name: z.string(),
  email: z.string(),
}) satisfies z.ZodType<Identity>;

// WHY: a theme from a newer settings file must not leave the app blank.
const themeSchema = z.string().transform((theme) => Enums.parse(Theme, theme) ?? Theme.System);

export const appStateSchema = shape({
  folder: z.string().nullable(),
  name: z.string().nullable(),
  position: placeSchema.nullable(),
  theme: themeSchema,
  language: z.string(),
  split: z.number(),
  identity: identitySchema,
  version: z.string(),
  spec: z.string(),
  desktop: z.boolean(),
  updates: z.boolean(),
  recent: listOf(shape({
    path: z.string(),
    name: z.string(),
    exists: z.boolean(),
  })),
}) satisfies z.ZodType<AppState>;

export const settingsChangeSchema = shape({
  theme: z.enum(Theme).optional(),
  language: z.string().optional(),
  split: z.number().optional(),
  identity: identitySchema.optional(),
}) satisfies z.ZodType<SettingsChange>;
