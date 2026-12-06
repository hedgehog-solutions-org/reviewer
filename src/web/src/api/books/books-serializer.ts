import type { DoneChange, StatusChange, ValueChange } from '@domain/book';
import type { DetailsChange } from '@domain/details';
import {
  detailsChangeSchema, doneChangeSchema, statusChangeSchema, valueChangeSchema,
} from './books-schema';

export const serializeScanPathToApi = (id: string, scan: string): string => `/scans/${id}/${encodeURIComponent(scan)}`;

export const serializeValueToApi = (change: ValueChange): ValueChange => (
  valueChangeSchema.parse(change)
);

export const serializeStatusToApi = (change: StatusChange): StatusChange => (
  statusChangeSchema.parse(change)
);

export const serializeDoneToApi = (change: DoneChange): DoneChange => (
  doneChangeSchema.parse(change)
);

export const serializeDetailsToApi = (change: DetailsChange): DetailsChange => (
  detailsChangeSchema.parse(change)
);
