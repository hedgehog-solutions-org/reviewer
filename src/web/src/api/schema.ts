import { z } from 'zod';

export const openEnum = <E extends string>(
  members: Readonly<Record<string, E>>,
): z.ZodType<E | string> => z.union([z.enum(Object.values(members) as [E, ...E[]]), z.string()]);

export const shape = <T extends z.ZodRawShape>(fields: T) => z.object(fields);

export const absent = <T>(schema: z.ZodType<T>): z.ZodType<T | undefined> => (
  schema.nullish().transform((value) => value ?? undefined)
);

export const listOf = <T>(item: z.ZodType<T>) => z.array(item);
