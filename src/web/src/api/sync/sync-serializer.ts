import type { KeptSide } from '@domain/sync';
import type { UndoTarget } from '@typings/sync';
import bookPath from '../book-path';
import { resolutionSchema, undoTargetSchema } from './sync-schema';

export const serializeDuplicatesToApi = (id: string, repository: string): string => {
  const query = new URLSearchParams({ repository });

  return `${bookPath(id, 'duplicates')}?${query.toString()}`;
};

export const serializePushToApi = (
  only?: readonly string[],
  message?: string,
): object | undefined => {
  if (only === undefined && message === undefined) {
    return undefined;
  }

  return {
    ...(only === undefined ? {} : { only }),
    ...(message === undefined ? {} : { message }),
  };
};

export const serializeUndoTargetToApi = (target: UndoTarget): UndoTarget => (
  undoTargetSchema.parse(target)
);

export const serializeRecordToApi = (record: string): { record: string } => ({ record });

export const serializeResolutionToApi = (record: string, keep: KeptSide) => (
  resolutionSchema.parse({ record, keep })
);

export const serializePublishToApi = (repository: string, force: boolean) => ({
  repository,
  force,
});

export const serializeLinkToApi = (repository: string, book: string) => ({ repository, book });
